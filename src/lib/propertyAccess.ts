import { supabase } from "@/integrations/supabase/client";
import { getAnonSessionId } from "@/lib/session";
import { isUuid } from "@/lib/dbProperty";

// RPC ainda não está nos tipos gerados (types.ts). Mesmo padrão de dbReferral.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

// Camada de captura da auditoria de acessos a imóveis (ver migrations
// property_access_events + track_property_access). Best-effort: analytics nunca
// podem quebrar a UX, então toda falha é engolida — mesmo padrão de analytics.ts
// e neighborhoodMetrics.ts.
export type PropertyAccessEvent =
  | "view"
  | "gallery_open"
  | "tour_3d"
  | "lead"
  | "schedule_visit"
  | "share";

export type PropertyAccessSource =
  | "detail_page"
  | "map"
  | "vitrine"
  | "recommendation";

export const trackPropertyAccess = async (
  propertyId: string,
  eventType: PropertyAccessEvent = "view",
  source: PropertyAccessSource = "detail_page",
  metadata: Record<string, unknown> = {},
): Promise<void> => {
  // O catálogo estático usa slugs (não-UUID); só imóveis reais do banco são
  // rastreáveis — o RPC valida `properties.status = 'published'`.
  if (!propertyId || !isUuid(propertyId)) return;
  try {
    await db.rpc("track_property_access", {
      p_property_id: propertyId,
      p_event_type: eventType,
      p_session_id: getAnonSessionId() || null,
      p_source: source,
      p_metadata: metadata,
    });
  } catch {
    // silencioso por design
  }
};
