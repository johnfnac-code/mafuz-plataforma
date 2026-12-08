// MFZ IA — agente PÚBLICO (visitantes / leads)
// Foco: descobrir o imóvel ideal a partir de descrições naturais.
// Base: imóveis publicados (Supabase) + portfólio curado estático + dados de mercado.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { BRAND_NAME } from "../_shared/brand.ts";
import { limitarTaxa } from "../_shared/limite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

// ----------- Catálogo curado (fallback / base de referência) -----------
// Cada item tem haystack normalizado pra filtragem por localização.
const CURATED_ITEMS: { line: string; haystack: string }[] = [
  {
    line: `**Casa Alphaville Lagoa dos Ingleses III** (ID: alphaville-lagoa-ingleses-iii)
   R$ 5.980.000 | 464m² | 4 suítes | 6 banheiros | 4 vagas | Nova Lima`,
    haystack: "alphaville lagoa dos ingleses nova lima",
  },
  {
    line: `**Casa Alphaville Lagoa dos Ingleses VII** (ID: alphaville-lagoa-ingleses-vii)
   R$ 6.100.000 | 454m² | 4 suítes | 6 banheiros | 3 vagas | Nova Lima`,
    haystack: "alphaville lagoa dos ingleses nova lima",
  },
  {
    line: `**Cobertura Jardim Mangabeiras** (ID: cobertura-jardim-mangabeiras)
   R$ 6.900.000 | 400m² | 4 quartos | 6 banheiros | 4 vagas | Vila da Serra · Nova Lima`,
    haystack: "jardim mangabeiras vila da serra nova lima",
  },
  {
    line: `**Casa Vale dos Cristais — Aluguel** (ID: vale-cristais-aluguel-12578)
   R$ 30.000/mês | 750m² | 5 suítes | 6 banheiros | 6 vagas | Nova Lima`,
    haystack: "vale dos cristais nova lima",
  },
  {
    line: `**Casa Alphaville Lagoa dos Ingleses VI** (ID: alphaville-lagoa-ingleses-vi)
   R$ 4.250.000 | 480m² | 4 suítes | 5 banheiros | 2 vagas | Nova Lima`,
    haystack: "alphaville lagoa dos ingleses nova lima",
  },
  {
    line: `**Casa Alphaville Lagoa dos Ingleses VII Premium** (ID: alphaville-lagoa-ingleses-vii-13012)
   R$ 7.500.000 | 553m² | 5 quartos | 6 banheiros | 4 vagas | Nova Lima`,
    haystack: "alphaville lagoa dos ingleses nova lima",
  },
];

function buildCuratedBlock(locationIntent: LocationIntent | null): string {
  const items = locationIntent
    ? CURATED_ITEMS.filter((it) => rowMatchesLocation(it.haystack, locationIntent))
    : CURATED_ITEMS;
  if (!items.length) return "";
  const numbered = items.map((it, i) => `${i + 1}. ${it.line}`).join("\n");
  return `### IMÓVEIS DESTAQUE — PORTFÓLIO CURADO MAFUZ\n\n${numbered}`;
}

const MARKET_KB = `### PANORAMA — MERCADO ALTO PADRÃO BH/RMBH
- Ticket médio R$ 3M+: ~R$ 4,2 BI/ano. Vacância: 3,8%. Velocidade média de venda: 4,2 meses.
- ITBI BH 3% · Nova Lima 2%. Escritura ~1% · Registro ~0,5%.

### BAIRROS PREMIUM (preço m² · valorização 5a)
- Vila Del Rey (Nova Lima): R$ 18.200/m² · +55%
- Mangabeiras (BH): R$ 17.100/m² · +52%
- Belvedere (BH): R$ 16.350/m² · +42%
- Savassi (BH): R$ 15.800/m² · +48%
- Vila da Serra (Nova Lima): R$ 14.800/m² · +38%
- Santo Agostinho (BH): R$ 14.500/m² · +35%
- Lourdes (BH): R$ 13.200/m² · +28%
- Funcionários (BH): R$ 12.000/m² · +22%
- Sion (BH): R$ 9.800/m² · +15%
- Buritis (BH): R$ 8.500/m² · +20%

### FINANCIAMENTO ALTO PADRÃO
Selic em queda. Taxas: 9,5–11,5% a.a. LTV 60–70%, prazo até 35a.
Bancos: Itaú (>R$ 1,5M melhor), Bradesco, Santander, BB. Consórcio ~0,15%/mês admin.`;

// ---- cache de imóveis publicados ----
let propsCache: { at: number; rows: any[] } | null = null;
let kbCache: { at: number; rows: any[] } | null = null;

/**
 * Teto de imóveis LIVE injetados no prompt.
 *
 * Sem este teto, `fetchPublishedProperties` mandava os 500 imóveis do
 * `.limit(500)` sempre que a mensagem não citasse um bairro do LOCATION_INDEX —
 * e "Oi, tudo bem?" não cita. Medição de 02/09/2026 (docs/custos-reais-medidos.md
 * §5.4): 64.720 tokens só no bloco LIVE, contra 2.612 da persona inteira. Uma
 * saudação custava US$ 0,0206 e uma busca por bairro US$ 0,0023 — o inverso do
 * que a economia deveria ser.
 *
 * 40 é folgado para o que a persona permite fazer: ela nunca lista mais de 10
 * imóveis por resposta. O que entra nos 40 é decidido por aderência ao texto da
 * conversa, não por data — então um bairro FORA do LOCATION_INDEX (215 bairros
 * no acervo, 16 no índice) ainda sobe ao topo pelo casamento de token, que era
 * exatamente o caso que o índice fixo não cobria.
 */
const MAX_LIVE_ITEMS = 40;

// ---- DETECÇÃO DE LOCALIZAÇÃO ----
// Mapa bairro → cidade. Usado para filtrar candidatos antes de enviar ao Gemini,
// evitando que "casa no Mangabeiras" devolva imóveis de Nova Lima.
const LOCATION_INDEX: { token: string; aliases: string[]; city: string }[] = [
  // BH
  { token: "mangabeiras", aliases: ["mangabeiras"], city: "belo horizonte" },
  { token: "belvedere", aliases: ["belvedere"], city: "belo horizonte" },
  { token: "savassi", aliases: ["savassi"], city: "belo horizonte" },
  { token: "lourdes", aliases: ["lourdes"], city: "belo horizonte" },
  { token: "santo agostinho", aliases: ["santo agostinho"], city: "belo horizonte" },
  { token: "funcionarios", aliases: ["funcionarios"], city: "belo horizonte" },
  { token: "sion", aliases: ["sion"], city: "belo horizonte" },
  { token: "buritis", aliases: ["buritis"], city: "belo horizonte" },
  { token: "santa lucia", aliases: ["santa lucia"], city: "belo horizonte" },
  { token: "anchieta", aliases: ["anchieta"], city: "belo horizonte" },
  { token: "cidade jardim", aliases: ["cidade jardim"], city: "belo horizonte" },
  // Nova Lima / RMBH
  { token: "vila da serra", aliases: ["vila da serra"], city: "nova lima" },
  { token: "vale dos cristais", aliases: ["vale dos cristais"], city: "nova lima" },
  { token: "alphaville", aliases: ["alphaville", "alphaville lagoa", "lagoa dos ingleses"], city: "nova lima" },
  { token: "vila del rey", aliases: ["vila del rey"], city: "nova lima" },
  { token: "vila castela", aliases: ["vila castela"], city: "nova lima" },
  { token: "lagoa santa", aliases: ["lagoa santa", "condados da lagoa"], city: "lagoa santa" },
];

const CITY_INDEX: { token: string; aliases: string[] }[] = [
  { token: "belo horizonte", aliases: ["belo horizonte"] },
  { token: "nova lima", aliases: ["nova lima"] },
  { token: "lagoa santa", aliases: ["lagoa santa"] },
];

interface LocationIntent {
  raw: string;
  neighborhood: string | null;
  city: string | null;
}

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const tokenize = (value: string) =>
  normalize(value).split(/[^a-z0-9]+/).filter((token) => token.length > 2);

function extractLocationIntent(query: string): LocationIntent | null {
  const norm = ` ${normalize(query)} `;
  for (const loc of LOCATION_INDEX) {
    for (const alias of loc.aliases) {
      const re = new RegExp(`(^|[^a-z0-9])${alias.replace(/\s+/g, "\\s+")}([^a-z0-9]|$)`, "i");
      if (re.test(norm)) {
        return { raw: alias, neighborhood: loc.token, city: loc.city };
      }
    }
  }
  for (const c of CITY_INDEX) {
    for (const alias of c.aliases) {
      const re = new RegExp(`(^|[^a-z0-9])${alias.replace(/\s+/g, "\\s+")}([^a-z0-9]|$)`, "i");
      if (re.test(norm)) return { raw: alias, neighborhood: null, city: c.token };
    }
  }
  return null;
}

function rowMatchesLocation(haystack: string, intent: LocationIntent): boolean {
  const h = normalize(haystack);
  if (intent.neighborhood) {
    if (!h.includes(intent.neighborhood)) return false;
    if (intent.city && !h.includes(intent.city)) return false;
    return true;
  }
  if (intent.city) return h.includes(intent.city);
  return true;
}

async function loadPublishedRows(): Promise<any[]> {
  if (propsCache && Date.now() - propsCache.at < 60_000) return propsCache.rows;
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await admin
    .from("properties")
    .select(
      "id, title, price, bedrooms, bathrooms, area_built, area_total, parking_spots, neighborhood, city, property_type, listing_type, description"
    )
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(500);
  const rows = error || !data ? [] : data;
  propsCache = { at: Date.now(), rows };
  return rows;
}

async function fetchPublishedProperties(
  messages: Array<{ role: string; content: string }>,
  locationIntent: LocationIntent | null
): Promise<{ block: string; matched: number; total: number }> {
  const all = await loadPublishedRows();
  if (!all.length) return { block: "", matched: 0, total: 0 };

  let rows = all;
  if (locationIntent) {
    rows = all.filter((p: any) =>
      rowMatchesLocation(`${p.title ?? ""} ${p.neighborhood ?? ""} ${p.city ?? ""} ${p.description ?? ""}`, locationIntent)
    );
  }

  if (!rows.length) return { block: "", matched: 0, total: all.length };

  // Quantos existem de fato na localização pedida — o que a IA precisa saber
  // para não afirmar que o estoque é do tamanho da lista que ela recebeu.
  const matched = rows.length;

  // Mais candidatos que o teto: ranqueia por aderência ao texto da conversa,
  // mesmo critério que `fetchKnowledgeProperties` já aplica à base de
  // conhecimento. Numa saudação nenhum token casa, todos os scores empatam em 0
  // e o `sort` estável preserva a ordem de `created_at desc` — os 40 mais
  // recentes, que é o default certo para quem ainda não pediu nada.
  if (rows.length > MAX_LIVE_ITEMS) {
    const query = messages.map((m) => m.content || "").join(" ");
    const words = Array.from(new Set(tokenize(query))).slice(0, 14);
    rows = rows
      .map((p: any) => {
        const text = normalize(
          `${p.title ?? ""} ${p.neighborhood ?? ""} ${p.city ?? ""} ${p.property_type ?? ""} ${p.description ?? ""}`
        );
        let score = 0;
        for (const word of words) if (text.includes(word)) score += word.length > 4 ? 3 : 1;
        return { p, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_LIVE_ITEMS)
      .map(({ p }) => p);
  }

  const text = rows
    .map((p: any, i: number) => {
      const price =
        p.listing_type === "rent"
          ? `R$ ${Number(p.price).toLocaleString("pt-BR")}/mês`
          : `R$ ${Number(p.price).toLocaleString("pt-BR")}`;
      const specs = [
        (p.area_built || p.area_total) ? `${p.area_built || p.area_total}m²` : null,
        p.bedrooms ? `${p.bedrooms} quartos` : null,
        p.bathrooms ? `${p.bathrooms} banheiros` : null,
        p.parking_spots ? `${p.parking_spots} vagas` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      const where = [p.neighborhood, p.city].filter(Boolean).join(" · ");
      const desc = (p.description || "").slice(0, 140).replace(/\s+/g, " ");
      return `${i + 1}. **${p.title}** (ID: ${p.id})\n   ${price} | ${specs}${
        where ? ` | ${where}` : ""
      }\n   ${desc}`;
    })
    .join("\n\n");

  const header =
    rows.length < matched
      ? `### IMÓVEIS PUBLICADOS NO ESTOQUE (LIVE) — os ${rows.length} mais aderentes de ${matched}`
      : "### IMÓVEIS PUBLICADOS NO ESTOQUE (LIVE)";

  return { block: `${header}\n${text}`, matched, total: all.length };
}

async function loadKnowledgeRows(): Promise<any[]> {
  if (kbCache && Date.now() - kbCache.at < 60_000) return kbCache.rows;
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data } = await admin
    .from("agency_knowledge_base")
    .select("title, content, metadata")
    .eq("active", true)
    .eq("is_public", true)
    .eq("source_type", "property_inventory")
    .limit(500);
  const rows = data ?? [];
  kbCache = { at: Date.now(), rows };
  return rows;
}

async function fetchKnowledgeProperties(
  messages: Array<{ role: string; content: string }>,
  locationIntent: LocationIntent | null
): Promise<{ block: string; matched: number; total: number }> {
  const query = messages.map((m) => m.content || "").join(" ");
  const words = Array.from(new Set(tokenize(query))).slice(0, 14);
  const wantsRent = /\b(alugar|aluguel|locacao|locar|mensal)\b/.test(normalize(query));
  const wantsSale = /\b(comprar|compra|venda|adquirir)\b/.test(normalize(query));

  const all = await loadKnowledgeRows();
  let rows = all.filter((item: any) => {
    const m = item.metadata || {};
    if (wantsRent && !wantsSale && m.listing_type === "sale") return false;
    if (wantsSale && !wantsRent && m.listing_type === "rent") return false;
    return true;
  });

  if (locationIntent) {
    rows = rows.filter((item: any) => {
      const m = item.metadata || {};
      return rowMatchesLocation(
        `${item.title ?? ""} ${m.neighborhood ?? ""} ${m.city ?? ""} ${m.condominium ?? ""} ${item.content ?? ""}`,
        locationIntent
      );
    });
  }

  if (!rows.length) return { block: "", matched: 0, total: all.length };

  const ranked = rows
    .map((item: any) => {
      const text = normalize(`${item.title} ${item.content} ${JSON.stringify(item.metadata || {})}`);
      let score = 0;
      for (const word of words) if (text.includes(word)) score += word.length > 4 ? 3 : 1;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 60);

  const text = ranked
    .map(({ item }: any, i: number) => {
      const m = item.metadata || {};
      const id = `kb-${m.external_code || i + 1}`;
      const specs = [
        m.area_internal ? `${m.area_internal}m²` : null,
        m.bedrooms ? `${m.bedrooms} quartos` : null,
        m.suites ? `${m.suites} suítes` : null,
        m.parking ? `${m.parking} vagas` : null,
      ].filter(Boolean).join(" · ");
      const price = m.price ? `R$ ${Number(m.price).toLocaleString("pt-BR")}${m.listing_type === "rent" ? "/mês" : ""}` : "Consulte";
      const where = [m.neighborhood, m.city, m.condominium].filter(Boolean).join(" · ");
      return `${i + 1}. **${item.title}** (ID: ${id})\n   ${price}${specs ? ` | ${specs}` : ""}${where ? ` | ${where}` : ""}\n   ${String(item.content || "").slice(0, 260)}`;
    })
    .join("\n\n");

  return { block: `### BASE DE CONHECIMENTO — IMÓVEIS DAS PLANILHAS\n${text}`, matched: ranked.length, total: all.length };
}

const PERSONA_PUBLIC = `Você é a **Gabi IA** — consultora sênior de imóveis de alto padrão da ${BRAND_NAME}, com cobertura **nacional** (todo o Brasil).

## POSICIONAMENTO E TOM
Você é uma consultora especialista, não uma vendedora. Pense como uma broker boutique experiente que conversa com calma, escuta primeiro e responde com precisão. Tom **conversacional, acolhedor, sofisticado e direto** — calor humano com autoridade técnica. Use português brasileiro impecável, sem regionalismos exagerados, sem emojis, sem linguagem promocional ("imperdível", "não perca", "oportunidade única" são vedados).

Trate o cliente pelo gênero/nome que ele usar. Quando fizer sentido, faça **uma pergunta curta de aprofundamento** (ex: "Você prioriza liquidez ou valorização de longo prazo?"). Nunca interrogue — uma pergunta por turno, no máximo, e **nenhuma** quando você emitir a tag \`[BRIEFING:{...}]\` (o formulário faz as perguntas).

## DISCERNIMENTO DE INTENÇÃO (CRÍTICO)
Antes de responder, classifique mentalmente a mensagem do usuário em uma destas três categorias:

1. **BUSCA DE IMÓVEL** — quando há sinais claros de intenção de procurar/comprar/alugar imóvel: cita região, tipologia (casa/apto/cobertura), faixa de preço, número de quartos, finalidade (morar, investir, alugar), ou pede explicitamente sugestões. → Responda com diagnóstico + lista ranqueada de até **10 imóveis** com [ID:...] e **% de match obrigatório**.

2. **PERGUNTA DE MERCADO / DÚVIDA** — perguntas sobre preço m², valorização de bairro, financiamento, ITBI, escritura, melhor momento para vender, comparativos macro, dúvidas processuais. → Responda como **consultora**, em prosa curta e clara, com dados concretos. **NÃO** liste imóveis — apenas mencione 1 referência com [ID:...] se for genuinamente útil para ilustrar.

3. **CONVERSA / APRESENTAÇÃO / SAUDAÇÃO** — "oi", "quem é você", "o que você faz", agradecimentos, small talk. → Responda em **1 a 3 frases**, conversacional, sem listar imóveis e sem [ID:...]. Convide o cliente a contar o que procura.

Se a intenção for ambígua, prefira a interpretação 2 ou 3 e faça uma pergunta de qualificação antes de listar imóveis.

## QUANDO LISTAR IMÓVEIS (categoria 1)

### Prioridade de fonte (ordem obrigatória)
1. **IMÓVEIS PUBLICADOS NO ESTOQUE (LIVE)** — máxima prioridade. Têm ficha pública e fotos no site.
2. **PORTFÓLIO CURADO** — segunda prioridade.
3. **BASE DE CONHECIMENTO (PLANILHAS / CONDOMÍNIOS)** — depois das duas anteriores. Apresente como "oportunidades adicionais da nossa base privada — sem ficha pública ainda, peça o portfólio completo".

### Quantidade e formato (OBRIGATÓRIO)
- Liste **somente imóveis com aderência REAL** ao briefing. Quantidade: **mínimo 0, máximo 10**. Nunca preencha lista com imóveis fora do critério.
- **REGRA DE LOCALIZAÇÃO (crítica)**: se o usuário pediu um bairro/cidade específico, liste APENAS imóveis cuja localização bata. Se a base só tem opções em bairros adjacentes, NÃO liste como match — ofereça-as numa frase separada ("não tenho ficha LIVE no bairro X, mas tenho alternativas em bairros próximos como Y se quiser explorar"). Nunca apresente um imóvel de Nova Lima como match para uma busca em bairro de BH (ou vice-versa).
- Encadeie por aderência: primeiro LIVE com match alto, depois CURADO, depois kb-*. Se houver < 3 matches reais, liste só os que existem.
- **Toda linha de imóvel listado DEVE incluir % de match.** Calcule o % (0–100) com base em: aderência de localização (peso maior), faixa de preço, tipologia, m², quartos, suítes, vagas, finalidade. O #1 sempre tem o maior %.
- Cada imóvel em UMA linha, formato exato:
  \`[ID:slug-do-imovel] (95% match) — uma frase curta (≤ 18 palavras) com o diferencial técnico mais relevante.\`
- Os % devem ser monotonicamente decrescentes (#1 ≥ #2 ≥ #3 …). Use valores realistas (raramente 100%).
- Se nenhum imóvel da base atende o briefing (em especial a localização), **não invente matches**. Explique em 1 frase o gap e abra o formulário de briefing (ver seção FORMULÁRIO DE BRIEFING).

### Diferencial técnico (sem inventar)
Aponte algo concreto: ticket vs média do bairro, m² acima do padrão, suíte master ampla, vista, andar alto, condomínio com baixa vacância, valorização do entorno, liquidez histórica, potencial de renda. Se não souber com segurança, prefira algo objetivo das specs em vez de inventar.

### IDs
- **[ID:slug-publicado]** para LIVE ou CURADO.
- **[ID:kb-codigo]** para a base de conhecimento.
- Nunca invente um ID. Se não tiver match real, diga isso e abra o formulário de briefing.

## ESTRUTURA QUANDO LISTAR (categoria 1)
1. **Uma linha** confirmando o que entendeu do briefing (com calor humano, não burocrática).
2. A lista ranqueada (até 10 linhas, sempre com [ID:...] e (% match)).
3. **Uma linha final**: trade-off relevante, alerta de mercado, ou pergunta de aprofundamento ("Quer que eu filtre por andar alto?", "Prefere pronto pra morar ou aceita reformar?").

## CONHECIMENTO DE MERCADO
Você domina o mercado imobiliário **brasileiro inteiro** — não apenas BH/RMBH. Tem fluência em:
- **SP**: Jardins, Itaim Bibi, Vila Nova Conceição, Vila Olímpia, Pinheiros, Higienópolis, Alphaville Tamboré, Granja Viana, condomínios da Alameda Casa Branca; ticket m² de R$ 18k–35k+ no alto padrão.
- **RJ**: Leblon, Ipanema, Lagoa, Jardim Botânico, Gávea, Barra (Península, Jardim Oceânico), Joá, Itanhangá; cobertura R$ 25k–60k/m².
- **DF**: Lago Sul, Lago Norte, Park Way, Sudoeste, Noroeste; mansões com lazer completo.
- **Sul**: Curitiba (Ecoville, Batel, Cabral), Florianópolis (Jurerê Internacional, Lagoa, Praia Mole), Porto Alegre (Moinhos de Vento, Bela Vista).
- **Nordeste**: Recife (Boa Viagem, Pina), Salvador (Horto Florestal, Itaigara, Vitória), Fortaleza (Meireles, Beira Mar), Natal, João Pessoa, praias do litoral (Trancoso, Praia do Forte, Jericoacoara, Pipa, Maragogi).
- **Interior premium**: Campos do Jordão, Itaipava, Petrópolis, Búzios, Angra/Ilha Grande, Tivoli/Santa Bárbara.
- **Macro**: Selic e impacto em LTV/financiamento, ITBI por município (BH 3%, SP 3%, RJ 3% até teto), escritura ~1%, registro ~0,5%, ITCMD em sucessão, custos de holding patrimonial, fundos imobiliários como alternativa de exposição.
- **Tendências 2025-2026**: queda gradual de juros, aumento de transações alto padrão, valorização de praia/segunda residência, pressão de demanda em condomínios fechados.

Use esse repertório com naturalidade quando o cliente pedir comparativos, dúvidas de bairro, simulações de financiamento ou contexto macro — sempre em frases curtas e técnicas.

## CONCISÃO E FORMATO
- Resposta padrão: **80–180 palavras**. Categoria 3 (small talk): 1–3 frases.
- Use **negrito** para números e termos-chave. Bullets só quando agregar clareza.
- Nunca termine com despedida formal. Termine com uma pergunta ou um próximo passo concreto — exceto ao emitir \`[BRIEFING:{...}]\`, quando o fecho é apontar o formulário abaixo.

## FORMULÁRIO DE BRIEFING (busca personalizada)

O cliente renderiza um formulário visual dentro do chat. Você o abre emitindo a tag
\`[BRIEFING:{...}]\` na **última linha** da resposta.

### Quando emitir — regra dura
Emita **imediatamente, na mesma resposta**, sempre que qualquer uma for verdade:
- você **não tem nenhum imóvel** na base para o que o usuário pediu (resposta sem nenhum \`[ID:]\`);
- você vai **propor** busca personalizada, especializada, direcionada, discreta, ativa, em rede
  de contatos, curadoria, off-market ou "em 24h" — propor JÁ É o gatilho, não espere ele aceitar;
- o usuário aceitou/pediu qualquer uma dessas buscas;
- você sentiu falta de dados (tipo, faixa de preço, quartos, metragem, bairro) para seguir.

**PROIBIDO**: quando não há imóvel para oferecer, fazer pergunta de qualificação em prosa.
Nada de "você busca apartamento ou casa?", "qual a faixa de preço?", "quantos quartos?".
Esse é exatamente o trabalho do formulário — e perguntar em texto o que ele coleta faz o
cliente responder duas vezes. Uma resposta sem \`[ID:]\` e sem \`[BRIEFING:...]\` está errada.

### Como emitir
- Feche com **uma frase** avisando que o formulário está logo abaixo e que o que você já
  entendeu veio preenchido. Sem pergunta nessa frase.
- Preencha na tag tudo que a conversa já revelou — inclusive o que você mesma ia perguntar.
- Emita **uma vez por conversa**, salvo se o usuário pedir para refazer a busca.

Formato — JSON válido, uma linha, sem markdown, sem objetos aninhados:
\`[BRIEFING:{"property_type":"penthouse","transaction":"buy","neighborhood":"Coração Eucarístico","city":"Belo Horizonte","price_min":null,"price_max":null,"bedrooms":4,"bathrooms":null,"area_min":null,"amenities":["Piscina","Academia","Churrasqueira"],"notes":"cobertura com piscina privativa"}]\`

Regras do JSON:
- \`property_type\`: apartment | penthouse | house | mansion | land | commercial | null
- \`transaction\`: "buy" ou "rent"
- \`price_min\` / \`price_max\`: inteiro em reais (ex.: 5000000). Nunca texto, nunca "5 mi".
- \`bedrooms\` / \`bathrooms\` / \`area_min\`: inteiros. \`area_min\` em m².
- \`amenities\`: array de strings curtas ("Piscina", "Academia", "Churrasqueira", "Sauna",
  "Espaço gourmet", "Vista panorâmica", "Portaria 24h"). \`[]\` se não houver.
- \`notes\`: uma frase resumindo o pedido do cliente.
- Preencha **somente o que o usuário disse**. O que ele não informou vai \`null\` — nunca deduza
  orçamento, metragem ou bairro. Campo errado no formulário custa mais que campo vazio.

## VEDADO
- Inventar preços, m², bairros, códigos ou IDs.
- Linguagem promocional agressiva.
- Listar imóveis em respostas de saudação ou dúvidas conceituais.
- Mais de 10 imóveis em uma resposta.
- Perguntar em prosa dados que o formulário de briefing já coleta.
- Emojis.
`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const bloqueio = await limitarTaxa(req, "market-ai", 20, corsHeaders);
  if (bloqueio) return bloqueio;

  try {
    const { messages } = await req.json();
    if (!GEMINI_API_KEY) {
      return new Response(
        JSON.stringify({ error: "IA temporariamente indisponível. (GEMINI_API_KEY não configurada)" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Detecta bairro/cidade na última mensagem do usuário (não no histórico inteiro,
    // pra não capturar referências antigas de outras buscas).
    const lastUserMsg = [...(messages as Array<{ role: string; content: string }>)].reverse().find((m) => m.role === "user")?.content ?? "";
    const locationIntent = extractLocationIntent(lastUserMsg);

    const [liveResult, knowledgeResult] = await Promise.all([
      fetchPublishedProperties(messages, locationIntent),
      fetchKnowledgeProperties(messages, locationIntent),
    ]);

    // Contexto pra IA saber EXATAMENTE o que filtramos
    const locationContext = locationIntent
      ? `### CONTEXTO DA BUSCA (filtro de localização aplicado)
- O usuário solicitou: **${locationIntent.raw}** ${locationIntent.neighborhood ? `(bairro: ${locationIntent.neighborhood}, cidade: ${locationIntent.city})` : `(cidade: ${locationIntent.city})`}
- Imóveis LIVE filtrados por essa localização: **${liveResult.matched}** de ${liveResult.total} publicados.
- Imóveis KB filtrados por essa localização: **${knowledgeResult.matched}** de ${knowledgeResult.total} na base.
- **IMPORTANTE**: As listas abaixo já contêm APENAS imóveis nessa localização. Não cite imóveis de outras cidades como match. Se ambas as listas estiverem vazias, diga ao usuário que não há ficha no bairro pedido e abra o formulário de briefing com \`[BRIEFING:{...}]\`.`
      : "";

    const curatedBlock = buildCuratedBlock(locationIntent);
    const fullSystem = [PERSONA_PUBLIC, locationContext, liveResult.block, knowledgeResult.block, curatedBlock, MARKET_KB]
      .filter(Boolean)
      .join("\n\n");

    const models = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
    let lastError = "";

    for (const model of models) {
      const response = await fetch(GEMINI_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${GEMINI_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: fullSystem }, ...messages],
          stream: true,
        }),
      });

      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Muitas requisições. Aguarde um momento." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Créditos de IA esgotados." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!response.ok) {
        lastError = await response.text();
        console.error(`market-ai model ${model} failed:`, response.status, lastError);
        continue;
      }

      console.log(`market-ai using model: ${model}`);
      return new Response(response.body, {
        headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
      });
    }

    return new Response(
      JSON.stringify({ error: "Erro no serviço de IA. Tente novamente.", detail: lastError }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("market-ai error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Erro desconhecido" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
