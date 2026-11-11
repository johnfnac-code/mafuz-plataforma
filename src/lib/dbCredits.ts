import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";

// Tabelas/RPCs novas ainda fora do types.ts gerado — cast destipado (mesmo padrão
// de dbFurniture.ts). Após `supabase db push` + `gen types`, trocar `db` por `supabase`.
const db = supabase as unknown as SupabaseClient;

const formatBRL = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

// -----------------------------------------------------------------------------
// Tipos
// -----------------------------------------------------------------------------
export interface CreditLedgerEntry {
  id: string;
  delta: number;
  reason: string;          // grant | spend | refund | expire | adjust
  ref_type: string | null;
  ref_id: string | null;
  note: string | null;
  created_at: string;
}

export interface VitrineSlot {
  id: string;
  property_id: string;
  broker_user_id: string;
  slot_type: string;       // agency | credit
  position: number;
  credits_spent: number;
  status: string;          // active | expired | released
  occupied_at: string;
  expires_at: string | null;
}

export interface MySlotWithProperty extends VitrineSlot {
  property?: { id: string; title: string; neighborhood: string; city: string; price: number } | null;
}

export interface FreeSlotProperty {
  id: string;
  title: string;
  neighborhood: string;
  city: string;
  price: number;
  priceLabel: string;
  cost: number;            // custo em créditos para ocupar
  freeSlots: number;       // vagas-crédito livres (0..5)
  coverImage?: string;
}

// -----------------------------------------------------------------------------
// Custo (espelha public.vitrine_cost_for — mantido em sync com a migration)
// -----------------------------------------------------------------------------
export const vitrineCostFor = (price?: number | null): number => {
  if (price == null) return 20;
  if (price < 500_000) return 10;
  if (price < 1_000_000) return 20;
  if (price < 3_000_000) return 40;
  return 80;
};

// -----------------------------------------------------------------------------
// Saldo & histórico
// -----------------------------------------------------------------------------
export const fetchCreditBalance = async (userId: string): Promise<number> => {
  const { data } = await db
    .from("broker_credit_balances")
    .select("balance")
    .eq("broker_user_id", userId)
    .maybeSingle();
  return (data as { balance?: number } | null)?.balance ?? 0;
};

export const fetchCreditLedger = async (userId: string, limit = 50): Promise<CreditLedgerEntry[]> => {
  const { data } = await db
    .from("broker_credit_ledger")
    .select("id, delta, reason, ref_type, ref_id, note, created_at")
    .eq("broker_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as CreditLedgerEntry[]) || [];
};

export const fetchMeritCreditBalance = async (userId: string): Promise<number> => {
  const { data, error } = await db.rpc("broker_merit_credit_balance", { p_broker_user_id: userId });
  if (error) return 0;
  return Number(data) || 0;
};

export interface BrokerSubscription {
  plan: string;
  credits_per_cycle: number;
  status: string;
  current_period_end: string | null;
}

export const fetchBrokerSubscription = async (userId: string): Promise<BrokerSubscription | null> => {
  const { data } = await db
    .from("broker_subscriptions")
    .select("plan, credits_per_cycle, status, current_period_end")
    .eq("broker_user_id", userId)
    .maybeSingle();
  return (data as BrokerSubscription) ?? null;
};

// Status de aprovação do próprio corretor (RLS "Users can view own broker profile").
// 'approved' | 'pending' | 'rejected' | null (sem perfil de corretor).
export const fetchMyBrokerApproval = async (userId: string): Promise<string | null> => {
  const { data } = await db
    .from("broker_profiles")
    .select("approval_status")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as { approval_status?: string } | null)?.approval_status ?? null;
};

// -----------------------------------------------------------------------------
// Minhas vagas
// -----------------------------------------------------------------------------
export const fetchMyActiveSlots = async (userId: string): Promise<MySlotWithProperty[]> => {
  const { data } = await db
    .from("property_vitrine_slots")
    .select("*")
    .eq("broker_user_id", userId)
    .eq("status", "active")
    .order("occupied_at", { ascending: false });

  return comImoveis((data as VitrineSlot[]) || []);
};

/**
 * Item 85 — vagas que a IMOBILIÁRIA pagou para a equipe. O slot é do corretor
 * (`broker_user_id`); quem pagou fica em `paid_by_user_id`.
 */
export const fetchAgencyPaidSlots = async (agencyId: string): Promise<MySlotWithProperty[]> => {
  const { data } = await db
    .from("property_vitrine_slots")
    .select("*")
    .eq("paid_by_user_id", agencyId)
    .eq("status", "active")
    .order("occupied_at", { ascending: false });

  return comImoveis((data as VitrineSlot[]) || []);
};

/** Status de aprovação da imobiliária — 'approved' | 'pending' | 'rejected' | null. */
export const fetchAgencyApproval = async (agencyId: string): Promise<string | null> => {
  const { data } = await db
    .from("agency_profiles")
    .select("approval_status")
    .eq("user_id", agencyId)
    .maybeSingle();
  return (data as { approval_status?: string } | null)?.approval_status ?? null;
};

/** Junta título/bairro/preço do imóvel a cada vaga — uma consulta para todas. */
const comImoveis = async (slots: VitrineSlot[]): Promise<MySlotWithProperty[]> => {
  if (slots.length === 0) return [];

  const propIds = Array.from(new Set(slots.map((s) => s.property_id)));
  const { data: props } = await supabase
    .from("properties")
    .select("id, title, neighborhood, city, price")
    .in("id", propIds);
  const map: Record<string, MySlotWithProperty["property"]> = {};
  ((props as MySlotWithProperty["property"][]) || []).forEach((p) => { if (p) map[p.id] = p; });

  return slots.map((s) => ({ ...s, property: map[s.property_id] ?? null }));
};

// -----------------------------------------------------------------------------
// Imóveis com vaga-crédito livre (para o corretor ocupar)
// -----------------------------------------------------------------------------
export const fetchPropertiesWithFreeSlots = async (limit = 30): Promise<FreeSlotProperty[]> => {
  // Busca imóveis publicados e conta as vagas-crédito ativas de cada um.
  // Usa o client destipado porque `vitrine_credit_cost` ainda não está no types gerado.
  const { data: props } = await db
    .from("properties")
    .select("id, title, neighborhood, city, price, vitrine_credit_cost")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(200);

  const rows = (props as Array<{ id: string; title: string; neighborhood: string; city: string; price: number; vitrine_credit_cost: number | null }>) || [];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const { data: slots } = await db
    .from("property_vitrine_slots")
    .select("property_id")
    .in("property_id", ids)
    .eq("status", "active")
    .eq("slot_type", "credit");

  const usedByProp: Record<string, number> = {};
  ((slots as { property_id: string }[]) || []).forEach((s) => {
    usedByProp[s.property_id] = (usedByProp[s.property_id] || 0) + 1;
  });

  const result: FreeSlotProperty[] = [];
  for (const r of rows) {
    const free = 5 - (usedByProp[r.id] || 0);
    if (free <= 0) continue;
    result.push({
      id: r.id,
      title: r.title,
      neighborhood: r.neighborhood,
      city: r.city,
      price: Number(r.price) || 0,
      priceLabel: formatBRL(Number(r.price) || 0),
      cost: r.vitrine_credit_cost ?? vitrineCostFor(Number(r.price)),
      freeSlots: free,
    });
    if (result.length >= limit) break;
  }
  return result;
};

// -----------------------------------------------------------------------------
// Ocupar / liberar (RPCs atômicas)
// -----------------------------------------------------------------------------
const ERROR_LABELS: Record<string, string> = {
  nao_autenticado: "Você precisa estar logado.",
  nao_corretor: "Apenas corretores cadastrados podem ocupar vagas.",
  nao_aprovado: "Seu cadastro de corretor está em análise. Você poderá ocupar vagas após a aprovação.",
  imovel_inexistente: "Imóvel não encontrado.",
  imovel_nao_publicado: "Este imóvel não está publicado.",
  ja_ocupa: "Você já ocupa uma vaga neste imóvel.",
  limite_atingido: "Você atingiu o limite de vagas simultâneas.",
  sem_saldo: "Créditos insuficientes.",
  sem_vaga: "Não há vagas disponíveis neste imóvel.",
  // Item 85 — ocupação pela imobiliária
  nao_imobiliaria: "Esta conta não administra nenhuma imobiliária.",
  imobiliaria_nao_aprovada: "Sua imobiliária está em análise. A vitrine libera após a aprovação.",
  corretor_fora_da_equipe: "Esse corretor não tem vínculo ativo com a sua imobiliária.",
  corretor_nao_aprovado: "Esse corretor ainda não foi aprovado e não pode ir para a vitrine.",
  fora_da_carteira: "Esse imóvel não é da carteira da sua imobiliária.",
};

/* Mesma chave, texto diferente conforme quem ocupa: "Você já ocupa" não serve
   quando quem clicou é a imobiliária e quem já está lá é o corretor. */
const ERROR_LABELS_AGENCY: Record<string, string> = {
  ja_ocupa: "Esse corretor já ocupa uma vaga neste imóvel.",
  limite_atingido: "Esse corretor atingiu o limite de vagas simultâneas.",
  sem_saldo: "A imobiliária não tem créditos suficientes. Recarregue em Planos e Créditos.",
};

export const parseRpcError = (message?: string, sobrescritas: Record<string, string> = {}): string => {
  if (!message) return "Não foi possível ocupar a vaga.";
  const labels = { ...ERROR_LABELS, ...sobrescritas };
  /* Chave mais longa primeiro: `corretor_nao_aprovado` contém `nao_aprovado`, e
     achar a curta antes devolveria a mensagem do corretor para a imobiliária. */
  const key = Object.keys(labels)
    .sort((a, b) => b.length - a.length)
    .find((k) => message.includes(k));
  return key ? labels[key] : "Não foi possível ocupar a vaga.";
};

/**
 * Item 85 — a imobiliária coloca um corretor da equipe na vitrine de um imóvel da
 * carteira, pagando com os créditos DA CONTA DELA. Toda a validação (equipe,
 * carteira, saldo) é do RPC; aqui só se traduz o erro.
 */
export const occupyVitrineSlotAsAgency = async (
  propertyId: string,
  brokerUserId: string,
): Promise<{ ok: boolean; slot?: VitrineSlot; error?: string }> => {
  const { data, error } = await db.rpc("occupy_vitrine_slot_as_agency", {
    p_property_id: propertyId,
    p_broker_user_id: brokerUserId,
  });
  if (error) return { ok: false, error: parseRpcError(error.message, ERROR_LABELS_AGENCY) };
  return { ok: true, slot: data as VitrineSlot };
};

export const occupyVitrineSlot = async (
  propertyId: string,
): Promise<{ ok: boolean; slot?: VitrineSlot; error?: string }> => {
  const { data, error } = await db.rpc("occupy_vitrine_slot", { p_property_id: propertyId });
  if (error) return { ok: false, error: parseRpcError(error.message) };
  return { ok: true, slot: data as VitrineSlot };
};

export const occupyMeritVitrineSlot = async (
  propertyId: string,
): Promise<{ ok: boolean; slot?: VitrineSlot; error?: string }> => {
  const { data, error } = await db.rpc("occupy_merit_vitrine_slot", { p_property_id: propertyId });
  if (error) return { ok: false, error: "Não foi possível ocupar a vaga de mérito. Verifique se ainda há créditos e vagas disponíveis." };
  return { ok: true, slot: data as VitrineSlot };
};

export const releaseVitrineSlot = async (
  slotId: string,
): Promise<{ ok: boolean; error?: string }> => {
  const { error } = await db.rpc("release_vitrine_slot", { p_slot_id: slotId });
  if (error) return { ok: false, error: "Não foi possível liberar a vaga." };
  return { ok: true };
};

// -----------------------------------------------------------------------------
// Vitrine pública de um imóvel (corretores com vaga ativa) — usado na Fase 2
// -----------------------------------------------------------------------------
export const fetchVitrineSlots = async (propertyId: string): Promise<VitrineSlot[]> => {
  const { data } = await db
    .from("property_vitrine_slots")
    .select("*")
    .eq("property_id", propertyId)
    .eq("status", "active")
    .order("position", { ascending: true });
  return (data as VitrineSlot[]) || [];
};

// -----------------------------------------------------------------------------
// Cards da vitrine pública (FASE 2)
// -----------------------------------------------------------------------------
export type VitrineSlotKind = "captador" | "agency" | "credit";

// Espelha public.broker_vitrine_cards (view pública-segura) — linha crua.
export interface BrokerVitrineCard {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  creci: string;
  creci_uf: string;
  specialty: string | null;   // enum: luxury_residential | commercial | launches | investment
  areas_of_operation: string[] | null;
  years_experience: string | null;
  bio: string | null;
  avg_rating: number;
  review_count: number;
  total_visits: number;
}

// Card renderizável da vitrine. Pode ser um corretor OU uma imobiliária (o card
// de agência aparece automaticamente quando o captador pertence a uma agência).
export type VitrineBrokerCard = BrokerVitrineCard & {
  entity: "broker";
  kind: VitrineSlotKind;       // captador | agency | credit
  position: number;            // 0 captador, 1..2 agência, 3..7 crédito
};
export interface VitrineAgencyCard {
  entity: "agency";
  kind: VitrineSlotKind;       // 'agency'
  position: number;
  agency_id: string;
  company_name: string;
  logo_url: string | null;
}
export type VitrineCard = VitrineBrokerCard | VitrineAgencyCard;

export interface PropertyVitrine {
  cards: VitrineCard[];        // já ordenados por posição (captador → agência → crédito)
  freeCreditSlots: number;     // vagas-crédito livres (0..5) → cards de convite
}

const fetchBrokerCards = async (userIds: string[]): Promise<Record<string, BrokerVitrineCard>> => {
  if (userIds.length === 0) return {};
  const { data } = await db
    .from("broker_vitrine_cards")
    .select("*")
    .in("user_id", userIds);
  const map: Record<string, BrokerVitrineCard> = {};
  ((data as BrokerVitrineCard[]) || []).forEach((c) => { map[c.user_id] = c; });
  return map;
};

// Resolve a imobiliária a que um corretor pertence (vínculo ativo em
// agency_brokers → agency_profiles APROVADA). Base do cascade captador→agência.
const fetchBrokerAgency = async (
  brokerUserId: string,
): Promise<{ agency_id: string; company_name: string; logo_url: string | null } | null> => {
  const { data: link } = await db
    .from("agency_brokers")
    .select("agency_user_id")
    .eq("broker_user_id", brokerUserId)
    .eq("status", "active")
    .maybeSingle();
  const agencyUserId = (link as { agency_user_id?: string } | null)?.agency_user_id;
  if (!agencyUserId) return null;

  const { data: ag } = await db
    .from("agency_profiles")
    .select("id, company_name, logo_url, approval_status")
    .eq("user_id", agencyUserId)
    .maybeSingle();
  const a = ag as { id: string; company_name: string; logo_url: string | null; approval_status: string } | null;
  if (!a || a.approval_status !== "approved") return null;
  return { agency_id: a.id, company_name: a.company_name, logo_url: a.logo_url };
};

// O dono do imóvel é uma imobiliária aprovada? (listagem direta / importada)
const fetchOwnerAgency = async (
  ownerUserId: string,
): Promise<{ agency_id: string; company_name: string; logo_url: string | null } | null> => {
  const { data: ag } = await db
    .from("agency_profiles")
    .select("id, company_name, logo_url, approval_status")
    .eq("user_id", ownerUserId)
    .maybeSingle();
  const a = ag as { id: string; company_name: string; logo_url: string | null; approval_status: string } | null;
  if (!a || a.approval_status !== "approved") return null;
  return { agency_id: a.id, company_name: a.company_name, logo_url: a.logo_url };
};

// Monta a vitrine pública de um imóvel:
//   • captador (posição 0) = quem ANUNCIOU (listing_broker_id) ou, na falta, o
//     dono se for corretor. Computado, passivo.
//   • se o captador pertence a uma imobiliária → card de agência (posição 1),
//     também computado (uma das 2 vagas de agência é auto-preenchida).
//   • slots ativos (agency/credit) daquele imóvel.
export const fetchPropertyVitrine = async (propertyId: string): Promise<PropertyVitrine> => {
  const [slots, { data: prop }] = await Promise.all([
    fetchVitrineSlots(propertyId),
    db.from("properties").select("user_id, listing_broker_id").eq("id", propertyId).maybeSingle(),
  ]);

  const p = prop as { user_id?: string; listing_broker_id?: string | null } | null;
  const ownerId = p?.user_id ?? null;
  const listingBrokerId = p?.listing_broker_id ?? null;
  const slotBrokerIds = slots.map((s) => s.broker_user_id);

  // Captador = quem anunciou; fallback para o dono (que só vira card se for corretor).
  const captadorCandidate = listingBrokerId ?? ownerId;
  const wantCaptador = !!captadorCandidate && !slotBrokerIds.includes(captadorCandidate);

  const brokerIds = Array.from(new Set([...(wantCaptador ? [captadorCandidate!] : []), ...slotBrokerIds]));
  const cardsById = await fetchBrokerCards(brokerIds);

  const cards: VitrineCard[] = [];
  let captadorBrokerId: string | null = null;

  if (wantCaptador && cardsById[captadorCandidate!]) {
    cards.push({ ...cardsById[captadorCandidate!], entity: "broker", kind: "captador", position: 0 });
    captadorBrokerId = captadorCandidate!;
  }

  // Agência em destaque (posição 1, computada): a do captador; na ausência dela,
  // a agência DONA do imóvel (listagem direta / importada via Imoview). Assim,
  // todo imóvel com uma imobiliária por trás exibe a agência na vitrine.
  let vitrineAgency = captadorBrokerId ? await fetchBrokerAgency(captadorBrokerId) : null;
  if (!vitrineAgency && ownerId) {
    vitrineAgency = await fetchOwnerAgency(ownerId);
  }
  if (vitrineAgency) {
    cards.push({
      entity: "agency", kind: "agency", position: 1,
      agency_id: vitrineAgency.agency_id, company_name: vitrineAgency.company_name, logo_url: vitrineAgency.logo_url,
    });
  }

  for (const s of slots) {
    const base = cardsById[s.broker_user_id];
    if (!base) continue; // corretor não aprovado / sem perfil público — omite do card
    const kind: VitrineSlotKind = s.slot_type === "agency" ? "agency" : "credit";
    cards.push({ ...base, entity: "broker", kind, position: s.position });
  }

  cards.sort((a, b) => a.position - b.position);

  const usedCredit = slots.filter((s) => s.slot_type === "credit").length;
  return { cards, freeCreditSlots: Math.max(0, 5 - usedCredit) };
};

// Cria o lead da vitrine atribuído ao corretor do card (pula round-robin).
export const createVitrineLead = async (params: {
  propertyId: string;
  brokerUserId: string;
  name: string;
  email: string;
  phone: string;
  notes?: string;
  interest?: string;
}): Promise<{ ok: boolean; error?: string }> => {
  const { error } = await db.rpc("create_vitrine_lead", {
    p_property_id: params.propertyId,
    p_broker_user_id: params.brokerUserId,
    p_name: params.name,
    p_email: params.email,
    p_phone: params.phone,
    p_notes: params.notes ?? null,
    p_interest: params.interest ?? "buy",
  });
  if (error) {
    return { ok: false, error: error.message.includes("dados_incompletos")
      ? "Preencha nome e telefone."
      : "Não foi possível enviar. Tente novamente." };
  }
  return { ok: true };
};
