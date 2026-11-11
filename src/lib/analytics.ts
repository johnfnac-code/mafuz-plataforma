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

export const trackConversion = async ({ event_type, property_id, metadata }: TrackEventOptions) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from("audit_events").insert({
      event_type,
      user_id: user.id,
      metadata: { property_id: property_id || null, ...metadata },
    });
  } catch {
    // Analytics should never break the app
  }
};

export const trackPageView = (page: string) => {
  trackConversion({ event_type: "page_view", metadata: { page, referrer: document.referrer, timestamp: Date.now() } });
};
