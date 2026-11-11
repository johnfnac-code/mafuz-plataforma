// calculate-wsi-basic — WSI PROVISÓRIO (heurística determinística)
// ---------------------------------------------------------------------------
// Versão leve e autocontida do WSI: NÃO usa IA nem web. Calcula um score 0–100
// a partir dos próprios dados do imóvel (fotos, documentos, localização, estrutura,
// amenidades e posicionamento de preço por m² vs. mediana do bairro). Rápida e
// 100% confiável — pensada para rodar enquanto a calculate-wsi (v7.1 / Gemini) não
// está operacional. Mantém o MESMO contrato e fluxo da v7.1:
//   - body: { property_id, listing?, mode? }
//   - WSI >= 65 → published ; < 65 → pending_approval + pending_listings roteado
//   - grava property_wsi_scores (overall_score + colunas legadas + details JSON)
//   - denormaliza em properties.wsi_cached_score / wsi_cached_at / wsi_classification
//   - mode "score_only" recalcula sem mexer em status/pendência
// Por ser determinística e rápida, roda INLINE (sem background).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { identificar, negar, podeAdministrarImovel } from "../_shared/acesso.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// MAFUZ: todo anúncio passa pela aprovação do administrador. Só publica sozinho
// se AUTO_PUBLICAR_MFI=true nos segredos do projeto.
const AUTO_PUBLICAR = (Deno.env.get("AUTO_PUBLICAR_MFI") ?? "false") === "true";
const PUBLISH_THRESHOLD = 65;

const normalize = (v: string) =>
  (v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Mediana de venda R$/m² por bairro premium BH/RMBH (referência de mercado interna).
const MEDIAN_M2: Record<string, number> = {
  "vila del rey": 18200, "mangabeiras": 17100, "belvedere": 16350, "vale dos cristais": 16000,
  "savassi": 15800, "vila da serra": 14800, "santo agostinho": 14500, "lourdes": 13200,
  "funcionarios": 12000, "alphaville": 12000, "lagoa dos ingleses": 12000, "vila castela": 12000,
  "anchieta": 14000, "cidade jardim": 13000, "sion": 9800, "buritis": 8500,
};

// Localização em tiers (em vez de binário premium/não-premium).
const TIER1 = ["belvedere", "mangabeiras", "vila del rey", "vila da serra", "vale dos cristais", "savassi", "lourdes", "santo agostinho", "anchieta"];
const TIER2 = ["funcionarios", "sion", "cidade jardim", "vila castela", "alphaville", "lagoa dos ingleses", "buritis", "serra"];

function locationScore(neighborhood: string): number {
  const n = normalize(neighborhood);
  if (TIER1.some((t) => n.includes(t))) return 90;
  if (TIER2.some((t) => n.includes(t))) return 78;
  return 62; // bairro fora da curva premium conhecida — neutro
}

// Price Positioning determinístico: preço/m² vs. mediana do bairro (bandas v7.1).
function priceScore(price: number, area: number, neighborhood: string): { score: number; priceM2: number | null; median: number | null } {
  const median = MEDIAN_M2[normalize(neighborhood)] ?? null;
  if (!price || !area || area <= 0 || !median) return { score: 60, priceM2: price && area ? Math.round(price / area) : null, median };
  const priceM2 = price / area;
  const gap = (priceM2 - median) / median;
  let score: number;
  if (gap <= -0.15) score = 95;
  else if (gap <= -0.05) score = 80;
  else if (gap <= 0.05) score = 65;
  else if (gap <= 0.15) score = 50;
  else score = 35;
  return { score, priceM2: Math.round(priceM2), median };
}

function classificationFor(wsi: number): string {
  if (wsi >= 95) return "RARO";
  if (wsi >= 85) return "DIAMANTE";
  if (wsi >= 70) return "OURO";
  if (wsi >= 55) return "PRATA";
  return "EM CURADORIA";
}

async function resolveRoutingAgencyId(supabase: any, ownerUserId: string): Promise<string | null> {
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", ownerUserId);
  if ((roles ?? []).some((r: any) => r.role === "agency")) return ownerUserId;
  const { data } = await supabase
    .from("agency_brokers").select("agency_user_id")
    .eq("broker_user_id", ownerUserId).eq("status", "active").limit(1).maybeSingle();
  return (data?.agency_user_id as string | undefined) ?? null;
}

async function analyze(propertyId: string, listing: any, mode: "full" | "score_only" | "preview") {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

  const { data: prop, error: propErr } = await supabase
    .from("properties").select("*").eq("id", propertyId).single();
  if (propErr || !prop) throw new Error("property not found");

  const [{ count: photoCount }, { data: docs }] = await Promise.all([
    supabase.from("property_images").select("id", { count: "exact", head: true }).eq("property_id", propertyId),
    supabase.from("property_documents").select("status").eq("property_id", propertyId),
  ]);

  const uploadedDocs = (docs ?? []).filter((d: any) =>
    ["approved", "uploaded", "submitted"].includes(d.status)).length;

  // --- Sub-scores (0–100) ---
  const photos_score = Math.min(100, Math.round(((photoCount ?? 0) / 8) * 100));
  const documentation_score = Math.min(100, Math.round((uploadedDocs / 4) * 100));
  const location_score = locationScore(prop.neighborhood ?? "");

  const structureFields = [
    (prop.bedrooms ?? 0) > 0,
    (prop.bathrooms ?? 0) > 0,
    (prop.area_total ?? 0) > 0,
    (prop.description ?? "").length >= 100,
    !!prop.address,
    (prop.parking_spots ?? 0) > 0,
  ];
  const structure_score = Math.round((structureFields.filter(Boolean).length / structureFields.length) * 100);

  const amenities_score = Math.min(100, Math.round(((prop.amenities?.length ?? 0) / 8) * 100));

  const pp = priceScore(Number(prop.price) || 0, Number(prop.area_total) || 0, prop.neighborhood ?? "");
  const price_competitiveness_score = pp.score;

  // --- WSI ponderado (provisório) ---
  const wsi = Math.round(
    location_score * 0.20 +
    price_competitiveness_score * 0.20 +
    photos_score * 0.15 +
    documentation_score * 0.15 +
    structure_score * 0.15 +
    amenities_score * 0.15
  );
  const classification = classificationFor(wsi);

  // Laudo automático determinístico (pontos fortes/fracos).
  const parts = [
    { label: "localização", v: location_score },
    { label: "preço vs. mercado", v: price_competitiveness_score },
    { label: "fotos", v: photos_score },
    { label: "documentação", v: documentation_score },
    { label: "estrutura/dados", v: structure_score },
    { label: "diferenciais", v: amenities_score },
  ].sort((a, b) => b.v - a.v);
  const forte = parts[0], fraco = parts[parts.length - 1];
  const laudo = `WSI provisório ${wsi}/100 (${classification}). Maior força: ${forte.label} (${forte.v}). ` +
    `Maior oportunidade de melhoria: ${fraco.label} (${fraco.v}).` +
    (pp.priceM2 && pp.median ? ` Preço de R$ ${pp.priceM2}/m² vs. mediana de R$ ${pp.median}/m² no bairro.` : "") +
    ` (Score automático por heurística — substituído pelo laudo MAFUZ v7.1 quando disponível.)`;

  const details = {
    version: "quick",
    engine: "heuristic",
    classification,
    weights_profile: "PROVISÓRIO (heurística determinística)",
    breakdown: {
      location_score, price_competitiveness_score, photos_score,
      documentation_score, structure_score, amenities_score,
    },
    price_m2: pp.priceM2,
    median_m2: pp.median,
    laudo,
  };

  // Modo "preview": devolve os números SEM persistir nada. Usado por quem só precisa
  // do breakdown para montar um aviso na UI. Persistir aqui sobrescreveria o laudo e
  // os 16 indicadores da v7.1 em property_wsi_scores/properties.wsi_cached_* por um
  // score de heurística — a v7.1 é a fonte canônica quando existe.
  if (mode === "preview") {
    return { overall_score: wsi, classification, breakdown: details.breakdown, status: prop.status };
  }

  const now = new Date().toISOString();
  await supabase.from("property_wsi_scores").upsert({
    property_id: propertyId,
    overall_score: wsi,
    location_score, price_competitiveness_score, photos_score,
    documentation_score, structure_score, amenities_score,
    calculated_at: now,
    details,
  }, { onConflict: "property_id" });

  await supabase.from("properties").update({
    wsi_cached_score: wsi, wsi_cached_at: now, wsi_classification: classification,
  }).eq("id", propertyId);

  if (mode === "score_only") return { overall_score: wsi, classification, breakdown: details.breakdown, status: prop.status };

  // Decisão de publicação.
  if (AUTO_PUBLICAR && wsi >= PUBLISH_THRESHOLD) {
    await supabase.from("properties")
      .update({ status: "published", published_at: now }).eq("id", propertyId);
    return { overall_score: wsi, classification, breakdown: details.breakdown, status: "published" };
  }

  await supabase.from("properties").update({ status: "pending_approval" }).eq("id", propertyId);
  const routedAgencyId = await resolveRoutingAgencyId(supabase, prop.user_id);
  const L = listing ?? {};
  const { data: jaPendente } = await supabase.from("pending_listings").select("id").eq("approved_property_id", propertyId).limit(1);
      if (!jaPendente?.length) await supabase.from("pending_listings").insert({
    agency_user_id: routedAgencyId,
    owner_name: L.owner_name ?? null,
    owner_email: L.owner_email ?? null,
    owner_phone: L.owner_phone ?? null,
    purpose: L.purpose === "rent" ? "rent" : "sell",
    property_type: L.property_type ?? prop.property_type ?? "apartment",
    title: prop.title ?? `${prop.property_type ?? "Imóvel"} em ${prop.neighborhood ?? prop.city}`,
    address: prop.address, city: prop.city, neighborhood: prop.neighborhood,
    cep: L.cep ?? prop.cep ?? null,
    bedrooms: prop.bedrooms ?? 0,
    suites: L.suites ?? prop.suites ?? 0,
    bathrooms: prop.bathrooms ?? 0,
    parking_spots: L.parking_spots ?? prop.parking_spots ?? 0,
    area_total: prop.area_total ?? null,
    area_built: L.area_built ?? prop.area_built ?? null,
    price: prop.price ?? null,
    condominium_fee: L.condominium_fee ?? prop.condominium_fee ?? null,
    iptu: L.iptu ?? prop.iptu ?? null,
    description: prop.description ?? null,
    amenities: prop.amenities ?? [],
    photos: L.photos ?? [],
    source: "wsi_basic_below_threshold",
    approved_property_id: propertyId,
  });
  return { overall_score: wsi, classification, breakdown: details.breakdown, status: "pending_approval" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  let body: any = {};
  const acesso = await identificar(req);
  if (!acesso.ok) return negar(acesso.status, acesso.erro, corsHeaders);
  try {
    body = await req.json();
    const { property_id, listing, mode } = body;
    if (!property_id) throw new Error("property_id is required");
    if (!(await podeAdministrarImovel(acesso, property_id))) {
      body = {}; // não mexe no status de imóvel alheio no catch
      return negar(403, "sem_permissao", corsHeaders);
    }
    const resolvedMode = mode === "score_only" || mode === "preview" ? mode : "full";
    // Determinística e rápida → roda inline e devolve o resultado final.
    const result = await analyze(property_id, listing, resolvedMode);
    return new Response(JSON.stringify({ success: true, ...result }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    // Não trava o imóvel em 'analyzing': se possível, manda para curadoria.
    // Só no fluxo de anúncio ("full") — score_only/preview nunca mexem em status.
    if (body?.property_id && (body?.mode === undefined || body?.mode === "full")) {
      try {
        const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
        await supabase.from("properties").update({ status: "pending_approval" }).eq("id", body.property_id);
      } catch { /* noop */ }
    }
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "unknown" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
