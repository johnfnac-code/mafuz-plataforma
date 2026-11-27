/**
 * Gabi IA do site · busca de imóveis por conversa, direto na OpenAI.
 *
 * POST /.netlify/functions/gabi-chat  { messages: [{ role, content }] }
 * Responde em SSE no mesmo formato que a página /mercado já entende:
 *   data: {"choices":[{"delta":{"content":"..."}}]}   (texto, aos poucos)
 *   data: {"gabi":{"imoveis":[{ codigo, match, motivo }]}}  (cartões dos imóveis)
 *   data: [DONE]
 *
 * Passos: 1) a OpenAI lê a conversa e extrai o que o cliente procura;
 * 2) a carteira publicada no Supabase é consultada e ranqueada;
 * 3) a OpenAI escreve a resposta da Gabi com os imóveis encontrados.
 *
 * Variáveis de ambiente (Netlify › Site configuration › Environment variables):
 *   OPENAI_API_KEY   obrigatória (nunca no código nem no git)
 *   OPENAI_MODEL     opcional, padrão gpt-5.4-mini
 *   SUPABASE_URL / SUPABASE_ANON_KEY  opcionais (padrão: o projeto público do site)
 */

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://gdkzyhvqyqucnbwtsryg.supabase.co").replace(/\/$/, "");
const SUPABASE_ANON =
  process.env.SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdka3p5aHZxeXF1Y25id3RzcnlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTQ2MDIsImV4cCI6MjA5NDE5MDYwMn0.RzOavqQyG_oKKZHDX7VovXMxkPNuyNEjkB_5dAVpTQg";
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

type Criterios = {
  quer_imoveis: boolean;
  finalidade: "venda" | "aluguel" | null;
  tipos: string[];
  locais: string[];
  quartos_min: number | null;
  suites_min: number | null;
  preco_min: number | null;
  preco_max: number | null;
  area_min: number | null;
};

const TIPOS = ["house", "apartment", "cobertura", "penthouse", "mansao", "studio", "land", "lote_condominio", "commercial", "sala", "rural"];

async function extrairCriterios(conversa: { role: string; content: string }[]): Promise<Criterios> {
  const r = await openai({
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "Você extrai critérios de busca de imóveis de uma conversa em português (Belo Horizonte, Nova Lima, Lagoa Santa e região). " +
          "Considere a conversa inteira; o pedido mais recente prevalece. Responda só com JSON neste formato: " +
          '{"quer_imoveis":bool,"finalidade":"venda"|"aluguel"|null,"tipos":[' + TIPOS.map((t) => `"${t}"`).join(",") + '],' +
          '"locais":["bairros, condomínios ou cidades citados"],"quartos_min":int|null,"suites_min":int|null,' +
          '"preco_min":número em reais|null,"preco_max":número em reais|null,"area_min":número em m²|null}. ' +
          '"5 milhões" = 5000000; "até 2 mi" = preco_max 2000000. Casa em condomínio = house. Lote ou terreno em condomínio = lote_condominio. ' +
          "quer_imoveis é false quando a pessoa só cumprimenta ou pergunta algo que não pede imóveis.",
      },
      ...conversa,
    ],
  });
  const j = await r.json();
  try {
    const c = JSON.parse(j.choices?.[0]?.message?.content || "{}");
    return {
      quer_imoveis: !!c.quer_imoveis,
      finalidade: c.finalidade === "aluguel" || c.finalidade === "venda" ? c.finalidade : null,
      tipos: Array.isArray(c.tipos) ? c.tipos.filter((t: string) => TIPOS.includes(t)).slice(0, 4) : [],
      locais: Array.isArray(c.locais) ? c.locais.map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 5) : [],
      quartos_min: Number(c.quartos_min) || null,
      suites_min: Number(c.suites_min) || null,
      preco_min: Number(c.preco_min) || null,
      preco_max: Number(c.preco_max) || null,
      area_min: Number(c.area_min) || null,
    };
  } catch {
    return { quer_imoveis: false, finalidade: null, tipos: [], locais: [], quartos_min: null, suites_min: null, preco_min: null, preco_max: null, area_min: null };
  }
}

/* ----------------------------------------------------------- carteira --- */
type Linha = {
  id: string; external_id: string | null; title: string | null; property_type: string | null; listing_type: string | null;
  neighborhood: string | null; city: string | null; price: number | null; bedrooms: number | null; suites: number | null; area_total: number | null;
};
const CAMPOS = "id,external_id,title,property_type,listing_type,neighborhood,city,price,bedrooms,suites,area_total";
const limpa = (t: string) => t.replace(/[(),*%\\]/g, " ").trim();

async function consultar(c: Criterios, relaxar = 0): Promise<Linha[]> {
  const q = new URLSearchParams({ select: CAMPOS, status: "eq.published", limit: "120" });
  if (c.finalidade === "aluguel") q.append("listing_type", "in.(rent,season)");
  else if (c.finalidade === "venda") q.append("listing_type", "in.(sale,launch)");
  if (c.tipos.length) q.append("property_type", `in.(${c.tipos.join(",")})`);
  if (c.quartos_min && relaxar < 2) q.append("bedrooms", `gte.${c.quartos_min}`);
  if (c.preco_max) q.append("price", `lte.${Math.round(c.preco_max * (relaxar ? 1.2 : 1))}`);
  if (c.preco_min && relaxar < 2) q.append("price", `gte.${Math.round(c.preco_min * 0.8)}`);
  if (c.locais.length && relaxar < 2) {
    const ors = c.locais.flatMap((l) => {
      const t = limpa(l);
      return t ? [`neighborhood.ilike.*${t}*`, `city.ilike.*${t}*`, `title.ilike.*${t}*`] : [];
    });
    if (ors.length) q.append("or", `(${ors.join(",")})`);
  }
  q.append("order", "price.desc.nullslast");
  const r = await fetch(`${SUPABASE_URL}/rest/v1/properties?${q}`, {
    headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  return (await r.json()) as Linha[];
}

function pontuar(l: Linha, c: Criterios) {
  let pts = 0, max = 0;
  const motivo: string[] = [];
  const texto = `${l.neighborhood || ""} ${l.city || ""} ${l.title || ""}`.toLowerCase();
  if (c.locais.length) { max += 35; const hit = c.locais.find((x) => texto.includes(x.toLowerCase())); if (hit) { pts += 35; motivo.push(hit); } }
  if (c.tipos.length) { max += 15; if (l.property_type && c.tipos.includes(l.property_type)) pts += 15; }
  if (c.quartos_min) { max += 15; if ((l.bedrooms || 0) >= c.quartos_min) { pts += 15; motivo.push(`${l.bedrooms} quartos`); } }
  if (c.suites_min) { max += 10; if ((l.suites || 0) >= c.suites_min) { pts += 10; motivo.push(`${l.suites} suítes`); } }
  if (c.preco_max) { max += 20; if (l.price && l.price <= c.preco_max) pts += 20; else if (l.price && l.price <= c.preco_max * 1.2) pts += 8; }
  if (c.area_min) { max += 5; if ((l.area_total || 0) >= c.area_min) pts += 5; }
  return { match: max ? Math.round((pts / max) * 100) : 70, motivo };
}

const brl = (v: number | null) => (v ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : "sob consulta");
const TIPO_PT: Record<string, string> = { house: "Casa", apartment: "Apartamento", cobertura: "Cobertura", penthouse: "Penthouse", mansao: "Mansão", studio: "Studio", land: "Terreno", lote_condominio: "Lote em condomínio", commercial: "Comercial", sala: "Sala comercial", rural: "Rural" };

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

        // 2) carteira
        let achados: { l: Linha; match: number; motivo: string[] }[] = [];
        let alternativa = false;
        if (crit.quer_imoveis) {
          let linhas = await consultar(crit, 0);
          if (!linhas.length) { linhas = await consultar(crit, 1); alternativa = true; }
          if (!linhas.length) { linhas = await consultar(crit, 2); alternativa = true; }
          achados = linhas
            .map((l) => ({ l, ...pontuar(l, crit) }))
            .sort((a, b) => b.match - a.match || (b.l.price || 0) - (a.l.price || 0))
            .slice(0, 6);
        }
        const lista = achados.map(({ l, match }, i) =>
          `${i + 1}. ${TIPO_PT[l.property_type || ""] || "Imóvel"} em ${l.neighborhood || l.city || "região"}${l.city && l.neighborhood ? ` (${l.city})` : ""}, ` +
          `${l.bedrooms ? `${l.bedrooms} quartos, ` : ""}${l.suites ? `${l.suites} suítes, ` : ""}${l.area_total ? `${l.area_total} m², ` : ""}${brl(l.price)}. Compatibilidade ${match}%.`).join("\n");

        // 3) resposta da Gabi
        const sistema =
          "Você é a Gabi IA, assistente da MAFUZ Imóveis de Luxo (CRECI MG 7035), com unidades no Vila da Serra, no Alphaville Lagoa dos Ingleses (Nova Lima) e em Lagoa Santa. " +
          "Escreva em português do Brasil, tom humano, elegante e direto, no máximo 90 palavras. Nunca use travessões nem emojis. " +
          "Nunca invente imóveis, preços ou dados de mercado: use só a lista abaixo. Os cartões dos imóveis aparecem logo abaixo da sua mensagem, então não repita a lista inteira: destaque 1 ou 2 e diga por quê. " +
          "Se faltar informação importante (finalidade, região ou faixa de valor), faça no máximo uma pergunta curta para refinar. " +
          `Para visita ou negociação, indique o WhatsApp da Gabi, ${WHATSAPP}.\n\n` +
          (crit.quer_imoveis
            ? achados.length
              ? `${alternativa ? "Não houve resultado exato; estes são os mais próximos, diga isso com naturalidade.\n" : ""}Imóveis encontrados na carteira:\n${lista}`
              : "Nenhum imóvel publicado atende a esse pedido agora. Diga isso com naturalidade e ofereça que um corretor da MAFUZ procure fora do site pelo WhatsApp."
            : "A pessoa não pediu imóveis nesta mensagem. Responda e, se fizer sentido, pergunte o que ela procura.");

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
        if (achados.length) {
          enviar({
            gabi: {
              imoveis: achados.map(({ l, match, motivo }) => ({
                codigo: l.external_id || l.id,
                tipo: TIPO_PT[l.property_type || ""] || undefined,
                bairro: l.neighborhood || undefined,
                cidade: l.city || undefined,
                preco: brl(l.price),
                dormitorios: l.bedrooms || undefined,
                suites: l.suites || undefined,
                area_m2: l.area_total,
                match,
                motivo,
                alternativa,
              })),
            },
          });
        }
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

