import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { identificar, negar, dentroDoLimite } from "../_shared/acesso.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * enhance-photo
 * Receives an image (data URL or https URL) and returns an AI-enhanced version
 * with improved lighting, color, and tasteful virtual decor — using OpenAI's
 * image editing endpoint (gpt-image-1 via /v1/images/edits).
 *
 * Body: { imageUrl: string, mode?: "light" | "stage" }
 * Returns: { imageUrl: "data:image/png;base64,..." }
 */

// OpenAI's images/edits endpoint expects the image as a multipart file part
// (not base64 JSON like Gemini), so we materialize the input into a Blob.
async function imageUrlToBlob(imageUrl: string): Promise<{ blob: Blob; filename: string }> {
  let mime: string;
  let bytes: Uint8Array;

  if (imageUrl.startsWith("data:")) {
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error("invalid data URL");
    mime = match[1];
    const binary = atob(match[2]);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } else {
    const r = await fetch(imageUrl);
    if (!r.ok) throw new Error(`fetch image failed: ${r.status}`);
    mime = r.headers.get("content-type") || "image/jpeg";
    bytes = new Uint8Array(await r.arrayBuffer());
  }

  // gpt-image-1 accepts png / webp / jpg. Pick an extension matching the mime
  // so OpenAI parses the part with the right content type.
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  return { blob: new Blob([bytes], { type: mime }), filename: `input.${ext}` };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // Só conta logada, com limite por pessoa (cada chamada custa na OpenAI).
    const acesso = await identificar(req);
    if (!acesso.ok) return negar(acesso.status, acesso.erro, corsHeaders);
    if (acesso.via === "usuario" && !dentroDoLimite(`enhance:${acesso.userId}`, 30, 3600000)) return negar(429, "limite", corsHeaders);
    const { imageUrl, mode = "light" } = await req.json();
    // O site sempre manda a foto embutida (data:image/...). Endereços externos
    // são recusados: o servidor não busca URL arbitrária (evita SSRF).
    if (!imageUrl || typeof imageUrl !== "string" || !/^data:image\/(png|jpe?g|webp);base64,/i.test(imageUrl)) {
      return new Response(JSON.stringify({ error: "imageUrl must be a data:image URL" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (imageUrl.length > 16 * 1024 * 1024) {
      return new Response(JSON.stringify({ error: "image too large" }), {
        status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    if (!OPENAI_API_KEY) {
      return new Response(
        JSON.stringify({ error: "Enhance temporariamente indisponível. (OPENAI_API_KEY não configurada)" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const prompt =
      mode === "stage"
        ? "Enhance this real estate photo: balance exposure, recover highlights, brighten shadows, neutralize white balance, deepen wood/stone tones, sharpen architectural lines, and tastefully restage with subtle high-end neutral decor (clean linens, fresh flowers, minimal accents). Photorealistic, no warping, keep architecture and proportions intact, no text, no watermark."
        : "Enhance this real estate photo: professional editorial-grade lighting, natural HDR, balanced exposure, true-to-life white balance, gentle warmth, crisp architectural detail, remove glare and noise. Keep composition and contents 100% identical, photorealistic, no added objects, no text, no watermark.";

    // Image editing uses OpenAI's gpt-image-1 via the multipart /v1/images/edits endpoint.
    // gpt-image-1 always returns base64 (no url option); response shape differs from chat.
    const { blob, filename } = await imageUrlToBlob(imageUrl);
    const form = new FormData();
    form.append("model", "gpt-image-1");
    form.append("prompt", prompt);
    form.append("size", "auto");
    // quality=medium corta o tempo ~pela metade vs. high; combinado com
    // input_fidelity=high o resultado segue nítido e fiel ao original.
    form.append("quality", "medium");
    // input_fidelity=high preserva os detalhes do original (texturas, linhas de
    // arquitetura). Sem isso o modelo regenera "solto" e o resultado parece
    // amaciado/borrado em vez de aprimorado.
    form.append("input_fidelity", "high");
    form.append("image", blob, filename);

    const resp = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}` },
      body: form,
    });

    if (!resp.ok) {
      const t = await resp.text();
      console.error("OpenAI API error", resp.status, t);
      return new Response(
        JSON.stringify({ error: "openai_api_error", status: resp.status }),
        {
          status: resp.status === 429 ? 429 : 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const data = await resp.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) {
      return new Response(JSON.stringify({ error: "no_image_returned" }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // gpt-image-1 returns PNG by default.
    const out = `data:image/png;base64,${b64}`;
    return new Response(JSON.stringify({ imageUrl: out }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("enhance-photo error", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "unknown" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
