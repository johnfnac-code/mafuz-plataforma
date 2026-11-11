// Imoview Webhook — receives external notifications (e.g. property created/updated)
// and triggers the imoview-sync edge function in real-time.
// Endpoint: POST /functions/v1/imoview-webhook
// Optional auth: header `x-webhook-secret: <IMOVIEW_WEBHOOK_SECRET>` if configured.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const WEBHOOK_SECRET = Deno.env.get("IMOVIEW_WEBHOOK_SECRET");

    // Optional shared-secret protection
    if (WEBHOOK_SECRET) {
      const provided = req.headers.get("x-webhook-secret");
      if (provided !== WEBHOOK_SECRET) {
        return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const payload = await req.json().catch(() => ({}));
    const eventType = payload?.event || payload?.tipo || "imovel.updated";
    const externalId = payload?.codigo || payload?.id || null;

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);

    // Log the webhook receipt
    await supabase.from("imoview_sync_logs").insert({
      triggered_by: "webhook",
      received: 1,
      inserted: 0,
      updated: 0,
      image_rows: 0,
      endpoint: `webhook:${eventType}${externalId ? `:${externalId}` : ""}`,
    });

    // Fire the actual sync (limit small for webhook-triggered fast pulls)
    const syncRes = await fetch(`${SUPABASE_URL}/functions/v1/imoview-sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SERVICE_ROLE}`,
      },
      body: JSON.stringify({ action: "sync", limit: 50, triggered_by: "webhook" }),
    });

    const syncData = await syncRes.json().catch(() => ({}));

    // Avisa a Gabi (servidor do WhatsApp) para recarregar a carteira na hora e
    // rodar o Radar MAFUZ com o imóvel novo. Opcional: GABI_WEBHOOK_URL.
    const GABI_WEBHOOK_URL = Deno.env.get("GABI_WEBHOOK_URL");
    if (GABI_WEBHOOK_URL) {
      await fetch(GABI_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: eventType, codigo: externalId }),
      }).catch(() => undefined);
    }

    return new Response(JSON.stringify({
      ok: true, event: eventType, external_id: externalId,
      sync: syncData,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: (err as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
