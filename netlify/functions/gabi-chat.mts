/**
 * Gabi IA do site · busca de imóveis por conversa, direto na OpenAI.
 *
 * POST /.netlify/functions/gabi-chat  { messages: [{ role, content }] }
 * Responde em SSE no mesmo formato que a página /mercado já entende:
 *   data: {"choices":[{"delta":{"content":"..."}}]}   (texto, aos poucos)
 *   data: {"gabi":{"imoveis":[{ codigo, match, motivo }],"refinos":[{ pergunta, opcoes }],"entendido":[...]}}
 *     (os 5 mais compatíveis com o % de combinação, 3 perguntas de refino com
 *      respostas prontas e o que a Gabi entendeu do pedido)
 *   data: [DONE]
 *
 * Passos: 1) a OpenAI lê a conversa e extrai o que o cliente procura;
 * 2) a carteira publicada INTEIRA é pontuada (netlify/shared/gabiBusca.ts), com a
 *    semelhança semântica do pedido vinda do índice pgvector (mafuz_busca_semantica);
 * 3) a OpenAI escreve a resposta da Gabi com os imóveis encontrados.
 *
 * Variáveis de ambiente (Netlify › Site configuration › Environment variables):
 *   OPENAI_API_KEY   obrigatória (nunca no código nem no git)
 *   OPENAI_MODEL     opcional, padrão gpt-5.4-mini
 *   SUPABASE_URL / SUPABASE_ANON_KEY  opcionais (padrão: o projeto público do site)
 */

import {
  CRITERIOS_VAZIOS, DESEJOS, TIPOS, TIPO_PT, criteriosDados, entendido, lerCriterios, montarRefinos, normalizarSemantica, ranquear, textoSemantico,
  type Achado, type Criterios, type Linha,
} from "../shared/gabiBusca";

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://ejgoarzyolblepjgpvil.supabase.co").replace(/\/$/, "");
const SUPABASE_ANON =
  process.env.SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVqZ29hcnp5b2xibGVwamdwdmlsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MDcyMzYsImV4cCI6MjExMTM4MzIzNn0.QPFsWx6r379XASo05EnE7HeY7KKW0Rrp3AJmY1cdMXw";
const MODELO = process.env.OPENAI_MODEL || "gpt-5.4-mini";
const WHATSAPP = "(31) 3157-8732";
const ORIGENS = [/^https:\/\/(www\.)?mafuzimoveisdeluxo\.com$/, /^https:\/\/(www\.)?mafuz\.site$/, /^https:\/\/[a-z0-9-]+(--[a-z0-9-]+)?\.netlify\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];

/* ------------------------------------------------------------ limites --- */
const janela = new Map<string, { n: number; ate: number }>();
function permitido(ip: string, max = 20) {
  const agora = Date.now();
  const j = janela.get(ip);
  if (!j || j.ate < agora) { janela.set(ip, { n: 1, ate: agora + 60_000 }); return true; }
  j.n++;
  return j.n <= max;
}

/* ------------------------------------------------------------- OpenAI --- */
async function openai(body: Record<string, unknown>) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODELO, ...body }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r;
}

const PROMPT_CRITERIOS =
  "Você extrai critérios de busca de imóveis de uma conversa em português (Belo Horizonte, Nova Lima, Lagoa Santa e região). " +
  "Considere a conversa inteira; o pedido mais recente prevalece e pode desfazer um anterior (\"tanto faz a região\" zera locais). Responda só com JSON neste formato: " +
  '{"quer_imoveis":bool,"finalidade":"venda"|"aluguel"|null,"tipos":[' + TIPOS.map((t) => `"${t}"`).join(",") + '],' +
  '"locais":["bairros, condomínios ou cidades citados"],"quartos_min":int|null,"suites_min":int|null,"vagas_min":int|null,' +
  '"preco_min":número em reais|null,"preco_max":número em reais|null,"area_min":número em m²|null,' +
  '"desejos":[' + Object.keys(DESEJOS).map((d) => `"${d}"`).join(",") + '],"termos_livres":string}. ' +
  '"5 milhões" = 5000000; "até 2 mi" = preco_max 2000000; "a partir de 3 mi" = preco_min 3000000; "comprar" = venda; valor acima de R$ 200 mil indica venda. ' +
  "Casa em condomínio = house. Lote ou terreno em condomínio = lote_condominio. Cobertura = cobertura. " +
  "locais é o lugar onde o imóvel deve ESTAR, inclusive perto de um bairro, condomínio ou lagoa (\u201cperto da Lagoa dos Ingleses\u201d = locais [\u201cLagoa dos Ingleses\u201d]). Perto de uma CIDADE não é local: \u201cperto de BH\u201d, \u201ca 30 minutos de BH\u201d ou \u201cregião metropolitana\u201d vão para termos_livres. " +
  "desejos: piscina, vista (vista para a lagoa, mata ou montanha), gourmet (área gourmet, churrasqueira), pets, seguranca (portaria 24h), lazer (academia, quadra, salão), mobiliado. " +
  '"termos_livres": texto curto com o que a pessoa quer e não cabe nos campos acima (estilo, sensação, entorno, acabamento), ex.: "cara de fazenda, perto da natureza", "pé-direito alto e muita luz"; "" se não houver. ' +
  "quer_imoveis é true sempre que a pessoa descreve, pede ou refina um imóvel; false só quando cumprimenta ou pergunta algo que não é sobre imóveis.";

async function extrairCriterios(conversa: { role: string; content: string }[]): Promise<Criterios> {
  const r = await openai({ response_format: { type: "json_object" }, messages: [{ role: "system", content: PROMPT_CRITERIOS }, ...conversa] });
  const j = await r.json();
  try {
    return lerCriterios(JSON.parse(j.choices?.[0]?.message?.content || "{}"));
  } catch {
    return { ...CRITERIOS_VAZIOS };
  }
}

/* ----------------------------------------------------------- carteira --- */
const CAMPOS = "id,external_id,title,property_type,listing_type,neighborhood,city,price,bedrooms,suites,parking_spots,area_total,area_built,amenities,condo_name";
const CAMPOS_MINIMOS = "id,external_id,title,property_type,listing_type,neighborhood,city,price,bedrooms,suites,area_total";
const limpa = (t: string) => t.replace(/[(),*%\\]/g, " ").trim();
let camposEmUso = CAMPOS;

async function rest(q: URLSearchParams): Promise<Linha[]> {
  const pedir = async () => {
    q.set("select", camposEmUso);
    return fetch(`${SUPABASE_URL}/rest/v1/properties?${q}`, {
      headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}` },
      signal: AbortSignal.timeout(15_000),
    });
  };
  let r = await pedir();
  // Banco sem alguma coluna nova (vagas, condomínio): segue com as básicas.
  if (r.status === 400 && camposEmUso !== CAMPOS_MINIMOS) {
    camposEmUso = CAMPOS_MINIMOS;
    r = await pedir();
  }
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  return (await r.json()) as Linha[];
}

/**
 * Carteira publicada INTEIRA (as 2.600+), em páginas de 1.000 lidas em paralelo,
 * guardada por 10 minutos na memória da função. Toda busca pontua todos os
 * imóveis: nenhum fica de fora por limite de consulta.
 */
let cache: { ts: number; linhas: Linha[] } | null = null;
/** Texto do Imoview com espaço duplo ("Alphaville  Lagoa") e cidade em caixa baixa ("Nova lima"). */
const espacos = (t?: string | null) => (t ? t.replace(/\s+/g, " ").trim() : t);
const cidade = (t?: string | null) => (t ? espacos(t)!.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\s(Da|De|Do|Das|Dos)\s/g, (m) => m.toLowerCase()) : t);
const arrumar = (l: Linha): Linha => ({ ...l, neighborhood: espacos(l.neighborhood), city: cidade(l.city), condo_name: espacos((l as { condo_name?: string | null }).condo_name) } as Linha);
/** Mesmo imóvel cadastrado duas vezes no Imoview (códigos diferentes, dados iguais): um card só. */
const chaveDoImovel = (l: Linha) => {
  const area = Math.round(Number(l.area_built || l.area_total || 0));
  return area ? [l.listing_type, l.property_type, l.neighborhood, l.price, l.bedrooms, l.suites, area].join("|") : l.id;
};
async function carteira(): Promise<Linha[]> {
  if (cache && Date.now() - cache.ts < 10 * 60_000) return cache.linhas;
  const pagina = async (de: number) => {
    const q = new URLSearchParams({ status: "eq.published", order: "id" });
    q.set("offset", String(de));
    q.set("limit", "1000");
    return rest(q);
  };
  const primeiras = await Promise.all([0, 1000, 2000].map(pagina));
  const linhas = primeiras.flat().map(arrumar);
  // Carteira maior que 3.000: continua até acabar.
  for (let de = 3000; primeiras[2].length === 1000 && de < 20000; de += 1000) {
    const mais = await pagina(de);
    linhas.push(...mais.map(arrumar));
    if (mais.length < 1000) break;
  }
  cache = { ts: Date.now(), linhas };
  return linhas;
}

/** Vetor do pedido (mesmo modelo e tamanho do índice) e os imóveis mais parecidos no banco. */
async function semantica(conversa: { role: string; content: string }[], crit: Criterios): Promise<Map<string, number>> {
  const pedido = textoSemantico(crit, conversa.filter((m) => m.role === "user").map((m) => m.content));
  if (!pedido.trim()) return new Map();
  const r = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "text-embedding-3-small", input: pedido, dimensions: 256 }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) return new Map();
  const vetor = (await r.json()).data?.[0]?.embedding as number[] | undefined;
  if (!vetor) return new Map();
  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/mafuz_busca_semantica`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}`, "Content-Type": "application/json" },
    body: JSON.stringify({ _embedding: `[${vetor.map((v) => v.toFixed(6)).join(",")}]`, _limite: 600 }),
    signal: AbortSignal.timeout(10_000),
  });
  // Banco ainda sem o índice semântico: segue sem ele (palavras-chave).
  if (!rpc.ok) return new Map();
  const linhas = (await rpc.json()) as { property_id: string; similaridade: number }[];
  return new Map(linhas.map((x) => [x.property_id, Number(x.similaridade) || 0]));
}

const brl = (v: number | null) => (v ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : "sob consulta");

/* -------------------------------------------------------------- handler --- */
export default async (req: Request) => {
  const origem = req.headers.get("origin") || "";
  const cors: Record<string, string> = ORIGENS.some((r) => r.test(origem))
    ? { "Access-Control-Allow-Origin": origem, Vary: "Origin", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" }
    : {};
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response("Use POST", { status: 405, headers: cors });
  if (!process.env.OPENAI_API_KEY) return Response.json({ erro: "OPENAI_API_KEY não configurada" }, { status: 503, headers: cors });
  const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "?";
  if (!permitido(ip)) return Response.json({ erro: "Muitas mensagens em pouco tempo" }, { status: 429, headers: cors });

  let corpo: { messages?: { role: string; content: string }[] };
  try { corpo = await req.json(); } catch { return Response.json({ erro: "JSON inválido" }, { status: 400, headers: cors }); }
  const conversa = (corpo.messages || [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  if (!conversa.length || conversa[conversa.length - 1].role !== "user") return Response.json({ erro: "Sem pergunta" }, { status: 400, headers: cors });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const enviar = (obj: unknown) => ctrl.enqueue(enc.encode(`data: ${typeof obj === "string" ? obj : JSON.stringify(obj)}\n\n`));
      const texto = (t: string) => enviar({ choices: [{ delta: { content: t } }] });
      try {
        // 1) o que o cliente procura
        const crit = await extrairCriterios(conversa);
        const dados = criteriosDados(crit);

        // 2) carteira inteira, semântica do pedido, % de combinação e os 5 melhores
        const [pool, brutos] = await Promise.all([
          carteira(),
          crit.quer_imoveis ? semantica(conversa, crit).catch(() => new Map<string, number>()) : Promise.resolve(new Map<string, number>()),
        ]);
        const vistos = new Set<string>();
        const achados: Achado[] = crit.quer_imoveis
          ? ranquear(pool, crit, 15, normalizarSemantica(brutos)).filter(({ l }) => { const k = chaveDoImovel(l); if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, 5)
          : [];
        // Sem critério nenhum, não há % honesto para mostrar.
        const semPercentual = dados === 0;
        const alternativa = achados.length > 0 && !semPercentual && achados[0].match < 90;
        const refinos = montarRefinos(crit, pool, 3);
        const vago = dados < 3;

        const lista = achados.map(({ l, match }, i) =>
          `${i + 1}. ${TIPO_PT[l.property_type || ""] || "Imóvel"} em ${l.neighborhood || l.city || "região"}${l.city && l.neighborhood ? ` (${l.city})` : ""}, ` +
          `${l.bedrooms ? `${l.bedrooms} quartos, ` : ""}${l.suites ? `${l.suites} suítes, ` : ""}${l.area_built || l.area_total ? `${Math.round((l.area_built || l.area_total) as number)} m², ` : ""}${brl(l.price)}.` +
          (semPercentual ? "" : ` Combinação ${match}%.`)).join("\n");

        // 3) resposta da Gabi
        const sistema =
          "Você é a Gabi IA, assistente da MAFUZ Imóveis de Luxo (CRECI MG 7035), com unidades no Vila da Serra, no Alphaville Lagoa dos Ingleses (Nova Lima) e em Lagoa Santa. " +
          "Escreva em português do Brasil, tom humano, elegante e direto, no máximo 70 palavras. Nunca use travessões nem emojis. " +
          "Nunca invente imóveis, preços ou dados de mercado: use só a lista abaixo. Os cartões dos imóveis, com a porcentagem de combinação, aparecem logo abaixo da sua mensagem: não repita a lista, destaque o primeiro em uma frase e diga por quê. " +
          (refinos.length
            ? `Abaixo dos imóveis aparecem botões para refinar a busca (${refinos.map((r) => r.pergunta).join(" / ")}). Não faça essas perguntas no texto; ${vago ? "diga em meia frase que, respondendo aos botões, a seleção fica mais precisa." : "pode só convidar a refinar pelos botões, se fizer sentido."} `
            : "") +
          `Para visita ou negociação, indique o WhatsApp da Gabi, ${WHATSAPP}. Nunca indique nem cite um corretor específico: se pedirem, diga que a equipe da MAFUZ atende pelo WhatsApp e escolhe quem acompanha.\n\n` +
          (crit.quer_imoveis
            ? achados.length
              ? `${alternativa ? "Nada bate perfeitamente; estes são os mais próximos, diga isso com naturalidade.\n" : ""}Imóveis encontrados na carteira:\n${lista}`
              : "Nenhum imóvel publicado atende a esse pedido agora. Diga isso com naturalidade e ofereça que um corretor da MAFUZ procure fora do site pelo WhatsApp."
            : "A pessoa não pediu imóveis nesta mensagem. Responda em uma ou duas frases e convide a contar o que procura (os botões abaixo ajudam).");

        const r = await openai({ stream: true, messages: [{ role: "system", content: sistema }, ...conversa] });
        const leitor = r.body!.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i: number;
          while ((i = buf.indexOf("\n")) !== -1) {
            const linha = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!linha.startsWith("data: ")) continue;
            const dado = linha.slice(6);
            if (dado === "[DONE]") continue;
            try {
              const d = JSON.parse(dado).choices?.[0]?.delta?.content;
              if (d) texto(d.replace(/[—–]/g, ","));
            } catch { /* linha parcial */ }
          }
        }
        enviar({
          gabi: {
            entendido: entendido(crit),
            refinos,
            imoveis: achados.map(({ l, match, motivo }) => ({
              codigo: l.external_id || l.id,
              tipo: TIPO_PT[l.property_type || ""] || undefined,
              bairro: l.neighborhood || undefined,
              cidade: l.city || undefined,
              preco: brl(l.price),
              dormitorios: l.bedrooms || undefined,
              suites: l.suites || undefined,
              vagas: l.parking_spots || undefined,
              area_m2: l.area_built || l.area_total,
              match: semPercentual ? undefined : match,
              motivo,
              alternativa,
            })),
          },
        });
        enviar("[DONE]");
      } catch (e) {
        console.error("[gabi-chat]", e instanceof Error ? e.message : e);
        texto(`Tive uma instabilidade agora. Para não te deixar esperando, fale comigo pelo WhatsApp ${WHATSAPP}.`);
        enviar("[DONE]");
      } finally {
        ctrl.close();
      }
    },
  });

  return new Response(stream, {
    headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
  });
};

