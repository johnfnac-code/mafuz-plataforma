// Imoview proxy — read-only, whitelisted, cached, with auto-pagination.
// Frontend calls: GET /functions/v1/imoview/<endpoint>?<query>
// Special: append &__all=1 to auto-paginate any "Retornar*" list endpoint
//          (the proxy loops in chunks of 20 until it has everything).
// The IMOVIEW_API_KEY never reaches the browser.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { identificar } from "../_shared/acesso.ts";

const IMOVIEW_API_KEY = Deno.env.get("IMOVIEW_API_KEY")!;
const IMOVIEW_BASE = "https://api.imoview.com.br";
const CACHE_TTL_MS = 60_000;
const AGGREGATE_TTL_MS = 5 * 60_000; // listas paginadas — TTL maior (5 min)
const STATIC_TTL_MS = 60 * 60_000;   // taxonomias/listas auxiliares — mudam raramente (1h)
const PAGE_SIZE = 20; // limite duro do Imoview
const MAX_PAGES = 250; // teto de segurança (5.000 registros)
const UPSTREAM_TIMEOUT_MS = 15_000; // timeout por chamada upstream
const AGGREGATE_BUDGET_MS = 110_000; // orçamento total para agregação (< 150s do edge)

// Endpoints com payload essencialmente estático (taxonomias, listas auxiliares,
// localização). TTL longo evita MISS em toda visita — mantém o painel snappy.
const STATIC_ENDPOINTS = new Set<string>([
  "Imovel/RetornarListaUnidades",
  "Imovel/RetornarListaTiposImoveis",
  "Imovel/RetornarTiposImoveisDisponiveis",
  "Imovel/RetornarTiposImoveisDisponiveisPorDestinacao",
  "Imovel/RetornarListaDestinacoes",
  "Imovel/RetornarListaFinalidades",
  "Imovel/RetornarListaTiposChaves",
  "Imovel/RetornarListaLocalChaves",
  "Imovel/RetornarListaQuadros",
  "Imovel/RetornarCamposExtrasDisponiveis",
  "Imovel/RetornarHorariosVisitasDisponiveis",
  "Imovel/RetornarEstadosDisponiveis",
  "Imovel/RetornarCidadesDisponiveis",
  "Imovel/RetornarRegioesDisponiveis",
  "Imovel/RetornarSubRegioesDisponiveis",
  "Imovel/RetornarBairrosDisponiveis",
  "Imovel/PesquisarCidadeEBairrosDisponiveis",
  "Atendimento/App_RetornarListasAuxiliares",
  "Agenda/RetornarTiposAtividades",
  "Movimento/RetornarTiposGarantias",
  "Vistoria/App_RetornarAmbientes",
]);

const WHITELIST = new Set<string>([
  // Imóveis
  "Imovel/RetornarImoveisDisponiveis",
  "Imovel/RetornarDetalhesImovelDisponivel",
  "Imovel/RetornarImoveisAlterados",
  "Imovel/RetornarImoveisVistoria",
  // Imóveis - listas auxiliares
  "Imovel/RetornarListaUnidades",
  "Imovel/RetornarListaTiposImoveis",
  "Imovel/RetornarTiposImoveisDisponiveis",
  "Imovel/RetornarTiposImoveisDisponiveisPorDestinacao",
  "Imovel/RetornarListaDestinacoes",
  "Imovel/RetornarListaFinalidades",
  "Imovel/RetornarListaTiposChaves",
  "Imovel/RetornarListaLocalChaves",
  "Imovel/RetornarListaQuadros",
  "Imovel/RetornarCamposExtrasDisponiveis",
  "Imovel/RetornarHorariosVisitasDisponiveis",
  // Localização
  "Imovel/RetornarEstadosDisponiveis",
  "Imovel/RetornarCidadesDisponiveis",
  "Imovel/RetornarRegioesDisponiveis",
  "Imovel/RetornarSubRegioesDisponiveis",
  "Imovel/RetornarBairrosDisponiveis",
  "Imovel/PesquisarCidadeEBairrosDisponiveis",
  // Condomínios
  "Imovel/RetornarCondominiosDisponiveis",
  "Imovel/RetornarDetalhesCondominioDisponivel",
  // Atendimentos / CRM
  "Atendimento/RetornarAtendimentos",
  "Atendimento/App_RetornarAtendimentos",
  "Atendimento/App_RetornarAtendimentosDescartados",
  "Atendimento/App_DetalhesAtendimentos",
  "Atendimento/App_RetornarListasAuxiliares",
  // Agenda
  "Agenda/RetornarAtividades",
  "Agenda/RetornarTiposAtividades",
  "Agenda/RetornarDetalhesAtividade",
  // Cliente
  "Cliente/RetornarDadosCliente",
  "Cliente/App_PesquisarCliente",
  "Cliente/App_RetornarPessoas",
  "Cliente/App_RetornarEmpresas",
  "Cliente/App_RetornarDetalhesCliente",
  // Usuário
  "Usuario/App_RetornarUsuarios",
  "Usuario/App_RetornarCorretores",
  "Usuario/App_RetornarDadosUsuario",
  "Usuario/App_RetornarMQLs",
  // Movimentos
  "Movimento/RetornarMovimentos",
  "Movimento/RetornarDetalhesMovimento",
  "Movimento/RetornarTiposGarantias",
  // Vistorias
  "Vistoria/App_RetornarLista",
  "Vistoria/App_RetornarListaPorImovel",
  "Vistoria/App_RetornarDetalhes",
  "Vistoria/App_RetornarAmbientes",
  // Lead (entradas externas — leitura)
  "Lead/App_RetornarAtendimentos",
]);

type CacheEntry = { expires: number; body: string; status: number; ct: string };
const cache = new Map<string, CacheEntry>();

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...corsHeaders },
  });

/** Faz uma única chamada upstream ao Imoview. */
async function fetchUpstream(endpoint: string, qs: string): Promise<{ status: number; body: string; ct: string }> {
  const target = `${IMOVIEW_BASE}/${endpoint}${qs ? "?" + qs : ""}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const r = await fetch(target, {
      method: "GET",
      headers: { chave: IMOVIEW_API_KEY, accept: "application/json" },
      signal: ctrl.signal,
    });
    return {
      status: r.status,
      body: await r.text(),
      ct: r.headers.get("content-type") ?? "application/json",
    };
  } catch (e) {
    const aborted = (e as Error)?.name === "AbortError";
    return {
      status: aborted ? 504 : 502,
      body: JSON.stringify({ error: aborted ? "upstream timeout" : "upstream error", detail: String(e) }),
      ct: "application/json",
    };
  } finally {
    clearTimeout(t);
  }
}

/** Atualiza/insere o param "parametros" (JSON serializado) com novos campos. */
function patchParametros(qs: URLSearchParams, patch: Record<string, unknown>): URLSearchParams {
  const out = new URLSearchParams(qs);
  const raw = out.get("parametros");
  let obj: Record<string, unknown> = {};
  if (raw) {
    try { obj = JSON.parse(raw); } catch { obj = {}; }
  }
  obj = { ...obj, ...patch };
  out.set("parametros", JSON.stringify(obj));
  return out;
}

/** Auto-paginação: chama o endpoint repetidamente em chunks de 20 e concatena `lista`. */
async function fetchAllPages(endpoint: string, baseQs: URLSearchParams): Promise<{ status: number; body: string; ct: string }> {
  const acc: any[] = [];
  let totalReportado = 0;
  let pagina = 1;
  let lastStatus = 200;
  const merged: Record<string, unknown> = {};

  const startedAt = Date.now();
  while (pagina <= MAX_PAGES) {
    if (Date.now() - startedAt > AGGREGATE_BUDGET_MS) {
      // Estourou o orçamento — devolve o que tem (parcial) em vez de timeout
      break;
    }
    const qs = patchParametros(baseQs, { numeroPagina: pagina, numeroRegistros: PAGE_SIZE });
    const { status, body, ct } = await fetchUpstream(endpoint, qs.toString());
    lastStatus = status;
    if (status !== 200) {
      // Se já temos dados, devolve o que tem; senão devolve o erro real.
      if (acc.length === 0) return { status, body, ct };
      break;
    }
    let parsed: any = {};
    try { parsed = JSON.parse(body); } catch {
      return { status: 502, body: JSON.stringify({ error: "resposta upstream inválida" }), ct: "application/json" };
    }
    const lista: any[] = Array.isArray(parsed?.lista) ? parsed.lista : [];
    acc.push(...lista);
    totalReportado = Number(parsed?.quantidade ?? totalReportado);
    // copia métricas auxiliares (menorvalor, maiorvalor, ...) da primeira página
    if (pagina === 1) {
      for (const [k, v] of Object.entries(parsed)) {
        if (k !== "lista" && k !== "quantidade") merged[k] = v;
      }
    }
    if (lista.length < PAGE_SIZE) break; // chegou ao fim
    if (acc.length >= totalReportado && totalReportado > 0) break;
    pagina += 1;
  }

  const fullBody = JSON.stringify({
    ...merged,
    quantidade: Math.max(totalReportado, acc.length),
    lista: acc,
    __aggregated: { pages: pagina, total: acc.length, last_status: lastStatus, partial: lastStatus !== 200 },
  });
  // Se temos dados acumulados, devolvemos 200 (mesmo que a última página tenha falhado),
  // para o cliente conseguir renderizar o parcial em vez de receber 401/5xx.
  return { status: acc.length > 0 ? 200 : lastStatus, body: fullBody, ct: "application/json" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "HEAD") return json(405, { error: "read-only proxy" });

  // Acesso: catálogo de imóveis (Imovel/*) para qualquer conta logada;
  // CRM (atendimentos, clientes, agenda, usuários, movimentos, vistorias) só
  // para a administração da MAFUZ ou corretor com vínculo ativo com ela.
  const acesso = await identificar(req).catch(() => ({ ok: false, status: 401, erro: "unauthenticated" }) as const);
  if (!acesso.ok) return json(401, { error: "unauthenticated" });
  let podeCrm = acesso.via !== "usuario" || acesso.mafuzAdmin;
  if (!podeCrm && acesso.via === "usuario" && acesso.papeis.includes("broker")) {
    const { data: principal } = await acesso.admin.rpc("mafuz_main_agency_id");
    const { data: vinculo } = await acesso.admin
      .from("agency_brokers").select("id")
      .eq("agency_user_id", principal).eq("broker_user_id", acesso.userId).eq("status", "active").limit(1);
    podeCrm = !!(vinculo && vinculo.length);
  }

  const url = new URL(req.url);
  const endpoint = url.pathname.replace(/^.*\/imoview\/?/, "").replace(/\/+$/, "");
  if (!endpoint || !WHITELIST.has(endpoint)) {
    return json(403, { error: "endpoint não autorizado", endpoint });
  }
  if (!endpoint.startsWith("Imovel/") && !podeCrm) {
    return json(403, { error: "sem_permissao" });
  }

  // Detecta flag de agregação (cliente passa &__all=1)
  const aggregate = url.searchParams.get("__all") === "1";
  const cleanedSearch = new URLSearchParams(url.searchParams);
  cleanedSearch.delete("__all");

  // Sort para chave de cache estável
  const sorted = new URLSearchParams();
  [...cleanedSearch.entries()].sort(([a], [b]) => a.localeCompare(b)).forEach(([k, v]) => sorted.append(k, v));
  const qs = sorted.toString();
  const cacheKey = `${aggregate ? "ALL:" : ""}${endpoint}?${qs}`;

  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) {
    return new Response(hit.body, {
      status: hit.status,
      headers: { "content-type": hit.ct, "x-cache": "HIT", ...corsHeaders },
    });
  }

  const t0 = Date.now();
  let result: { status: number; body: string; ct: string };
  try {
    if (aggregate) {
      result = await fetchAllPages(endpoint, sorted);
    } else {
      result = await fetchUpstream(endpoint, qs);
    }
  } catch (e) {
    return json(504, { error: "upstream falhou", detail: String(e) });
  }

  if (result.status === 200) {
    const ttl = STATIC_ENDPOINTS.has(endpoint)
      ? STATIC_TTL_MS
      : aggregate
      ? AGGREGATE_TTL_MS
      : CACHE_TTL_MS;
    cache.set(cacheKey, {
      expires: Date.now() + ttl,
      body: result.body,
      status: result.status,
      ct: result.ct,
    });
  } else if (result.status === 404) {
    // Endpoint não encontrado no upstream — devolve payload vazio para não quebrar a UI
    result = {
      status: 200,
      body: JSON.stringify({ quantidade: 0, lista: [], __upstream_status: 404 }),
      ct: "application/json",
    };
  }

  console.log(JSON.stringify({
    endpoint, status: result.status, ms: Date.now() - t0, qsLen: qs.length, aggregate,
  }));

  return new Response(result.body, {
    status: result.status,
    headers: { "content-type": result.ct, "x-cache": "MISS", ...corsHeaders },
  });
});
