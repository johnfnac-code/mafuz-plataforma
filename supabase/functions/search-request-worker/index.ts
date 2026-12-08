// search-request-worker — consome a fila de buscas ativas de imóvel.
//
// Disparado por pg_cron (ver migration 20260813150000_property_search_cron.sql)
// ou manualmente por POST. Para cada requisição em `queued`, roda uma CASCATA de
// fontes, da mais confiável para a mais especulativa, e para assim que junta
// candidatos suficientes:
//
//   a) internal        properties published        — dado próprio, verificado
//   b) knowledge_base  agency_knowledge_base       — planilhas internas
//   c) imoview         API do parceiro             — estoque real, chave configurada
//   d) web             agente OpenAI + web_search  — candidatos externos com URL
//
// A cascata importa por custo e por confiança: se (a) já resolve, não se gasta
// chamada de LLM, e cada resultado carrega de qual camada veio — a curadoria lê
// isso para calibrar o quanto confiar.
//
// NADA é enviado ao cliente aqui. O worker só popula property_search_results com
// review_status='pending'. O envio é decisão humana no dashboard (o canal —
// WhatsApp — ainda será definido).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { limitarTaxa } from "../_shared/limite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const IMOVIEW_API_KEY = Deno.env.get("IMOVIEW_API_KEY") ?? "";
const IMOVIEW_BASE = "https://api.imoview.com.br";
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
// Mesmo modelo do calculate-wsi: precisa suportar a tool `web_search` na
// Responses API. Configurável por secret para trocar sem redeploy.
const WEB_MODEL = Deno.env.get("SEARCH_WORKER_MODEL") ?? "gpt-4.1";

// Alvo de candidatos. Atingido o número, a cascata para — não faz sentido pagar
// LLM para completar uma lista que o estoque próprio já preencheu.
const TARGET_RESULTS = 8;
const MAX_PER_RUN = 5;

type Briefing = {
  propertyType?: string;
  transaction?: "buy" | "rent";
  neighborhood?: string;
  city?: string;
  priceMin?: number | null;
  priceMax?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  areaMin?: number | null;
  amenities?: string[];
  notes?: string;
};

interface Candidate {
  source: "internal" | "knowledge_base" | "imoview" | "web";
  property_id?: string | null;
  external_url?: string | null;
  external_code?: string | null;
  title: string;
  price?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  area?: number | null;
  parking?: number | null;
  neighborhood?: string | null;
  city?: string | null;
  image_url?: string | null;
  match_score?: number | null;
  rationale?: string | null;
  raw?: unknown;
}

const normalize = (v: string) =>
  v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------------------
// Score do candidato contra o briefing (0–100)
//
// Determinístico de propósito: o mesmo candidato tem sempre o mesmo score, e o
// número é auditável na curadoria. Localização pesa mais porque é o critério que
// o cliente menos negocia.
// ---------------------------------------------------------------------------
const scoreCandidate = (c: Candidate, b: Briefing): number => {
  let earned = 0;
  let possible = 0;

  const award = (weight: number, ok: boolean) => {
    possible += weight;
    if (ok) earned += weight;
  };

  if (b.neighborhood) {
    const hay = normalize(`${c.neighborhood ?? ""} ${c.title} ${c.city ?? ""}`);
    award(30, hay.includes(normalize(b.neighborhood)));
  } else if (b.city) {
    award(20, normalize(`${c.city ?? ""} ${c.title}`).includes(normalize(b.city)));
  }

  if (b.priceMax && c.price) award(20, c.price <= b.priceMax * 1.1);
  if (b.priceMin && c.price) award(10, c.price >= b.priceMin * 0.9);
  if (b.bedrooms && c.bedrooms) award(15, c.bedrooms >= b.bedrooms);
  if (b.bathrooms && c.bathrooms) award(8, c.bathrooms >= b.bathrooms);
  if (b.areaMin && c.area) award(12, c.area >= b.areaMin * 0.9);

  if (b.amenities?.length) {
    const hay = normalize(JSON.stringify(c.raw ?? {}) + c.title);
    const hits = b.amenities.filter((a) => hay.includes(normalize(a))).length;
    award(15, hits > 0);
    // Bônus proporcional: bater todos os diferenciais vale mais que bater um.
    if (hits > 0) earned += Math.round((hits / b.amenities.length) * 5);
    possible += 5;
  }

  // Sem critério nenhum no briefing, qualquer candidato é igualmente plausível.
  if (possible === 0) return 50;
  const pct = Math.round((earned / possible) * 100);
  return Math.max(1, Math.min(99, pct));
};

// ---------------------------------------------------------------------------
// (a) Estoque próprio publicado
// ---------------------------------------------------------------------------
async function fromInternal(admin: any, b: Briefing): Promise<Candidate[]> {
  // As fotos vivem em property_images (não há coluna `images` em properties) —
  // embed do PostgREST traz a capa junto, sem segunda query.
  let q = admin
    .from("properties")
    .select(
      "id, title, price, bedrooms, bathrooms, area_built, area_total, parking_spots, " +
      "neighborhood, city, property_type, listing_type, amenities, " +
      "property_images(file_url, is_cover, sort_order)",
    )
    .eq("status", "published")
    .limit(40);

  if (b.transaction) q = q.eq("listing_type", b.transaction === "rent" ? "rent" : "sale");
  if (b.propertyType) q = q.eq("property_type", b.propertyType);
  if (b.bedrooms) q = q.gte("bedrooms", b.bedrooms);
  if (b.priceMax) q = q.lte("price", b.priceMax * 1.1);
  if (b.priceMin) q = q.gte("price", b.priceMin * 0.9);
  if (b.neighborhood) q = q.ilike("neighborhood", `%${b.neighborhood}%`);
  else if (b.city) q = q.ilike("city", `%${b.city}%`);

  const { data, error } = await q;
  if (error || !data) return [];

  return data.map((p: any) => {
    const photos: any[] = Array.isArray(p.property_images) ? p.property_images : [];
    const cover = photos.find((i) => i.is_cover)
      ?? [...photos].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0];
    return {
      source: "internal" as const,
      property_id: p.id,
      title: p.title,
      price: num(p.price),
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      area: num(p.area_built) || num(p.area_total),
      parking: p.parking_spots,
      neighborhood: p.neighborhood,
      city: p.city,
      image_url: cover?.file_url ?? null,
      rationale: "Estoque próprio publicado — ficha e fotos já no site.",
      raw: { ...p, property_images: undefined },
    };
  });
}

// ---------------------------------------------------------------------------
// (b) Base de conhecimento (planilhas)
// ---------------------------------------------------------------------------
async function fromKnowledgeBase(admin: any, b: Briefing): Promise<Candidate[]> {
  const { data } = await admin
    .from("agency_knowledge_base")
    .select("title, content, metadata")
    .eq("active", true)
    .eq("source_type", "property_inventory")
    .limit(300);
  if (!data?.length) return [];

  const wantedHood = b.neighborhood ? normalize(b.neighborhood) : null;

  return data
    .filter((item: any) => {
      const m = item.metadata || {};
      if (b.transaction === "rent" && m.listing_type === "sale") return false;
      if (b.transaction === "buy" && m.listing_type === "rent") return false;
      if (wantedHood) {
        const hay = normalize(`${item.title} ${m.neighborhood ?? ""} ${m.condominium ?? ""} ${item.content ?? ""}`);
        if (!hay.includes(wantedHood)) return false;
      }
      if (b.priceMax && m.price && Number(m.price) > b.priceMax * 1.1) return false;
      if (b.bedrooms && m.bedrooms && Number(m.bedrooms) < b.bedrooms) return false;
      return true;
    })
    .slice(0, 20)
    .map((item: any) => {
      const m = item.metadata || {};
      return {
        source: "knowledge_base" as const,
        external_code: m.external_code ? String(m.external_code) : null,
        title: item.title,
        price: num(m.price),
        bedrooms: num(m.bedrooms),
        area: num(m.area_internal),
        parking: num(m.parking),
        neighborhood: m.neighborhood ?? null,
        city: m.city ?? null,
        rationale: "Base privada — sem ficha pública, exige confirmar disponibilidade.",
        raw: { ...m, content: String(item.content ?? "").slice(0, 600) },
      };
    });
}

// ---------------------------------------------------------------------------
// (c) Imoview — estoque do parceiro
// ---------------------------------------------------------------------------
const IMOVIEW_TYPE: Record<string, string> = {
  apartment: "Apartamento", house: "Casa", penthouse: "Cobertura",
  land: "Terreno", commercial: "Sala",
};

async function fromImoview(b: Briefing): Promise<Candidate[]> {
  if (!IMOVIEW_API_KEY) return [];
  const params: Record<string, unknown> = {
    numeroPagina: 1,
    numeroRegistros: 30,
    // 1 = locação, 2 = venda (mesma convenção do mfz-ia-internal).
    finalidade: b.transaction === "rent" ? 1 : 2,
  };
  if (b.bedrooms) params.numeroQuartos = b.bedrooms;
  if (b.priceMax) params.valorMaximo = b.priceMax;
  if (b.priceMin) params.valorMinimo = b.priceMin;
  if (b.neighborhood) params.bairros = [b.neighborhood];
  if (b.propertyType && IMOVIEW_TYPE[b.propertyType]) {
    params.tipos = [IMOVIEW_TYPE[b.propertyType]];
  }

  try {
    const qs = new URLSearchParams({ parametros: JSON.stringify(params) });
    const r = await fetch(`${IMOVIEW_BASE}/Imovel/RetornarImoveisDisponiveis?${qs}`, {
      headers: { chave: IMOVIEW_API_KEY, accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) return [];
    const json = await r.json();
    const list: any[] = json?.lista ?? [];

    return list.slice(0, 20).map((i: any) => ({
      source: "imoview" as const,
      external_code: i.codigo ? String(i.codigo) : null,
      external_url: i.urlFichaImovel ?? i.url ?? null,
      title: i.titulo || `${i.tipo ?? "Imóvel"} em ${i.bairro ?? "—"}`,
      price: num(i.valor ?? i.valorVenda ?? i.valorLocacao),
      bedrooms: num(i.numeroQuartos),
      bathrooms: num(i.numeroBanhos),
      area: num(i.areaPrincipal ?? i.areaTotal),
      parking: num(i.numeroVagas),
      neighborhood: i.bairro ?? null,
      city: i.cidade ?? null,
      image_url: i.fotos?.[0]?.url ?? i.fotos?.[0]?.urlm ?? null,
      rationale: "Estoque Imoview — disponibilidade em tempo real na API do parceiro.",
      raw: i,
    }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// (d) Agente com web_search — candidatos externos
//
// Último recurso, e o único que produz dado NÃO verificado. Por isso exige URL
// de origem em todo item: sem link, a curadoria não tem como conferir, e o
// candidato é descartado.
// ---------------------------------------------------------------------------
async function fromWeb(b: Briefing): Promise<Candidate[]> {
  if (!OPENAI_API_KEY) return [];

  const criterios = [
    b.propertyType ? `tipo: ${b.propertyType}` : null,
    b.transaction === "rent" ? "para alugar" : "para comprar",
    b.neighborhood ? `bairro: ${b.neighborhood}` : null,
    b.city ? `cidade: ${b.city}` : null,
    b.bedrooms ? `mínimo ${b.bedrooms} quartos` : null,
    b.bathrooms ? `mínimo ${b.bathrooms} banheiros` : null,
    b.areaMin ? `mínimo ${b.areaMin} m²` : null,
    b.priceMin ? `valor mínimo R$ ${b.priceMin}` : null,
    b.priceMax ? `valor máximo R$ ${b.priceMax}` : null,
    b.amenities?.length ? `diferenciais desejados: ${b.amenities.join(", ")}` : null,
    b.notes ? `observações do cliente: ${b.notes}` : null,
  ].filter(Boolean).join("\n");

  const prompt = `Você é pesquisador de imóveis de alto padrão no Brasil. Use a ferramenta de busca web para encontrar anúncios REAIS e ATIVOS que atendam ao briefing abaixo.

BRIEFING
${criterios}

REGRAS
- Todo imóvel DEVE ter a URL do anúncio original. Sem URL, não inclua.
- Copie os dados do anúncio. NUNCA estime, arredonde ou invente preço, área ou quartos. Campo desconhecido vai null.
- Descarte anúncio marcado como vendido, alugado ou indisponível.
- Máximo 6 imóveis, os mais aderentes ao briefing.
- Se não encontrar nada que atenda de verdade, devolve lista vazia. Lista vazia é resposta melhor que resultado ruim.

Responda SOMENTE com JSON válido nesta forma:
{"imoveis":[{"titulo":"...","url":"https://...","preco":1234567,"quartos":4,"banheiros":3,"area":250,"vagas":2,"bairro":"...","cidade":"...","motivo":"uma frase sobre a aderência ao briefing"}]}`;

  try {
    const r = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: WEB_MODEL,
        input: prompt,
        tools: [{ type: "web_search" }],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!r.ok) {
      console.error("web_search falhou:", r.status, await r.text());
      return [];
    }
    const data = await r.json();

    // A Responses API devolve blocos; concatena os textos e extrai o JSON.
    const text: string = data.output_text
      ?? (data.output ?? [])
        .flatMap((o: any) => o.content ?? [])
        .map((c: any) => c.text ?? "")
        .join("");
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return [];

    const parsed = JSON.parse(match[0]);
    const list: any[] = Array.isArray(parsed?.imoveis) ? parsed.imoveis : [];

    return list
      .filter((i) => typeof i?.url === "string" && /^https?:\/\//.test(i.url))
      .slice(0, 6)
      .map((i) => ({
        source: "web" as const,
        external_url: i.url,
        title: String(i.titulo ?? "Imóvel encontrado na web").slice(0, 200),
        price: num(i.preco),
        bedrooms: num(i.quartos),
        bathrooms: num(i.banheiros),
        area: num(i.area),
        parking: num(i.vagas),
        neighborhood: i.bairro ?? null,
        city: i.cidade ?? null,
        rationale: i.motivo ? `Busca web — ${i.motivo}` : "Busca web — confirmar disponibilidade e preço na origem.",
        raw: i,
      }));
  } catch (e) {
    console.error("web_search erro:", e);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Processamento de uma requisição
// ---------------------------------------------------------------------------
async function processRequest(admin: any, request: any) {
  const briefing: Briefing = request.briefing ?? {};
  const collected: Candidate[] = [];

  const cascade: { name: string; run: () => Promise<Candidate[]> }[] = [
    { name: "internal", run: () => fromInternal(admin, briefing) },
    { name: "knowledge_base", run: () => fromKnowledgeBase(admin, briefing) },
    { name: "imoview", run: () => fromImoview(briefing) },
    { name: "web", run: () => fromWeb(briefing) },
  ];

  const layersRun: string[] = [];
  for (const layer of cascade) {
    if (collected.length >= TARGET_RESULTS) break;
    layersRun.push(layer.name);
    try {
      collected.push(...(await layer.run()));
    } catch (e) {
      console.error(`camada ${layer.name} falhou para ${request.id}:`, e);
    }
  }

  // Dedup no app, não no banco: os índices únicos de property_search_results são
  // PARCIAIS (só valem quando property_id / external_url não é nulo), e ON CONFLICT
  // não infere índice parcial sem o predicado — que o PostgREST não envia. Então o
  // upsert falharia. Aqui a chave é o id da fonte, com fallback no título.
  const seen = new Set<string>();
  const unique = collected.filter((c) => {
    const key = c.property_id ?? c.external_url ?? `${c.source}:${normalize(c.title)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Score + ordenação. Corta o que claramente não atende para não empurrar
  // ruído para a curadoria.
  const scored = unique
    .map((c) => ({ ...c, match_score: scoreCandidate(c, briefing) }))
    .filter((c) => (c.match_score ?? 0) >= 40)
    .sort((a, b) => (b.match_score ?? 0) - (a.match_score ?? 0))
    .slice(0, 12);

  // Reprocessamento é idempotente: limpa o que a tentativa anterior deixou, mas
  // preserva o que um humano já revisou — não se descarta trabalho de curadoria.
  await admin
    .from("property_search_results")
    .delete()
    .eq("request_id", request.id)
    .eq("review_status", "pending");

  if (scored.length) {
    const { error } = await admin.from("property_search_results").insert(
      scored.map((c) => ({ request_id: request.id, ...c, raw: c.raw ?? null })),
    );
    if (error) console.error("insert resultados falhou:", error.message);
  }

  await admin
    .from("property_search_requests")
    .update({
      status: "pending_review",
      processed_at: new Date().toISOString(),
      last_error: scored.length ? null : `Nenhum candidato (camadas: ${layersRun.join(", ")})`,
    })
    .eq("id", request.id);

  return { id: request.id, found: scored.length, layers: layersRun };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const bloqueio = await limitarTaxa(req, "search-request-worker", 30, corsHeaders);
  if (bloqueio) return bloqueio;

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  try {
    const body = await req.json().catch(() => ({}));
    const limit = Math.min(Number(body.limit) || MAX_PER_RUN, 10);

    const { data: claimed, error } = await admin.rpc("claim_property_searches", { p_limit: limit });
    if (error) throw error;
    if (!claimed?.length) {
      return new Response(JSON.stringify({ processed: 0, message: "fila vazia" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const results = [];
    for (const request of claimed) {
      try {
        results.push(await processRequest(admin, request));
      } catch (e) {
        console.error(`requisição ${request.id} falhou:`, e);
        // Volta para a fila. `attempts` já foi incrementado no claim; ao chegar
        // em 3 a linha deixa de ser elegível e fica visível como falha.
        await admin
          .from("property_search_requests")
          .update({
            status: request.attempts >= 3 ? "failed" : "queued",
            last_error: e instanceof Error ? e.message : String(e),
          })
          .eq("id", request.id);
      }
    }

    return new Response(JSON.stringify({ processed: results.length, results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("search-request-worker erro:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "erro" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
