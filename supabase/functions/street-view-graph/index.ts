import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { limitarTaxa } from "../_shared/limite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * street-view-graph
 * Receives a list of equirectangular 360 panoramas and uses Gemini Vision
 * (via Lovable AI Gateway) to detect doors / passages and infer a navigation
 * graph between rooms — same shape used by ImmersiveTour's NAV constant.
 *
 * Body: { rooms: [{ key: string, label: string, url: string }] }
 * Returns: { graph: Record<string, { to: string; yaw: number; label?: string }[]> }
 */
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const bloqueio = await limitarTaxa(req, "street-view-graph", 20, corsHeaders);
  if (bloqueio) return bloqueio;

  try {
    const { rooms } = await req.json();
    if (!Array.isArray(rooms) || rooms.length === 0) {
      return new Response(JSON.stringify({ error: "rooms[] is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
    if (!GEMINI_API_KEY) {
      return new Response(
        JSON.stringify({ error: "Visão IA temporariamente indisponível.", graph: {} }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const roomList = rooms.map((r: any) => `${r.key} (${r.label})`).join(", ");
    const systemPrompt = `You are an architectural vision model. Given equirectangular 360 photos of rooms in a property, detect visible doors / openings and infer which room each opening leads to. Return a JSON navigation graph.

Available rooms: ${roomList}.

For each input room, list 1–4 neighbors with:
- "to": neighbor room key (must be in the list)
- "yaw": door direction in degrees (0 = front center of the panorama, 90 = right, 180 = back, -90 = left)
- "label": short label (optional)

Only connect rooms that plausibly share a wall in a typical floor plan.`;

    const userContent: any[] = [
      { type: "text", text: "Analyze these 360 panoramas and produce the navigation graph." },
    ];
    for (const r of rooms) {
      userContent.push({ type: "text", text: `\nRoom key: ${r.key} — ${r.label}` });
      userContent.push({ type: "image_url", image_url: { url: r.url } });
    }

    const tool = {
      type: "function",
      function: {
        name: "emit_graph",
        description: "Emit the navigation graph",
        parameters: {
          type: "object",
          properties: {
            graph: {
              type: "object",
              additionalProperties: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    to: { type: "string" },
                    yaw: { type: "number" },
                    label: { type: "string" },
                  },
                  required: ["to", "yaw"],
                },
              },
            },
          },
          required: ["graph"],
        },
      },
    };

    const resp = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GEMINI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gemini-2.5-pro",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
        tools: [tool],
        tool_choice: { type: "function", function: { name: "emit_graph" } },
      }),
    });

    if (!resp.ok) {
      const t = await resp.text();
      console.error("Gemini API error", resp.status, t);
      return new Response(JSON.stringify({ error: "gemini_api_error", status: resp.status }), {
        status: resp.status === 429 ? 429 : 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const data = await resp.json();
    const call = data.choices?.[0]?.message?.tool_calls?.[0];
    const args = call ? JSON.parse(call.function.arguments) : { graph: {} };

    return new Response(JSON.stringify(args), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("street-view-graph error", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "unknown" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
