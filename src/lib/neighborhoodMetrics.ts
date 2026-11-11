import { supabase } from "@/integrations/supabase/client";

export type NeighborhoodEvent =
  | "view"
  | "gallery_click"
  | "property_click"
  | "lead"
  | "schedule_visit";

export const trackNeighborhoodEvent = async (
  slug: string,
  event_type: NeighborhoodEvent,
  metadata: Record<string, unknown> = {}
) => {
  try {
    const { data: userRes } = await supabase.auth.getUser();
    await supabase.from("neighborhood_metrics" as any).insert({
      slug,
      event_type,
      user_id: userRes?.user?.id ?? null,
      metadata,
    } as any);
  } catch {
    // Silent fail — analytics never break UX
  }
};
