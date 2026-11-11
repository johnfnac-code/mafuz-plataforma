// Fila de busca ativa de imóvel — camada de dados.
//
// O briefing enviado no chat vira uma linha em property_search_requests. Um job
// (pg_cron → search-request-worker) consome a fila e roda a cascata de fontes:
// estoque próprio → base de planilhas → Imoview → agente web_search.
//
// O resultado nunca vai direto ao cliente: entra como `pending` e passa por
// curadoria humana no dashboard.
import { supabase } from "@/integrations/supabase/client";
import type { SearchBriefing } from "@/lib/searchBriefing";

// Os tipos gerados do Supabase ainda não conhecem estas tabelas/RPCs (foram
// criadas na migration 20260813140000). Mesmo padrão de dbReferral.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type SearchRequestStatus =
  | "queued" | "processing" | "pending_review" | "delivered" | "failed" | "expired";

export type ResultSource = "internal" | "knowledge_base" | "imoview" | "web";
export type ResultReviewStatus = "pending" | "approved" | "rejected" | "sent";

export interface SearchRequest {
  id: string;
  lead_id: string | null;
  contact_name: string;
  contact_phone: string;
  contact_email: string | null;
  briefing: Partial<SearchBriefing>;
  status: SearchRequestStatus;
  attempts: number;
  last_error: string | null;
  deadline_at: string;
  processed_at: string | null;
  created_at: string;
  /** Agregados da view property_search_queue. */
  results_total: number;
  results_pending: number;
  results_approved: number;
  results_web: number;
  best_match: number | null;
}

export interface SearchResult {
  id: string;
  request_id: string;
  source: ResultSource;
  property_id: string | null;
  external_url: string | null;
  external_code: string | null;
  title: string;
  price: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  parking: number | null;
  neighborhood: string | null;
  city: string | null;
  image_url: string | null;
  match_score: number | null;
  rationale: string | null;
  review_status: ResultReviewStatus;
  review_note: string | null;
  created_at: string;
}

/** Enfileira a busca. Chamada pelo formulário do chat (visitante anônimo). */
export const enqueuePropertySearch = async (params: {
  name: string;
  phone: string;
  briefing: SearchBriefing;
  email?: string;
  leadId?: string;
}): Promise<{ ok: boolean; requestId?: string; error?: string }> => {
  const { data, error } = await db.rpc("enqueue_property_search", {
    p_name: params.name,
    p_phone: params.phone,
    p_briefing: params.briefing,
    p_email: params.email ?? null,
    p_lead_id: params.leadId ?? null,
  });
  if (error) {
    const msg = error.message ?? "";
    return {
      ok: false,
      error: msg.includes("dados_incompletos") ? "Preencha nome e telefone."
        : msg.includes("limite_excedido") ? "Você já registrou buscas demais na última hora."
        : "Não foi possível registrar a busca.",
    };
  }
  return { ok: true, requestId: data as string };
};

/** Fila para a tela de curadoria. Lê a view (com os agregados por requisição). */
export const fetchSearchQueue = async (limit = 50): Promise<SearchRequest[]> => {
  const { data, error } = await db
    .from("property_search_queue")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return error || !data ? [] : (data as SearchRequest[]);
};

export const fetchSearchResults = async (requestId: string): Promise<SearchResult[]> => {
  const { data, error } = await db
    .from("property_search_results")
    .select("*")
    .eq("request_id", requestId)
    .order("match_score", { ascending: false, nullsFirst: false });
  return error || !data ? [] : (data as SearchResult[]);
};

/** Aprova ou rejeita um candidato. `reviewed_by` fica registrado para auditoria. */
export const reviewSearchResult = async (
  resultId: string,
  status: Extract<ResultReviewStatus, "approved" | "rejected">,
  note?: string,
): Promise<boolean> => {
  const { data: sessionData } = await supabase.auth.getUser();
  const { error } = await db
    .from("property_search_results")
    .update({
      review_status: status,
      reviewed_by: sessionData?.user?.id ?? null,
      reviewed_at: new Date().toISOString(),
      review_note: note ?? null,
    })
    .eq("id", resultId);
  return !error;
};

/**
 * Marca a requisição como entregue.
 *
 * Hoje é só a baixa manual da fila: o CANAL de envio ao cliente (WhatsApp) ainda
 * será definido. Quando existir, é aqui que o disparo entra — os aprovados já
 * estão selecionados e prontos.
 */
export const markSearchDelivered = async (requestId: string): Promise<boolean> => {
  const { error } = await db
    .from("property_search_requests")
    .update({ status: "delivered" })
    .eq("id", requestId);
  if (error) return false;
  await db
    .from("property_search_results")
    .update({ review_status: "sent" })
    .eq("request_id", requestId)
    .eq("review_status", "approved");
  return true;
};

/** Reprocessa uma busca (volta para a fila). Preserva o que já foi curado. */
export const requeueSearch = async (requestId: string): Promise<boolean> => {
  const { error } = await db
    .from("property_search_requests")
    .update({ status: "queued", attempts: 0, last_error: null, claimed_at: null })
    .eq("id", requestId);
  return !error;
};
