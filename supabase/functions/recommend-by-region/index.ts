import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ============================================================
// Recomendação v1 — DETERMINÍSTICA, por região de maior interesse.
//
// Sem IA (separada da recommend-properties/Gemini): recomenda imóveis ativos na
// região que o usuário mais acessou numa JANELA DESLIZANTE de 15 dias, agregada
// on-the-fly dos eventos brutos (property_access_events, que carregam o snapshot
// geográfico gravado na escrita). Interesse antigo expira — não acumula.
//
// ANÔNIMO também é atendido (seção "Recomendados para Você" da Home): sem user,
// o body.sessionId (localStorage, ver src/lib/session.ts) identifica a sessão.
//
// Cascata de fallback (spec: "comportamento de fallback p/ pouco histórico"):
//   1. região de maior interesse (user_geo_affinity level='region')
//   2. se estoque insuficiente → amplia p/ a cidade de maior interesse
//   3. sem histórico → preferred_neighborhoods do buyer_profile
//   4. → região global mais acessada (geo_access_daily, últimos 30d)
//   5. → imóveis em destaque / mais recentes
//
// Já-vistos: por padrão PENALIZA (não exclui) imóveis muito acessados pelo
// próprio usuário; com body { excludeViewed: true } eles são removidos.
//
// Resposta compatível com recommend-properties (drop-in no BuyerDashboard):
//   { recommendations: [{ property_id, match_score, justification, property }], summary }
// ============================================================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const PROPERTY_COLS =
  "id, title, neighborhood, city, price, bedrooms, suites, bathrooms, parking_spots, area_total, area_built, property_type, featured, boost_plan, status";

// Parâmetros do produto (ajustáveis).
const WINDOW_DAYS = 15;          // janela deslizante: só interesse RECENTE conta
const EVENTS_CAP = 500;          // teto de eventos lidos por identidade na janela
const DEFAULT_LIMIT = 6;
const MIN_CANDIDATES = 3;        // abaixo disso, amplia o nível geográfico
const HEAVY_VIEW = 5;            // nº de views que caracteriza "já batido"
const VIEW_PENALTY = 8;          // pontos subtraídos por view já registrada (com teto)
const MAX_VIEW_PENALTY = 40;
const CITY_FETCH_LIMIT = 1000;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

const enrich = (p: Record<string, unknown>) => ({
  id: p.id, title: p.title, neighborhood: p.neighborhood, city: p.city,
  price: Number(p.price) || 0, bedrooms: p.bedrooms ?? 0, suites: p.suites ?? 0,
  bathrooms: p.bathrooms ?? 0, parking_spots: p.parking_spots ?? 0,
  area_total: Number(p.area_total) || 0, area_built: Number(p.area_built) || 0,
  property_type: p.property_type ?? "imóvel",
});

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Missing authorization");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    // A Home é pública: o visitante anônimo chega com o anon key no Authorization.
    // getUser() falha nesse caso → user = null e personalizamos via sessionId
    // (agregando os eventos brutos da sessão), em vez de recusar a request.
    const { data: { user } } = await userClient.auth.getUser();

    let body: { limit?: number; excludeViewed?: boolean; sessionId?: string } = {};
    try { body = await req.json(); } catch { /* corpo opcional */ }
    const limit = Math.min(Math.max(body.limit ?? DEFAULT_LIMIT, 1), 24);
    const excludeViewed = body.excludeViewed === true;
    const sessionId = typeof body.sessionId === "string" && body.sessionId.trim()
      ? body.sessionId.trim() : null;

    const admin = createClient(supabaseUrl, serviceKey);

    // Mapa bairro→região + labels (geo_hierarchy é pequeno).
    const { data: geoRows } = await admin.from("geo_hierarchy")
      .select("neighborhood_key, region_slug, region_label, city");
    const regionOf = new Map<string, string>();
    const cityForRegion = new Map<string, string>();
    const labelOfRegion = new Map<string, string>();
    (geoRows ?? []).forEach((g: { neighborhood_key: string; region_slug: string; region_label: string; city: string }) => {
      regionOf.set(g.neighborhood_key, g.region_slug);
      if (!cityForRegion.has(g.region_slug)) cityForRegion.set(g.region_slug, g.city);
      if (!labelOfRegion.has(g.region_slug)) labelOfRegion.set(g.region_slug, g.region_label);
    });

    // ── Sinais do usuário ────────────────────────────────────
    // JANELA DESLIZANTE de WINDOW_DAYS: logado e anônimo agregam on-the-fly os
    // eventos brutos RECENTES da própria identidade — interesse antigo expira em
    // vez de acumular para sempre (decisão de produto: "os últimos 15 dias
    // vencem"). Por isso NÃO usamos os marts do ETL aqui: são aditivos all-time
    // (não dá para subtrair acessos que envelheceram no incremental) — eles
    // seguem servindo a tela de auditoria. O snapshot geográfico já está gravado
    // em cada evento, e o debounce de 30 min da captura evita contagem inflada.
    type Affinity = { geo_key: string; geo_label: string | null; access_count: number } | null;
    let topRegion: Affinity = null; // { geo_key=region_slug, geo_label }
    let topCity: Affinity = null;   // { geo_key=city }
    let topHood: Affinity = null;   // { geo_key=neighborhood }
    const viewMap = new Map<string, number>();

    if (user || sessionId) {
      const since = new Date(Date.now() - WINDOW_DAYS * 24 * 3600 * 1000).toISOString();
      let evQuery = admin.from("property_access_events")
        .select("property_id, neighborhood, region_slug, city")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(EVENTS_CAP);
      evQuery = user
        ? evQuery.eq("user_id", user.id)
        : evQuery.eq("session_id", sessionId).is("user_id", null);
      const { data: events } = await evQuery;
      const regionCount = new Map<string, number>();
      const cityCount = new Map<string, number>();
      const hoodCount = new Map<string, number>();
      (events ?? []).forEach((e: { property_id: string; neighborhood: string | null; region_slug: string | null; city: string | null }) => {
        viewMap.set(e.property_id, (viewMap.get(e.property_id) ?? 0) + 1);
        if (e.region_slug) regionCount.set(e.region_slug, (regionCount.get(e.region_slug) ?? 0) + 1);
        if (e.city) cityCount.set(e.city, (cityCount.get(e.city) ?? 0) + 1);
        if (e.neighborhood) {
          const k = norm(e.neighborhood);
          hoodCount.set(k, (hoodCount.get(k) ?? 0) + 1);
        }
      });
      const topOf = (m: Map<string, number>): [string, number] | null =>
        m.size ? [...m.entries()].sort((a, b) => b[1] - a[1])[0] : null;
      const tr = topOf(regionCount);
      const tc = topOf(cityCount);
      const th = topOf(hoodCount);
      if (tr) topRegion = { geo_key: tr[0], geo_label: labelOfRegion.get(tr[0]) ?? tr[0], access_count: tr[1] };
      if (tc) topCity = { geo_key: tc[0], geo_label: tc[0], access_count: tc[1] };
      if (th) topHood = { geo_key: th[0], geo_label: th[0], access_count: th[1] };
    }

    // Ranqueia um conjunto de imóveis dado o alvo geográfico.
    const rankByGeo = (
      props: Record<string, unknown>[],
      anchor: "region" | "city" | "global",
    ) => {
      const scored = props
        .filter((p) => p.status === "published")
        .map((p) => {
          const key = norm(p.neighborhood as string);
          const inHood = topHood && key === norm(topHood.geo_key);
          const inRegion = topRegion && regionOf.get(key) === topRegion.geo_key;
          const views = viewMap.get(p.id as string) ?? 0;

          let score = anchor === "region" ? 100 : anchor === "city" ? 70 : 55;
          if (inHood) score += 20;             // bairro de maior interesse dentro da região
          else if (inRegion) score += 8;
          if (p.featured) score += 6;
          if (p.boost_plan && p.boost_plan !== "none") score += 4;
          score -= Math.min(views * VIEW_PENALTY, MAX_VIEW_PENALTY);

          return { p, score, views, inHood };
        })
        .filter((x) => !(excludeViewed && x.views >= HEAVY_VIEW))
        .sort((a, b) => b.score - a.score);
      return scored;
    };

    const buildResponse = (
      ranked: { p: Record<string, unknown>; score: number; inHood: boolean }[],
      summary: string,
    ) => {
      const top = ranked.slice(0, limit);
      const recommendations = top.map((x) => ({
        property_id: x.p.id,
        match_score: Math.max(30, Math.min(99, Math.round(x.score))),
        justification: x.inHood
          ? `No seu bairro de maior interesse, ${x.p.neighborhood}.`
          : topRegion
            ? `Disponível na região ${topRegion.geo_label ?? topRegion.geo_key}, que você mais explorou.`
            : `Selecionado pela sua atividade recente.`,
        property: enrich(x.p),
      }));
      return new Response(JSON.stringify({ recommendations, summary }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    };

    // ── (1)+(2) Anchored no histórico: região → cidade ───────
    if (topRegion) {
      const cityOfRegion = cityForRegion.get(topRegion.geo_key) ?? topCity?.geo_key;
      // Busca imóveis publicados na cidade da região (cobre a região inteira) e
      // classifica por bairro→região no código (tolera caixa/acento).
      let q = admin.from("properties").select(PROPERTY_COLS).eq("status", "published");
      if (cityOfRegion) q = q.ilike("city", cityOfRegion);
      const { data: cityProps } = await q.limit(CITY_FETCH_LIMIT);
      const pool = (cityProps ?? []) as Record<string, unknown>[];

      const inRegion = pool.filter((p) => regionOf.get(norm(p.neighborhood as string)) === topRegion.geo_key);
      let ranked = rankByGeo(inRegion, "region");

      if (ranked.length < MIN_CANDIDATES) {
        // Amplia para a cidade inteira.
        ranked = rankByGeo(pool, "city");
      }
      if (ranked.length >= 1) {
        const label = topRegion.geo_label ?? topRegion.geo_key;
        return buildResponse(ranked,
          `Com base nos imóveis que você explorou, reunimos oportunidades na região ${label}.`);
      }
    }

    // ── (3) Fallback: preferred_neighborhoods do perfil (só logado) ──
    let prefs: string[] = [];
    if (user) {
      const { data: buyer } = await admin.from("buyer_profiles")
        .select("preferred_neighborhoods").eq("user_id", user.id).maybeSingle();
      prefs = (buyer?.preferred_neighborhoods ?? []) as string[];
    }
    if (prefs.length) {
      const prefKeys = new Set(prefs.map(norm));
      const { data: pool } = await admin.from("properties").select(PROPERTY_COLS)
        .eq("status", "published").limit(CITY_FETCH_LIMIT);
      const matched = ((pool ?? []) as Record<string, unknown>[])
        .filter((p) => prefKeys.has(norm(p.neighborhood as string)));
      const ranked = rankByGeo(matched, "region");
      if (ranked.length >= 1) {
        return buildResponse(ranked,
          "Selecionamos imóveis nos bairros que você marcou como preferidos.");
      }
    }

    // ── (4) Fallback global: região mais acessada (30d) ──────
    // 'outras' (catch-all de bairros não mapeados no geo_hierarchy) fica de fora:
    // "a região mais procurada é Outras regiões" não comunica nada ao usuário.
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const { data: globalRegion } = await admin.from("geo_access_daily")
      .select("geo_key, geo_label, access_count")
      .eq("geo_level", "region").gte("day", since)
      .neq("geo_key", "outras")
      .order("access_count", { ascending: false }).limit(1);
    const gRegion = globalRegion?.[0];
    if (gRegion) {
      const cityOfRegion = cityForRegion.get(gRegion.geo_key);
      let q = admin.from("properties").select(PROPERTY_COLS).eq("status", "published");
      if (cityOfRegion) q = q.ilike("city", cityOfRegion);
      const { data: pool } = await q.limit(CITY_FETCH_LIMIT);
      const inRegion = ((pool ?? []) as Record<string, unknown>[])
        .filter((p) => regionOf.get(norm(p.neighborhood as string)) === gRegion.geo_key);
      const ranked = rankByGeo(inRegion, "global");
      if (ranked.length >= 1) {
        return buildResponse(ranked,
          `Ainda estamos conhecendo seu gosto. Estes são destaques na região ${gRegion.geo_label ?? gRegion.geo_key}, a mais procurada agora.`);
      }
    }

    // ── (5) Fallback final: destaques / mais recentes ────────
    const { data: featured } = await admin.from("properties").select(PROPERTY_COLS)
      .eq("status", "published")
      .order("featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);
    const ranked = rankByGeo((featured ?? []) as Record<string, unknown>[], "global");
    return buildResponse(ranked,
      ranked.length
        ? "Comece a explorar imóveis para receber recomendações personalizadas por região."
        : "Não há imóveis publicados no momento.");
  } catch (e) {
    console.error("recommend-by-region error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
