import { supabase } from "@/integrations/supabase/client";

export type ConversionEventType =
  | "page_view"
  | "lead_created"
  | "visit_scheduled"
  | "visit_completed"
  | "proposal_sent"
  | "proposal_accepted"
  | "deal_closed"
  | "boost_purchased"
  | "signup_completed"
  | "onboarding_completed";

interface TrackEventOptions {
  event_type: ConversionEventType;
  property_id?: string;
  metadata?: Record<string, unknown>;
}

/**
 * O navegador só registra navegação e marcos do próprio cadastro, pela função
 * mafuz_registrar_evento (migração 20261208140000). Fatos de negócio (lead,
 * visita, proposta, negócio, compra) já têm registro próprio nas tabelas e só
 * o servidor os grava em audit_events.
 */
const EVENTOS_DO_SITE = new Set<ConversionEventType>(["page_view", "signup_completed", "onboarding_completed"]);

export const trackConversion = async ({ event_type, property_id, metadata }: TrackEventOptions) => {
  if (!EVENTOS_DO_SITE.has(event_type)) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    await (supabase.rpc as unknown as (fn: string, a: Record<string, unknown>) => Promise<unknown>)("mafuz_registrar_evento", {
      _tipo: event_type,
      _metadata: { property_id: property_id || null, ...metadata },
    });
  } catch {
    // Analytics should never break the app
  }
};

export const trackPageView = (page: string) => {
  trackConversion({ event_type: "page_view", metadata: { page, referrer: document.referrer, timestamp: Date.now() } });
};
