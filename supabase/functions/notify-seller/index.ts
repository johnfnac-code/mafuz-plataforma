import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { limitarTaxa } from "../_shared/limite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const bloqueio = await limitarTaxa(req, "notify-seller", 10, corsHeaders);
  if (bloqueio) return bloqueio;

  try {
    const { event_type, property_id, buyer_name, details } = await req.json();

    if (!event_type || !property_id) {
      return new Response(JSON.stringify({ error: "Missing event_type or property_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Get property owner
    const { data: property } = await supabaseAdmin
      .from("properties")
      .select("user_id, title")
      .eq("id", property_id)
      .single();

    if (!property) throw new Error("Property not found");

    // Create in-app notification for seller
    const notificationMap: Record<string, { title: string; message: string; type: string }> = {
      proposal: {
        title: "Nova proposta recebida",
        message: `${buyer_name || "Um comprador"} enviou uma proposta para "${property.title}". ${details || ""}`,
        type: "proposal",
      },
      visit_scheduled: {
        title: "Visita agendada",
        message: `${buyer_name || "Um comprador"} agendou uma visita para "${property.title}". ${details || ""}`,
        type: "visit",
      },
      visit_completed: {
        title: "Visita realizada",
        message: `A visita ao imóvel "${property.title}" foi concluída. ${details || ""}`,
        type: "visit",
      },
    };

    const notif = notificationMap[event_type];
    if (!notif) throw new Error(`Unknown event_type: ${event_type}`);

    await supabaseAdmin.from("notifications").insert({
      user_id: property.user_id,
      title: notif.title,
      message: notif.message,
      type: notif.type,
      related_entity_id: property_id,
      related_entity_type: "property",
    });

    // Track conversion event
    await supabaseAdmin.from("conversion_events").insert({
      event_type,
      property_id,
      user_id: property.user_id,
      metadata: { buyer_name, details },
    }).catch(() => {});

    // Notify Slack (no-op if SLACK_BOT_TOKEN not configured)
    try {
      const SLACK_BOT_TOKEN = Deno.env.get("SLACK_BOT_TOKEN");
      if (SLACK_BOT_TOKEN) {
        const emoji = event_type === "proposal" ? "💰" : "📅";
        await fetch("https://slack.com/api/chat.postMessage", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${SLACK_BOT_TOKEN}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          body: JSON.stringify({
            channel: "#notificacoes",
            text: `${emoji} *${notif.title}*\nImóvel: ${property.title}\n${notif.message}`,
          }),
        });
      }
    } catch {
      // Slack notification is non-critical
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("[NOTIFY-SELLER] Error:", msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
