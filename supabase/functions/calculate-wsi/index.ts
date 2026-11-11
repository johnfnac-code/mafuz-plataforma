// calculate-wsi — Mafuz Index (WSI) v7.1
// Agente de análise: classifica o imóvel, calcula os 16 indicadores técnicos do
// protocolo "Mafuz Luxury Analytics v7.1" (docs/Prompt WSI.pdf) usando a
// OpenAI Responses API (visão + tool `web_search`). A OpenAI lê as FOTOS para os
// indicadores visuais (orientação solar, privacidade/vista, ruído de via,
// acabamentos do scarcity) e faz busca web real para os dados de mercado
// (walkscore, IDH, segurança, mediana R$/m², momentum).
//
// Histórico: a v7.1 originalmente usava o Gemini com `google_search` grounding,
// mas o endpoint nativo do Gemini falha ao combinar a tool de busca com imagens
// (`inline_data`) na mesma requisição — a visão era ignorada e a análise caía
// sempre no fallback. A OpenAI faz visão + web_search na mesma chamada.
//
// Fluxo ASSÍNCRONO: retorna 202 imediatamente e roda a análise em background
// (EdgeRuntime.waitUntil). Ao terminar:
//   WSI >= 65  → properties.status = 'published'
//   WSI <  65  → properties.status = 'pending_approval' + cria pending_listings
//                roteado (agência do anunciante OU super admin MAFUZ).
// Em qualquer falha, o imóvel NUNCA fica preso em 'analyzing': cai para
// 'pending_approval' (curadoria manual).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { identificar, negar, podeAdministrarImovel, dentroDoLimite } from "../_shared/acesso.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
// Precisa suportar VISÃO + tool `web_search` na Responses API. gpt-4.1 atende
// aos dois; configurável via secret WSI_OPENAI_MODEL se quiser trocar de modelo.
const MODEL = Deno.env.get("WSI_OPENAI_MODEL") ?? "gpt-4.1";

// Limite de auto-publicação (faixa PRATA médio↑ na régua v7.1).
// MAFUZ: todo anúncio passa pela aprovação do administrador. Só publica sozinho
// se AUTO_PUBLICAR_MFI=true nos segredos do projeto.
const AUTO_PUBLICAR = (Deno.env.get("AUTO_PUBLICAR_MFI") ?? "false") === "true";
const PUBLISH_THRESHOLD = 65;

// ---------------------------------------------------------------------------
// Tabelas de pesos do WSI por TIPO DE IMÓVEL (somam 1.00). Indicador ausente
// na tabela = peso 0. Fonte: PASSO 3 do protocolo v7.1.
// ---------------------------------------------------------------------------
type Profile = "alto_padrao" | "convencional" | "comercial";

const WEIGHTS: Record<Profile, Record<string, number>> = {
  alto_padrao: {
    scarcity: 0.17, price_positioning: 0.18, score_bairro: 0.16, privacy_view: 0.15,
    investment_momentum: 0.12, traffic_mobility: 0.10, solar_comfort: 0.07,
    street_noise: 0.05, public_transport: 0.0, rental_yield: 0.0,
  },
  convencional: {
    price_positioning: 0.20, score_bairro: 0.20, privacy_view: 0.13, investment_momentum: 0.12,
    traffic_mobility: 0.10, public_transport: 0.10, scarcity: 0.08, solar_comfort: 0.07,
    street_noise: 0.0, rental_yield: 0.0,
  },
  comercial: {
    price_positioning: 0.22, rental_yield: 0.20, investment_momentum: 0.18, traffic_mobility: 0.15,
    public_transport: 0.12, score_bairro: 0.08, scarcity: 0.05, privacy_view: 0.0,
    solar_comfort: 0.0, street_noise: 0.0,
  },
};

const PROFILE_LABEL: Record<Profile, string> = {
  alto_padrao: "RESIDENCIAL ALTO PADRÃO",
  convencional: "RESIDENCIAL CONVENCIONAL",
  comercial: "COMERCIAL",
};

function classificationFor(wsi: number): string {
  if (wsi >= 95) return "RARO";
  if (wsi >= 85) return "DIAMANTE";
  if (wsi >= 70) return "OURO";
  if (wsi >= 55) return "PRATA";
  return "EM CURADORIA";
}

// Indicadores que entram na soma ponderada (cada um 0–100).
const WEIGHTED_KEYS = [
  "scarcity", "price_positioning", "score_bairro", "privacy_view",
  "investment_momentum", "traffic_mobility", "solar_comfort", "street_noise",
  "public_transport", "rental_yield",
] as const;

// ---------------------------------------------------------------------------
// Instrução para a OpenAI — protocolo v7.1 condensado + schema JSON de saída.
// ---------------------------------------------------------------------------
function buildInstruction(prop: any, photoCount: number, docList: string[]): string {
  return `Você é o "Mafuz Luxury Analytics v7.1", analista de mercado imobiliário de alto padrão de Belo Horizonte/RMBH. Calcula o MAFUZ INDEX (MFI) — score proprietário 0–100 — de forma defensável e auditável. NUNCA invente dados; se algo não estiver nas fotos nem na web, marque o indicador como [NÃO DISPONÍVEL]. Use a ferramenta de busca web (web_search) para os dados de mercado/localização e analise as FOTOS anexadas para os indicadores visuais.

DADOS DO IMÓVEL (da plataforma):
- Título: ${prop.title ?? "—"}
- Endereço: ${prop.address ?? "—"}, ${prop.neighborhood ?? "—"}, ${prop.city ?? "—"}${prop.cep ? " — CEP " + prop.cep : ""}
- Tipo declarado: ${prop.property_type ?? "—"}
- Finalidade: ${prop.listing_type ?? "venda"}
- Área privativa/total: ${prop.area_total ?? "—"} m²  | Área construída: ${prop.area_built ?? "—"} m²
- Quartos: ${prop.bedrooms ?? "—"} | Suítes: ${prop.suites ?? "—"} | Banheiros: ${prop.bathrooms ?? "—"} | Vagas: ${prop.parking_spots ?? "—"}
- Valor pedido: R$ ${prop.price ?? "—"}
- Condomínio: ${prop.condominium_fee ?? "—"} | IPTU: ${prop.iptu ?? "—"}
- Amenidades: ${(prop.amenities ?? []).join(", ") || "—"}
- Descrição: ${(prop.description ?? "").slice(0, 800) || "—"}
- Fotos anexadas para análise visual: ${photoCount}
- Documentos enviados: ${docList.join(", ") || "nenhum"}

PASSO 1 — Classifique o TIPO (determina os pesos):
- "alto_padrao": apartamento de luxo, cobertura, duplex, penthouse, casa de luxo.
- "convencional": apartamento ou casa padrão.
- "comercial": loja, sala, conjunto, andar corporativo, galpão.

PASSO 2 — Calcule cada indicador (score 0–100, salvo IDH 0–1 e yield em %), com STATUS e DESCRIÇÃO INTUITIVA (linguagem clara, com dados reais e fonte citada). Nunca arredonde para múltiplos de 10 (use 73, não 70):
[1] walk_score — serviços a <800m a pé (walkscore.com / Google Maps).
[2] public_transport — pontos/linhas/frequência (Google Maps/Moovit). Para alto_padrao o PESO é 0 (contexto).
[3] traffic_mobility — delta pico vs normal em rotas até centro/polo (Google Maps).
[4] bike_score — ciclovias, topografia, parques.
[5] idh (0–1) — Atlas Brasil/IBGE do bairro/distrito.
[6] seguranca — criminalidade do bairro + infra de segurança.
[7] score_bairro — COMPOSTO: walk*0.25 + public_transport*0.10 + traffic*0.15 + bike*0.05 + (idh*100)*0.25 + seguranca*0.20.
[8] perfil_socioeconomico — Classe A+/A/B+/B (contexto, fora da fórmula).
[9] area_verde — parques/praças/arborização.
[10] price_positioning — Price/m² vs mediana de similares no bairro (ZAP/Viva Real/portais). gap%→score: ≤-15%→95; -15..-5%→80; -5..+5%→65; +5..+15%→50; >+15%→35.
[11] scarcity — base 50; +25 cobertura/penthouse/única no andar; +20 arquiteto/construtora renomada; +15 prédio <10 unidades; -20 >4 unid/andar; -15 >20 pavimentos.
[12] solar_comfort — orientação solar (fotos/Google Maps): Norte 100, Leste 85, Oeste 55(+10 se vidro duplo/blackout), Sul 40, Mista média+10.
[13] privacy_view — (privacidade*0.5)+(vista*0.5), pelas fotos.
[14] street_noise — tipo de via/ruído (Maps/Street View).
[15] rental_yield — yield bruto anual % (aluguel mediano similar ×12 / valor). Para RESIDENCIAL: peso 0 (contexto). Para COMERCIAL: converta em score 0–100 (>6%→90, 4–6%→65, <4%→40) e informe em rental_yield.score.
[16] investment_momentum — base 50; sinais ±; exige ≥2 fontes p/ sinal positivo.

PASSO 3 — Para o perfil classificado, dê a cada indicador PONDERADO um campo "score" 0–100 (o servidor recalcula o WSI final; seja consistente).

PASSO 4 — Escreva um LAUDO EXECUTIVO (5–7 linhas, técnico e defensável, com ao menos UM risco real) e cite as FONTES (URLs).

Responda APENAS com um único objeto JSON válido (sem markdown, sem comentários), neste formato exato:
{
  "property_type": "alto_padrao|convencional|comercial",
  "indicators": {
    "walk_score": {"score": <0-100>, "status": "", "description": ""},
    "public_transport": {"score": <0-100>, "status": "", "description": ""},
    "traffic_mobility": {"score": <0-100>, "status": "", "description": ""},
    "bike_score": {"score": <0-100>, "status": "", "description": ""},
    "idh": {"value": <0-1>, "status": "", "description": ""},
    "seguranca": {"score": <0-100>, "status": "", "description": ""},
    "score_bairro": {"score": <0-100>, "status": "", "description": ""},
    "perfil_socioeconomico": {"classe": "", "description": ""},
    "area_verde": {"score": <0-100>, "status": "", "description": ""},
    "price_positioning": {"score": <0-100>, "status": "", "description": ""},
    "scarcity": {"score": <0-100>, "status": "", "description": ""},
    "solar_comfort": {"score": <0-100>, "status": "", "description": ""},
    "privacy_view": {"score": <0-100>, "status": "", "description": ""},
    "street_noise": {"score": <0-100>, "status": "", "description": ""},
    "rental_yield": {"yield_pct": <number>, "score": <0-100>, "status": "", "description": ""},
    "investment_momentum": {"score": <0-100>, "status": "", "description": ""}
  },
  "raw_data": {"price_m2": <number|null>, "mediana_bairro_m2": <number|null>, "orientacao_solar": "", "unidades_por_andar": <number|null>, "arquiteto_construtora": ""},
  "excluded_indicators": [],
  "laudo": "",
  "sources": []
}`;
}

// Soma ponderada server-side. Indicador sem score numérico é EXCLUÍDO e seu peso
// é redistribuído proporcionalmente entre os demais (regra v7.1).
function computeWSI(profile: Profile, indicators: any): { wsi: number; usedWeights: Record<string, number> } {
  const weights = WEIGHTS[profile];
  const present: Record<string, number> = {};
  let weightSum = 0;
  for (const key of WEIGHTED_KEYS) {
    const w = weights[key] ?? 0;
    if (w <= 0) continue;
    const raw = indicators?.[key]?.score;
    const score = typeof raw === "number" && isFinite(raw) ? Math.max(0, Math.min(100, raw)) : null;
    if (score === null) continue; // excluído → redistribui
    present[key] = score;
    weightSum += w;
  }
  if (weightSum <= 0) return { wsi: 0, usedWeights: {} };
  let wsi = 0;
  const usedWeights: Record<string, number> = {};
  for (const key of Object.keys(present)) {
    const norm = (weights[key] ?? 0) / weightSum; // renormaliza
    usedWeights[key] = Math.round(norm * 100) / 100;
    wsi += present[key] * norm;
  }
  return { wsi: Math.round(wsi), usedWeights };
}

// Extensões que os modelos de visão da OpenAI rejeitam (aceitos: jpeg/png/gif/webp).
const UNSUPPORTED_IMAGE_EXT = /\.(avif|heic|heif|tiff?|bmp|svg)$/i;

// As fotos vivem no bucket PÚBLICO `property-images`, então mandamos a URL direta
// para a OpenAI em vez de baixar e converter para base64.
// Motivo: 6 fotos de ~4MB viram ~32MB de base64 num único request — isso estourava
// memória/tempo da edge function (que ainda pagava 6 downloads seriais antes de
// falar com a OpenAI) e derrubava a análise no fallback de curadoria.
async function fetchImageParts(supabase: any, propertyId: string, max = 6): Promise<any[]> {
  const { data: imgs } = await supabase
    .from("property_images")
    .select("file_url")
    .eq("property_id", propertyId)
    .order("sort_order", { ascending: true })
    .limit(max);
  return (imgs ?? [])
    .map((row: any) => row?.file_url)
    // só URL http(s) pública: um caminho relativo do storage a OpenAI não consegue buscar
    .filter((url: any): url is string => typeof url === "string" && /^https?:\/\//i.test(url))
    // A OpenAI só aceita jpeg/png/gif/webp. Fotos .avif/.heic voltavam como HTTP 400
    // e zeravam o WSI do imóvel inteiro — melhor analisar sem elas do que não analisar.
    .filter((url: string) => !UNSUPPORTED_IMAGE_EXT.test(url.split("?")[0]))
    .map((url: string) => ({ type: "input_image", image_url: url, detail: "auto" }));
}

function parseJsonLoose(text: string): any | null {
  if (!text) return null;
  // remove cercas de código e isola o primeiro objeto JSON balanceado
  const cleaned = text.replace(/```json/gi, "```").replace(/```/g, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

// Uma tentativa contra a Responses API. As flags de retry dizem ao chamador que o
// erro é recuperável mudando UM parâmetro (nome da tool ou presença das imagens).
async function callResponses(
  instruction: string,
  imageParts: any[],
  toolType: string,
): Promise<{ data: any | null; reason: string; retryOtherTool?: boolean; retryWithoutImages?: boolean; retryTransient?: boolean }> {
  // Sem fotos os indicadores visuais não têm como ser avaliados: avisamos o modelo
  // para marcá-los indisponíveis em vez de inventar — o computeWSI redistribui o peso.
  const prompt = imageParts.length
    ? instruction
    : `${instruction}\n\nATENÇÃO: nenhuma foto pôde ser anexada nesta análise. Marque solar_comfort, privacy_view e o componente visual do scarcity como [NÃO DISPONÍVEL] (sem campo "score") e liste-os em excluded_indicators. NÃO estime esses indicadores.`;
  const body = {
    model: MODEL,
    input: [
      { role: "user", content: [{ type: "input_text", text: prompt }, ...imageParts] },
    ],
    tools: [{ type: toolType }],
    temperature: 0.4,
    // 16 indicadores com descrição longa + laudo + fontes não cabem em 8k: a resposta
    // era cortada no meio (`incomplete_details.reason = "max_output_tokens"`), o JSON
    // saía inválido e a análise caía no fallback. gpt-4.1 aceita até 32k de saída.
    max_output_tokens: 16384,
  };
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    return {
      data: null,
      reason: `falha de rede ao chamar OpenAI: ${e instanceof Error ? e.message : String(e)}`,
      retryTransient: true,
    };
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    console.error("OpenAI HTTP error", res.status, "tool:", toolType, t);
    // 400 reclamando da tool → o alias do nome é o problema, não o payload.
    const toolNameRejected = res.status === 400 && /web_search/i.test(t);
    // 400 reclamando das imagens (ex.: formato não suportado) → refazer sem visão.
    const imageRejected = res.status === 400 && !toolNameRejected && /image/i.test(t);
    return {
      data: null,
      reason: `OpenAI HTTP ${res.status}: ${t.slice(0, 400)}`,
      retryOtherTool: toolNameRejected,
      retryWithoutImages: imageRejected,
      // 429 (rate limit) e 5xx são transitórios — vale esperar e repetir a MESMA
      // chamada. Sem isso, um lote de análises em paralelo perdia ~40% por rate limit.
      retryTransient: res.status === 429 || res.status >= 500,
    };
  }
  const data = await res.json();
  // A Responses API devolve `output[]`: agregamos os blocos de texto da mensagem
  // final e coletamos as URLs citadas pela tool de busca (annotations).
  let text = "";
  const sources: string[] = [];
  for (const item of data?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const c of item?.content ?? []) {
      if (c?.type !== "output_text") continue;
      text += c.text || "";
      for (const ann of c?.annotations ?? []) {
        if (ann?.type === "url_citation" && ann.url) sources.push(ann.url);
      }
    }
  }
  if (!text) {
    const reason = data?.incomplete_details?.reason || data?.status || "resposta sem texto";
    return { data: null, reason: `OpenAI não retornou conteúdo (${reason})` };
  }
  const parsed = parseJsonLoose(text);
  if (!parsed) {
    const truncated = data?.status === "incomplete" ? ` [resposta truncada: ${data?.incomplete_details?.reason}]` : "";
    return { data: null, reason: `JSON inválido na resposta da OpenAI${truncated}: ${text.slice(0, 250)}` };
  }
  if (sources.length && (!parsed.sources || parsed.sources.length === 0)) parsed.sources = [...new Set(sources)];
  return { data: parsed, reason: "" };
}

async function runOpenAI(instruction: string, imageParts: any[]): Promise<{ data: any | null; reason: string }> {
  if (!OPENAI_API_KEY) return { data: null, reason: "OPENAI_API_KEY ausente no runtime da edge function (configure: supabase secrets set OPENAI_API_KEY=...)" };
  // Degradação em vez de desistência: cada 400 recuperável é retentado mudando UM
  // parâmetro. O nome da tool de busca já mudou entre versões da Responses API, e
  // uma foto em formato não suportado derrubava a análise inteira do imóvel — os
  // dois casos viravam WSI 0 / "EM CURADORIA" para todo mundo.
  let toolType = "web_search";
  let parts = imageParts;
  let transientRetries = 0;
  const reasons: string[] = [];

  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await callResponses(instruction, parts, toolType);
    if (res.data) return { data: res.data, reason: "" };
    reasons.push(res.reason);

    if (res.retryTransient && transientRetries < 2) {
      transientRetries++;
      const waitMs = 3000 * transientRetries; // 3s, 6s
      console.warn(`OpenAI transitório — retry ${transientRetries} em ${waitMs}ms:`, res.reason.slice(0, 120));
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    if (res.retryOtherTool && toolType === "web_search") {
      console.warn("tool `web_search` rejeitada — repetindo com `web_search_preview`");
      toolType = "web_search_preview";
      continue;
    }
    if (res.retryWithoutImages && parts.length > 0) {
      console.warn("OpenAI rejeitou as fotos — refazendo a análise sem visão");
      parts = [];
      continue;
    }
    break;
  }
  return { data: null, reason: reasons.join(" | ") };
}

// Resolve a agência que deve aprovar o pendente (mesma lógica do cliente):
//  - anunciante é agência → ele mesmo; corretor com agência ativa → a agência;
//  - independente/proprietário → null (só super admin enxerga).
async function resolveRoutingAgencyId(supabase: any, ownerUserId: string): Promise<string | null> {
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", ownerUserId);
  if ((roles ?? []).some((r: any) => r.role === "agency")) return ownerUserId;
  const { data } = await supabase
    .from("agency_brokers")
    .select("agency_user_id")
    .eq("broker_user_id", ownerUserId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  return (data?.agency_user_id as string | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Análise completa (background). Sempre deixa o imóvel num estado terminal.
// ---------------------------------------------------------------------------
async function analyze(propertyId: string, listing: any, mode: "full" | "score_only" = "full") {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  let terminalSet = false;

  try {
    const { data: prop, error: propErr } = await supabase
      .from("properties").select("*").eq("id", propertyId).single();
    if (propErr || !prop) throw new Error("property not found");

    const { data: docs } = await supabase
      .from("property_documents").select("doc_label").eq("property_id", propertyId);
    const docList = (docs ?? []).map((d: any) => d.doc_label).filter(Boolean);

    const { count: photoCount } = await supabase
      .from("property_images").select("id", { count: "exact", head: true }).eq("property_id", propertyId);

    const imageParts = await fetchImageParts(supabase, propertyId);
    const instruction = buildInstruction(prop, photoCount ?? 0, docList);
    const aiRes = await runOpenAI(instruction, imageParts);
    const ai = aiRes.data;

    let profile: Profile = "convencional";
    let indicators: any = {};
    let wsi = 0;
    let usedWeights: Record<string, number> = {};
    let aiOk = false;
    let fallbackReason = aiRes.reason;

    if (ai && ai.indicators && Object.keys(ai.indicators).length > 0) {
      const pt = String(ai.property_type || "").toLowerCase();
      profile = pt === "alto_padrao" || pt === "comercial" ? (pt as Profile) : "convencional";
      indicators = ai.indicators;
      const computed = computeWSI(profile, indicators);
      wsi = computed.wsi;
      usedWeights = computed.usedWeights;
      aiOk = wsi > 0;
      if (!aiOk) fallbackReason = "WSI calculado = 0 — indicadores retornados sem campo 'score' numérico válido";
    } else if (ai && !ai.indicators) {
      fallbackReason = "resposta da OpenAI sem o objeto 'indicators'";
    }

    // Fallback degradado: IA indisponível/inválida → nunca trava; manda p/ curadoria.
    if (!aiOk) {
      console.warn("WSI v7.1 indisponível — fallback para curadoria manual", propertyId, fallbackReason);
      wsi = 0;
    }

    const classification = aiOk ? classificationFor(wsi) : "EM CURADORIA";

    const details = {
      version: "7.1",
      engine: aiOk ? "openai-websearch" : "fallback",
      property_type: profile,
      weights_profile: PROFILE_LABEL[profile],
      classification,
      used_weights: usedWeights,
      indicators: indicators,
      raw_data: ai?.raw_data ?? {},
      excluded_indicators: ai?.excluded_indicators ?? (aiOk ? [] : ["all"]),
      laudo: ai?.laudo ?? (aiOk ? "" : "Análise automática indisponível no momento — imóvel encaminhado para curadoria manual da equipe MAFUZ."),
      sources: ai?.sources ?? [],
      ...(aiOk ? {} : { fallback_reason: fallbackReason || "motivo não capturado" }),
    };

    // Recálculo com IA indisponível: não sobrescreve um score válido por causa de
    // uma falha transitória. Mas se o imóvel ainda NÃO tem registro, gravamos o
    // fallback — senão a falha some sem deixar rastro e não há como diagnosticar
    // (era o caso: o backfill falhava em silêncio, sem `fallback_reason` em lugar nenhum).
    if (mode === "score_only" && !aiOk) {
      const { data: existing } = await supabase
        .from("property_wsi_scores").select("property_id").eq("property_id", propertyId).maybeSingle();
      if (existing) return;
      await supabase.from("property_wsi_scores").upsert({
        property_id: propertyId,
        overall_score: 0,
        calculated_at: new Date().toISOString(),
        details,
      }, { onConflict: "property_id" });
      return;
    }

    // Proxies para as colunas legadas (o dashboard antigo lê estas; o novo lê `details`).
    const ind = indicators || {};
    const legacy = {
      location_score: Math.round(ind?.score_bairro?.score ?? 0),
      price_competitiveness_score: Math.round(ind?.price_positioning?.score ?? 0),
      structure_score: Math.round(ind?.scarcity?.score ?? 0),
      amenities_score: Math.round(ind?.area_verde?.score ?? 0),
      photos_score: Math.min(100, Math.round(((photoCount ?? 0) / 10) * 100)),
      documentation_score: Math.min(100, docList.length * 20),
    };

    const now = new Date().toISOString();
    await supabase.from("property_wsi_scores").upsert({
      property_id: propertyId,
      overall_score: wsi,
      ...legacy,
      calculated_at: now,
      details,
    }, { onConflict: "property_id" });

    // Cópia denormalizada na própria properties (consulta/ordenção sem join).
    await supabase.from("properties").update({
      wsi_cached_score: wsi,
      wsi_cached_at: now,
      wsi_classification: classification,
    }).eq("id", propertyId);

    // Modo recálculo (dashboard): só atualiza o score, sem tocar em status/pendência.
    if (mode === "score_only") return;

    // Decisão de publicação.
    if (AUTO_PUBLICAR && aiOk && wsi >= PUBLISH_THRESHOLD) {
      await supabase.from("properties")
        .update({ status: "published", published_at: new Date().toISOString() })
        .eq("id", propertyId);
      terminalSet = true;
    } else {
      await supabase.from("properties").update({ status: "pending_approval" }).eq("id", propertyId);
      terminalSet = true;

      // Cria pending_listings roteado (espelha os campos do formulário).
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
        address: prop.address,
        city: prop.city,
        neighborhood: prop.neighborhood,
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
        source: aiOk ? "wsi_below_threshold" : "wsi_unavailable",
        approved_property_id: propertyId,
      });
    }
  } catch (err) {
    console.error("analyze() failed", err);
    // Garante estado terminal: nunca deixa preso em 'analyzing' (só no fluxo de anúncio).
    if (mode === "full" && !terminalSet) {
      try {
        await supabase.from("properties").update({ status: "pending_approval" }).eq("id", propertyId);
      } catch { /* noop */ }
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const acesso = await identificar(req);
    if (!acesso.ok) return negar(acesso.status, acesso.erro, corsHeaders);
    const { property_id, listing, mode } = await req.json();
    if (!property_id) throw new Error("property_id is required");
    if (!(await podeAdministrarImovel(acesso, property_id))) return negar(403, "sem_permissao", corsHeaders);
    if (acesso.via === "usuario" && !dentroDoLimite(`wsi:${acesso.userId}`, 20, 3600000)) return negar(429, "limite", corsHeaders);

    const work = analyze(property_id, listing, mode === "score_only" ? "score_only" : "full");

    // Roda em background quando o runtime suportar; senão aguarda inline.
    // @ts-ignore — EdgeRuntime é específico do runtime Supabase.
    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
      // @ts-ignore
      EdgeRuntime.waitUntil(work);
    } else {
      await work;
    }

    return new Response(JSON.stringify({ accepted: true, status: "analyzing" }), {
      status: 202,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "unknown" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
