import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { limitarTaxa } from "../_shared/limite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * generate-depth-map
 * Gera (idempotente) um depth map para uma property_image usando Replicate
 * (Depth Anything v2 small). Salva o PNG no bucket `property-depth-maps` e
 * atualiza `property_images.depth_url` + `tour_type = 'depth_2_5d'`.
 *
 * Body: { image_id: string }
 * Returns: { depth_url: string, tour_type: 'depth_2_5d' | 'panorama360' }
 *
 * Idempotência: se `depth_url` já estiver setado, retorna sem chamar Replicate.
 * Se a imagem for panorama equirretangular (aspect ≈ 2:1) o depth map não faz
 * sentido — apenas marca `tour_type='panorama360'` e retorna.
 */

// Depth Anything v2 — rápido (~2-4s), barato (~$0.0006/run), excelente qualidade.
// Modelo de comunidade no Replicate: precisamos descobrir o version hash atual
// antes de criar a predição (endpoint /v1/models/.../predictions só funciona
// em modelos oficiais com default version setada).
const REPLICATE_OWNER = "chenxwh";
const REPLICATE_MODEL = "depth-anything-v2";

async function getLatestVersion(token: string): Promise<string> {
  const r = await fetch(
    `https://api.replicate.com/v1/models/${REPLICATE_OWNER}/${REPLICATE_MODEL}`,
    { headers: { Authorization: `Token ${token}` } },
  );
  if (!r.ok) {
    const t = await r.text();
    throw new Error(`replicate_get_model_failed: ${r.status} ${t.slice(0, 200)}`);
  }
  const data = await r.json();
  const versionId = data?.latest_version?.id;
  if (!versionId) throw new Error("replicate_no_latest_version");
  return versionId;
}

async function callReplicate(token: string, fileUrl: string): Promise<string> {
  // 1. Descobre a versão atual do modelo
  const version = await getLatestVersion(token);

  // 2. Cria predição com a versão explícita
  const create = await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      Authorization: `Token ${token}`,
      "Content-Type": "application/json",
      Prefer: "wait=25",
    },
    body: JSON.stringify({
      version,
      input: { image: fileUrl, model_size: "Small" },
    }),
  });

  if (!create.ok) {
    const t = await create.text();
    throw new Error(`replicate_create_failed: ${create.status} ${t.slice(0, 300)}`);
  }

  let prediction = await create.json();

  // 2. Poll se ainda não terminou (modo sync pode falhar / timeout)
  const deadline = Date.now() + 25_000;
  while (
    prediction.status !== "succeeded" &&
    prediction.status !== "failed" &&
    prediction.status !== "canceled" &&
    Date.now() < deadline
  ) {
    await new Promise((r) => setTimeout(r, 800));
    const poll = await fetch(prediction.urls.get, {
      headers: { Authorization: `Token ${token}` },
    });
    if (!poll.ok) throw new Error(`replicate_poll_failed: ${poll.status}`);
    prediction = await poll.json();
  }

  if (prediction.status !== "succeeded") {
    throw new Error(`replicate_status_${prediction.status}: ${prediction.error || ""}`);
  }

  // chenxwh/depth-anything-v2 retorna `output` como objeto { grey_depth, color_depth }.
  // Para parallax 2.5D usamos grey_depth (luminância = profundidade linear);
  // color_depth aplica paleta de cores e não serve para reconstrução geométrica.
  const out = prediction.output;
  const outputUrl =
    typeof out === "string" ? out :
    Array.isArray(out) ? out[0] :
    (out?.grey_depth ?? out?.color_depth);
  if (!outputUrl) {
    console.error("replicate_no_output: prediction.output shape =", JSON.stringify(out));
    throw new Error("replicate_no_output");
  }
  return outputUrl;
}

async function getImageAspectRatio(fileUrl: string): Promise<number | null> {
  // Lê os primeiros bytes para extrair as dimensões do JPEG/PNG sem baixar tudo
  try {
    const head = await fetch(fileUrl, { headers: { Range: "bytes=0-65535" } });
    if (!head.ok) return null;
    const buf = new Uint8Array(await head.arrayBuffer());

    // JPEG SOF markers (FFC0..FFCF, exceto FFC4/FFC8/FFCC)
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        const isSOF =
          marker >= 0xc0 && marker <= 0xcf &&
          marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
        if (isSOF) {
          const h = (buf[i + 5] << 8) | buf[i + 6];
          const w = (buf[i + 7] << 8) | buf[i + 8];
          if (w > 0 && h > 0) return w / h;
          return null;
        }
        const segLen = (buf[i + 2] << 8) | buf[i + 3];
        i += 2 + segLen;
      }
    }

    // PNG: dimensões em bytes 16..23 após assinatura de 8 bytes
    if (
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    ) {
      const w = (buf[16] << 24) | (buf[17] << 16) | (buf[18] << 8) | buf[19];
      const h = (buf[20] << 24) | (buf[21] << 16) | (buf[22] << 8) | buf[23];
      if (w > 0 && h > 0) return w / h;
    }
  } catch {
    // ignora — aspect_ratio fica null e seguimos
  }
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const bloqueio = await limitarTaxa(req, "generate-depth-map", 6, corsHeaders);
  if (bloqueio) return bloqueio;

  try {
    const { image_id } = await req.json();
    if (!image_id || typeof image_id !== "string") {
      return new Response(JSON.stringify({ error: "image_id is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("supabase_env_missing");
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // 1. Lê a imagem
    const { data: img, error: readErr } = await supabase
      .from("property_images")
      .select("id, file_url, depth_url, tour_type, aspect_ratio")
      .eq("id", image_id)
      .single();
    if (readErr || !img) {
      return new Response(JSON.stringify({ error: "image_not_found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Idempotência: já gerado
    if (img.depth_url && img.tour_type === "depth_2_5d") {
      return new Response(JSON.stringify({
        depth_url: img.depth_url, tour_type: img.tour_type, cached: true,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // 3. Detecta panorama equirretangular: se aspect ≈ 2.0, atualiza e retorna
    let aspect = img.aspect_ratio as number | null;
    if (aspect == null) {
      aspect = await getImageAspectRatio(img.file_url);
      if (aspect != null) {
        await supabase.from("property_images")
          .update({ aspect_ratio: aspect })
          .eq("id", image_id);
      }
    }
    if (aspect != null && Math.abs(aspect - 2.0) < 0.05) {
      await supabase.from("property_images")
        .update({ tour_type: "panorama360" })
        .eq("id", image_id);
      return new Response(JSON.stringify({
        depth_url: null, tour_type: "panorama360", reason: "equirectangular_detected",
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // 4. Gera depth via Replicate
    const REPLICATE_API_TOKEN = Deno.env.get("REPLICATE_API_TOKEN");
    if (!REPLICATE_API_TOKEN) {
      return new Response(JSON.stringify({
        error: "depth_indisponivel",
        message: "REPLICATE_API_TOKEN não configurado. Tour ficará em modo flat.",
      }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    let depthSourceUrl: string;
    try {
      depthSourceUrl = await callReplicate(REPLICATE_API_TOKEN, img.file_url);
    } catch (e) {
      console.error("replicate_failed", e);
      return new Response(JSON.stringify({
        error: "depth_generation_failed",
        message: (e as Error).message,
      }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // 5. Baixa o PNG e faz upload no bucket
    const depthResp = await fetch(depthSourceUrl);
    if (!depthResp.ok) throw new Error(`download_depth_failed: ${depthResp.status}`);
    const depthBytes = new Uint8Array(await depthResp.arrayBuffer());

    const path = `${image_id}.png`;
    const { error: upErr } = await supabase.storage
      .from("property-depth-maps")
      .upload(path, depthBytes, { contentType: "image/png", upsert: true });
    if (upErr) throw new Error(`storage_upload_failed: ${upErr.message}`);

    const { data: pub } = supabase.storage
      .from("property-depth-maps")
      .getPublicUrl(path);
    const depthPublicUrl = pub.publicUrl;

    // 6. Atualiza property_images
    const { error: updErr } = await supabase.from("property_images").update({
      depth_url: depthPublicUrl,
      tour_type: "depth_2_5d",
      depth_generated_at: new Date().toISOString(),
    }).eq("id", image_id);
    if (updErr) throw new Error(`db_update_failed: ${updErr.message}`);

    return new Response(JSON.stringify({
      depth_url: depthPublicUrl,
      tour_type: "depth_2_5d",
      cached: false,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    console.error("generate-depth-map error", e);
    return new Response(JSON.stringify({
      error: e instanceof Error ? e.message : "unknown",
    }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
