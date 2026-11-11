// Link personalizado do corretor — camada de dados.
//
// O corretor gera um link de um imóvel; quem entra por ele fica atribuído a esse
// corretor durante toda a sessão. A atribuição é resolvida NO SERVIDOR a partir do
// token: o client nunca envia o broker_user_id, então não dá para forjar.
import { supabase } from "@/integrations/supabase/client";

// O parâmetro é `corretor`, não `ref` — `?ref=` já pertence ao programa de
// indicação de cadastro (Index.tsx + edge function track-referral).
export const REFERRAL_PARAM = "corretor";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface ReferralLink {
  token: string;
  expiresAt: string;
  url: string;
}

export interface ResolvedReferral {
  brokerUserId: string;
  propertyId: string;
}

export const referralUrlFor = (token: string, propertyId: string) =>
  `${window.location.origin}/imovel/${propertyId}?${REFERRAL_PARAM}=${token}`;

/** Gera (ou recupera) o link do corretor logado para um imóvel. Idempotente. */
export const createReferralLink = async (
  propertyId: string,
): Promise<{ ok: boolean; link?: ReferralLink; error?: string }> => {
  const { data, error } = await db.rpc("create_broker_referral_link", { p_property_id: propertyId });
  if (error) {
    const msg = error.message || "";
    if (msg.includes("nao_corretor")) return { ok: false, error: "Apenas corretores aprovados podem gerar links." };
    if (msg.includes("nao_autenticado")) return { ok: false, error: "Faça login para gerar o link." };
    return { ok: false, error: "Não foi possível gerar o link. Tente novamente." };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.token) return { ok: false, error: "Não foi possível gerar o link." };
  return {
    ok: true,
    link: { token: row.token, expiresAt: row.expires_at, url: referralUrlFor(row.token, propertyId) },
  };
};

/** Resolve o token da URL. Retorna null se inválido, revogado ou expirado. */
export const resolveReferral = async (token: string): Promise<ResolvedReferral | null> => {
  const { data, error } = await db.rpc("resolve_broker_referral", { p_token: token });
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.broker_user_id) return null;
  return { brokerUserId: row.broker_user_id, propertyId: row.property_id };
};

/**
 * Cria um lead já atribuído ao corretor do link (quando há token válido).
 *
 * Substitui o insert direto em agency_leads: como não existe policy de INSERT
 * anônimo nessa tabela, o insert do client falhava calado para todo visitante
 * deslogado. Esta RPC é SECURITY DEFINER e grava de verdade.
 */
export const createAttributedLead = async (params: {
  name: string;
  phone: string;
  email?: string;
  propertyId?: string;
  referralToken?: string | null;
  notes?: string;
  interest?: string;
  source?: string;
}): Promise<{ ok: boolean; leadId?: string; error?: string }> => {
  const { data, error } = await db.rpc("create_attributed_lead", {
    p_name: params.name,
    p_phone: params.phone,
    p_email: params.email ?? null,
    p_property_id: params.propertyId ?? null,
    p_referral_token: params.referralToken ?? null,
    p_notes: params.notes ?? null,
    p_interest: params.interest ?? "buy",
    p_source: params.source ?? "site_property",
  });
  if (error) {
    return {
      ok: false,
      error: error.message?.includes("dados_incompletos")
        ? "Preencha nome e telefone."
        : "Não foi possível enviar. Tente novamente.",
    };
  }
  return { ok: true, leadId: data as string };
};
