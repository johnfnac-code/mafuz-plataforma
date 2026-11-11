import { supabase } from "@/integrations/supabase/client";

// Perfil público de imobiliária (subset legível por visitantes — ver migração
// 20260606120000_public_agency_broker_read.sql, restrito a approval_status='approved').
export interface AgencyPublic {
  id: string;
  user_id: string;
  company_name: string;
  logo_url: string | null;
  about: string | null;
  city: string | null;
  creci_j: string | null;
  creci_uf: string | null;
  website: string | null;
  phone: string | null;
  // Layout do perfil público (banner, cor de destaque, seções). jsonb cru —
  // normalize com parseAgencyProfile() antes de renderizar. Ver
  // src/lib/agencyProfile.ts. Opcional porque só a página da imobiliária
  // carrega o jsonb; o bloco "Anunciado por" não paga por ele.
  public_profile?: unknown;
}

export interface AgencyBrokerPublic {
  id: string;
  broker_user_id: string | null;
  broker_name: string;
  creci: string | null;
}

export type ListerKind = "agency" | "broker_linked" | "broker_autonomous";

// Quem anunciou o imóvel — alimenta o bloco "Anunciado por" na tela do imóvel.
export interface PropertyLister {
  kind: ListerKind;
  // Presentes quando há uma imobiliária navegável (link → /imobiliaria/:agencyId).
  agencyId?: string;
  agencyName?: string;
  agencyLogo?: string | null;
}

// `about` ainda não existe no types.ts gerado (UTF-16); por isso o select é
// string literal e o resultado é convertido para AgencyPublic via cast.
const AGENCY_COLS = "id, user_id, company_name, logo_url, about, city, creci_j, creci_uf, website, phone";

// Só a página /imobiliaria/:id precisa do layout; manter o jsonb fora do
// AGENCY_COLS evita arrastar banner + seções em toda tela de imóvel.
const AGENCY_PROFILE_COLS = `${AGENCY_COLS}, public_profile`;

// 42703 = undefined_column. O deploy do front pode chegar antes da migration do
// perfil personalizável; sem este fallback a coluna ausente derruba o SELECT
// inteiro e a página pública vira "imobiliária não encontrada".
export const UNDEFINED_COLUMN = "42703";

export const fetchAgencyById = async (id: string): Promise<AgencyPublic | null> => {
  const { data, error } = await supabase
    .from("agency_profiles")
    .select(AGENCY_PROFILE_COLS)
    .eq("id", id)
    .maybeSingle();

  if (error?.code === UNDEFINED_COLUMN) {
    const { data: legacy } = await supabase
      .from("agency_profiles")
      .select(AGENCY_COLS)
      .eq("id", id)
      .maybeSingle();
    return (legacy as unknown as AgencyPublic) ?? null;
  }

  return (data as unknown as AgencyPublic) ?? null;
};

const fetchAgencyByUserId = async (userId: string): Promise<AgencyPublic | null> => {
  const { data } = await supabase
    .from("agency_profiles")
    .select(AGENCY_COLS)
    .eq("user_id", userId)
    .maybeSingle();
  return (data as unknown as AgencyPublic) ?? null;
};

// Resolve qual tenant de agência o usuário logado administra. Com multi-admin
// (agency_members), o id da agência deixou de ser sempre o próprio user.id:
// um co-admin administra o tenant do founder. my_agency_ids() devolve as
// agências ativas do usuário (o founder recebe o próprio uid pelo seed).
export const getMyAgencyId = async (): Promise<string | null> => {
  // RPCs novos ainda não estão no types.ts gerado (UTF-16); cast como no resto do projeto.
  const { data } = await (supabase as any).rpc("my_agency_ids");
  const ids = (data as string[] | null) ?? [];
  if (ids.length > 1) {
    // Membro de mais de uma imobiliária: a principal da MAFUZ (onde entram os leads do Imoview) vem primeiro.
    const { data: principal } = await supabase.rpc("mafuz_main_agency_id");
    if (principal && ids.includes(principal as string)) return principal as string;
  }
  return ids[0] ?? null;
};

// Casa convites de admin pendentes (por uid OU e-mail) e concede a role 'agency'.
// Chamado no pós-login; idempotente. Retorna quantos convites foram aceitos.
export const acceptAgencyInvites = async (): Promise<number> => {
  const { data, error } = await (supabase as any).rpc("accept_agency_invites");
  if (error) return 0;
  return (data as number | null) ?? 0;
};

export const fetchAgencyBrokers = async (agencyUserId: string): Promise<AgencyBrokerPublic[]> => {
  const { data } = await supabase
    .from("agency_brokers")
    .select("id, broker_user_id, broker_name, creci")
    .eq("agency_user_id", agencyUserId)
    .eq("status", "active")
    .order("broker_name", { ascending: true });
  return (data as unknown as AgencyBrokerPublic[]) ?? [];
};

// Resolve o anunciante de um imóvel a partir do dono (properties.user_id):
// imobiliária direta → corretor vinculado (resolve a agência) → corretor autônomo.
// Retorna null para vendedores comuns (sem perfil profissional público).
export const fetchPropertyLister = async (propertyId: string): Promise<PropertyLister | null> => {
  const { data: prop } = await supabase
    .from("properties")
    .select("user_id")
    .eq("id", propertyId)
    .maybeSingle();
  const ownerId = (prop as { user_id?: string } | null)?.user_id;
  if (!ownerId) return null;

  // 1) O dono é uma imobiliária?
  const agency = await fetchAgencyByUserId(ownerId);
  if (agency) {
    return { kind: "agency", agencyId: agency.id, agencyName: agency.company_name, agencyLogo: agency.logo_url };
  }

  // 2) O dono é um corretor?
  const { data: broker } = await supabase
    .from("broker_profiles")
    .select("work_type, linked_company_name")
    .eq("user_id", ownerId)
    .maybeSingle();
  if (broker) {
    const b = broker as { work_type: string | null; linked_company_name: string | null };
    if (b.work_type === "linked") {
      // Vínculo ativo → resolve a agência navegável.
      const { data: link } = await supabase
        .from("agency_brokers")
        .select("agency_user_id")
        .eq("broker_user_id", ownerId)
        .eq("status", "active")
        .maybeSingle();
      const agencyUserId = (link as { agency_user_id?: string } | null)?.agency_user_id;
      if (agencyUserId) {
        const linkedAgency = await fetchAgencyByUserId(agencyUserId);
        if (linkedAgency) {
          return {
            kind: "broker_linked",
            agencyId: linkedAgency.id,
            agencyName: linkedAgency.company_name,
            agencyLogo: linkedAgency.logo_url,
          };
        }
      }
      // Sem agência navegável: exibe apenas o nome informado pelo corretor.
      if (b.linked_company_name) {
        return { kind: "broker_linked", agencyName: b.linked_company_name };
      }
    }
    return { kind: "broker_autonomous" };
  }

  // 3) Vendedor comum → sem anunciante profissional.
  return null;
};
