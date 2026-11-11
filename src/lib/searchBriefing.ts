// Briefing de busca personalizada — contrato entre a IA e o formulário do chat.
//
// Quando o usuário aceita a busca personalizada, a market-ai emite a tag
// [BRIEFING:{...}] no fim da resposta. O cliente faz o parse, completa o que o
// modelo deixou vazio com extração heurística da própria conversa e renderiza o
// formulário já preenchido.
//
// Mesma filosofia do contrato [ID:slug] em aiPropertyRecommendations.ts: o
// modelo escreve uma tag, o TypeScript vira UI. A heurística existe porque o
// modelo às vezes omite um campo que o usuário disse com todas as letras — ela
// preenche a lacuna, nunca sobrescreve o que o modelo afirmou.

export type TransactionType = "buy" | "rent";

export interface SearchBriefing {
  /** apartment | penthouse | house | mansion | land | commercial | "" */
  propertyType: string;
  transaction: TransactionType;
  neighborhood: string;
  city: string;
  priceMin: number | null;
  priceMax: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  /** Metragem mínima desejada, em m². */
  areaMin: number | null;
  amenities: string[];
  notes: string;
}

export const EMPTY_BRIEFING: SearchBriefing = {
  propertyType: "",
  transaction: "buy",
  neighborhood: "",
  city: "",
  priceMin: null,
  priceMax: null,
  bedrooms: null,
  bathrooms: null,
  areaMin: null,
  amenities: [],
  notes: "",
};

export const PROPERTY_TYPES: { value: string; label: string }[] = [
  { value: "apartment", label: "Apartamento" },
  { value: "penthouse", label: "Cobertura" },
  { value: "house", label: "Casa" },
  { value: "mansion", label: "Mansão" },
  { value: "land", label: "Terreno" },
  { value: "commercial", label: "Comercial" },
];

export const PROPERTY_TYPE_LABEL: Record<string, string> = Object.fromEntries(
  PROPERTY_TYPES.map((t) => [t.value, t.label]),
);

/** Vocabulário alinhado aos `amenities.label` do catálogo (src/data/properties.ts). */
export const AMENITY_OPTIONS = [
  "Piscina",
  "Academia",
  "Churrasqueira",
  "Espaço gourmet",
  "Varanda gourmet",
  "Sauna",
  "Salão de festas",
  "Playground",
  "Quadra poliesportiva",
  "Vista panorâmica",
  "Jardim",
  "Closet",
  "Portaria 24h",
  "Elevador privativo",
];

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ---------------------------------------------------------------------------
// Tag emitida pelo modelo
// ---------------------------------------------------------------------------

// O JSON do briefing não tem objetos aninhados (só escalares + array de
// strings), então `[^{}]*` é suficiente e evita casar chaves desbalanceadas de
// uma resposta ainda em streaming.
const BRIEFING_TAG_RE = /\[BRIEFING(?::\s*(\{[^{}]*\}))?\s*\]/i;
const BRIEFING_TAG_RE_G = new RegExp(BRIEFING_TAG_RE.source, "gi");

export const hasBriefingTag = (content: string) => BRIEFING_TAG_RE.test(content);

/** Remove a tag do texto renderizado — o usuário nunca vê o JSON. */
export const stripBriefingTag = (content: string) =>
  content.replace(BRIEFING_TAG_RE_G, "").replace(/\s{2,}/g, " ").trim();

const toNumber = (raw: unknown): number | null => {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[^\d.,]/g, "");
  if (!cleaned) return null;
  const dots = (cleaned.match(/\./g) || []).length;
  const commas = (cleaned.match(/,/g) || []).length;
  // "1,5" → decimal. "5.000.000" / "1,500,000" → separador de milhar.
  const normalized =
    commas === 1 && dots === 0 ? cleaned.replace(",", ".") : cleaned.replace(/[.,]/g, "");
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const toInt = (raw: unknown): number | null => {
  const n = toNumber(raw);
  return n === null ? null : Math.round(n);
};

const canonicalAmenity = (raw: string): string => {
  const n = normalize(raw.trim());
  if (!n) return "";
  const known = AMENITY_OPTIONS.find((opt) => normalize(opt) === n);
  if (known) return known;
  const byPattern = AMENITY_PATTERNS.find(([re]) => re.test(n));
  if (byPattern) return byPattern[1];
  // Diferencial fora do vocabulário: preserva o texto do usuário.
  return raw.trim();
};

/**
 * Lê a tag emitida pelo modelo. Retorna apenas os campos que ele realmente
 * preencheu — o merge com a heurística acontece em `buildBriefing`.
 */
export const parseBriefingTag = (content: string): Partial<SearchBriefing> | null => {
  const match = content.match(BRIEFING_TAG_RE);
  if (!match) return null;
  if (!match[1]) return {}; // [BRIEFING] sem payload — abre o form só com heurística

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(match[1]);
  } catch {
    return {}; // JSON malformado não derruba o formulário
  }

  const out: Partial<SearchBriefing> = {};
  const type = typeof raw.property_type === "string" ? raw.property_type.trim() : "";
  if (type && PROPERTY_TYPE_LABEL[type]) out.propertyType = type;
  if (raw.transaction === "rent" || raw.transaction === "buy") out.transaction = raw.transaction;
  if (typeof raw.neighborhood === "string" && raw.neighborhood.trim()) {
    out.neighborhood = raw.neighborhood.trim();
  }
  if (typeof raw.city === "string" && raw.city.trim()) out.city = raw.city.trim();

  const priceMin = toInt(raw.price_min);
  const priceMax = toInt(raw.price_max);
  if (priceMin !== null) out.priceMin = priceMin;
  if (priceMax !== null) out.priceMax = priceMax;

  const bedrooms = toInt(raw.bedrooms);
  const bathrooms = toInt(raw.bathrooms);
  const areaMin = toInt(raw.area_min);
  if (bedrooms !== null) out.bedrooms = bedrooms;
  if (bathrooms !== null) out.bathrooms = bathrooms;
  if (areaMin !== null) out.areaMin = areaMin;

  if (Array.isArray(raw.amenities)) {
    const list = raw.amenities
      .filter((a): a is string => typeof a === "string")
      .map(canonicalAmenity)
      .filter(Boolean);
    if (list.length) out.amenities = Array.from(new Set(list));
  }

  if (typeof raw.notes === "string" && raw.notes.trim()) out.notes = raw.notes.trim();

  return out;
};

// ---------------------------------------------------------------------------
// Extração heurística da conversa (rede de segurança)
// ---------------------------------------------------------------------------

// Ordem importa: "cobertura" antes de "apartamento", senão "apartamento na
// cobertura" cai no tipo errado.
const PROPERTY_TYPE_PATTERNS: [RegExp, string][] = [
  [/\bcoberturas?\b/, "penthouse"],
  [/\bmans(ao|oes)\b/, "mansion"],
  [/\b(apartamentos?|aptos?|apto|flats?)\b/, "apartment"],
  [/\b(casas?|sobrados?)\b/, "house"],
  [/\b(terrenos?|lotes?)\b/, "land"],
  [/\b(comercial|salas?|lojas?|galp(ao|oes))\b/, "commercial"],
];

const AMENITY_PATTERNS: [RegExp, string][] = [
  [/piscina/, "Piscina"],
  [/academia|fitness/, "Academia"],
  [/churrasqueira|churrasco/, "Churrasqueira"],
  [/espaco gourmet/, "Espaço gourmet"],
  [/varanda gourmet/, "Varanda gourmet"],
  [/sauna/, "Sauna"],
  [/salao de festas/, "Salão de festas"],
  [/playground/, "Playground"],
  [/quadra/, "Quadra poliesportiva"],
  [/vista (panoramica|livre|definitiva)/, "Vista panorâmica"],
  [/jardim privativo|jardim proprio/, "Jardim"],
  [/closet/, "Closet"],
  [/portaria|seguranca 24/, "Portaria 24h"],
  [/elevador privativo/, "Elevador privativo"],
];

// Espelha o LOCATION_INDEX da edge function market-ai, acrescido dos bairros que
// aparecem no catálogo. Só cobre a região de operação — bairro fora da lista o
// modelo entrega pela tag.
const KNOWN_NEIGHBORHOODS: { label: string; city: string }[] = [
  { label: "Coração Eucarístico", city: "Belo Horizonte" },
  { label: "Mangabeiras", city: "Belo Horizonte" },
  { label: "Belvedere", city: "Belo Horizonte" },
  { label: "Savassi", city: "Belo Horizonte" },
  { label: "Lourdes", city: "Belo Horizonte" },
  { label: "Santo Agostinho", city: "Belo Horizonte" },
  { label: "Funcionários", city: "Belo Horizonte" },
  { label: "Gutierrez", city: "Belo Horizonte" },
  { label: "Luxemburgo", city: "Belo Horizonte" },
  { label: "Cidade Jardim", city: "Belo Horizonte" },
  { label: "Santa Lúcia", city: "Belo Horizonte" },
  { label: "Anchieta", city: "Belo Horizonte" },
  { label: "Sion", city: "Belo Horizonte" },
  { label: "Buritis", city: "Belo Horizonte" },
  { label: "Serra", city: "Belo Horizonte" },
  { label: "Vila da Serra", city: "Nova Lima" },
  { label: "Vale dos Cristais", city: "Nova Lima" },
  { label: "Vale do Sereno", city: "Nova Lima" },
  { label: "Vila del Rey", city: "Nova Lima" },
  { label: "Vila Castela", city: "Nova Lima" },
  { label: "Alphaville", city: "Nova Lima" },
  { label: "Lagoa dos Ingleses", city: "Nova Lima" },
  { label: "Condados da Lagoa", city: "Lagoa Santa" },
];

// Ordem da alternância importa: regex é guloso da esquerda para a direita, e
// "mi" casaria o prefixo de "mil" — R$ 950 mil viraria R$ 950 milhões.
const PRICE_SUFFIX = "(milhoes|milhao|mil|mi|k)?";
const PRICE_MAX_RE = new RegExp(
  `(?:ate|maximo|no maximo|orcamento|budget)\\s*(?:de\\s*)?r?\\$?\\s*([\\d.,]+)\\s*${PRICE_SUFFIX}`,
);
const PRICE_MIN_RE = new RegExp(
  `(?:a partir de|acima de|minimo|entre)\\s*(?:de\\s*)?r?\\$?\\s*([\\d.,]+)\\s*${PRICE_SUFFIX}`,
);
const PRICE_ANY_RE = new RegExp(`r\\$\\s*([\\d.,]+)\\s*${PRICE_SUFFIX}`);

const scaleFor = (suffix?: string): number => {
  if (!suffix) return 1;
  if (suffix === "mil" || suffix === "k") return 1_000;
  if (suffix.startsWith("mi")) return 1_000_000; // mi, milhao, milhoes
  return 1;
};

const priceFrom = (match: RegExpMatchArray | null): number | null => {
  if (!match) return null;
  const base = toNumber(match[1]);
  if (base === null) return null;
  const value = Math.round(base * scaleFor(match[2]));
  // Sem sufixo, número pequeno é quantidade (quartos, vagas), não preço.
  if (!match[2] && value < 1000) return null;
  return value;
};

/** Extrai o que der de UMA mensagem do usuário. Campos ausentes ficam de fora. */
const extractFromText = (text: string): Partial<SearchBriefing> => {
  const n = normalize(text);
  const out: Partial<SearchBriefing> = {};

  const type = PROPERTY_TYPE_PATTERNS.find(([re]) => re.test(n));
  if (type) out.propertyType = type[1];

  if (/\b(alugar|aluguel|locacao|locar|mensal)\b/.test(n)) out.transaction = "rent";
  else if (/\b(comprar|compra|venda|adquirir|investir)\b/.test(n)) out.transaction = "buy";

  const bedrooms = toInt(n.match(/(\d+)\s*(?:quartos?|dormitorios?|suites?)/)?.[1]);
  if (bedrooms !== null) out.bedrooms = bedrooms;

  const bathrooms = toInt(n.match(/(\d+)\s*(?:banheiros?|lavabos?)/)?.[1]);
  if (bathrooms !== null) out.bathrooms = bathrooms;

  const area = toInt(n.match(/(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros quadrados|metros)/)?.[1]);
  if (area !== null) out.areaMin = area;

  const priceMax = priceFrom(n.match(PRICE_MAX_RE)) ?? priceFrom(n.match(PRICE_ANY_RE));
  if (priceMax !== null) out.priceMax = priceMax;
  const priceMin = priceFrom(n.match(PRICE_MIN_RE));
  if (priceMin !== null) out.priceMin = priceMin;

  const hood = KNOWN_NEIGHBORHOODS.find((h) => n.includes(normalize(h.label)));
  if (hood) {
    out.neighborhood = hood.label;
    out.city = hood.city;
  }

  const amenities = AMENITY_PATTERNS.filter(([re]) => re.test(n)).map(([, label]) => label);
  if (amenities.length) out.amenities = amenities;

  return out;
};

const isFilled = (value: unknown) =>
  value !== null && value !== undefined && value !== "" &&
  !(Array.isArray(value) && value.length === 0);

/** Aplica `patch` sobre `base`, ignorando campos vazios. Diferenciais acumulam. */
const applyPatch = (base: SearchBriefing, patch: Partial<SearchBriefing>): SearchBriefing => {
  const merged: SearchBriefing = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (!isFilled(value)) continue;
    if (key === "amenities") {
      merged.amenities = Array.from(new Set([...merged.amenities, ...(value as string[])]));
      continue;
    }
    Object.assign(merged, { [key]: value });
  }
  return merged;
};

/**
 * Monta o briefing final da conversa.
 *
 * Precedência: heurística das mensagens do usuário (da mais antiga para a mais
 * recente, então "ah, esqueci de informar..." sobrescreve) e, por cima, o que o
 * modelo afirmou na tag — ele enxerga o contexto inteiro e desempata.
 */
export const buildBriefing = (
  messages: { role: string; content: string }[],
  fromTag: Partial<SearchBriefing> | null,
): SearchBriefing => {
  let briefing = { ...EMPTY_BRIEFING };
  for (const message of messages) {
    if (message.role !== "user" || !message.content) continue;
    briefing = applyPatch(briefing, extractFromText(message.content));
  }
  if (fromTag) briefing = applyPatch(briefing, fromTag);

  if (!briefing.notes) {
    const lastUser = [...messages].reverse().find((m) => m.role === "user" && m.content?.trim());
    briefing.notes = lastUser?.content.trim().slice(0, 400) ?? "";
  }
  return briefing;
};

// ---------------------------------------------------------------------------
// Serialização para o CRM
// ---------------------------------------------------------------------------

export const formatBriefingPrice = (value: number | null): string => {
  if (value === null) return "";
  if (value >= 1_000_000) {
    return `R$ ${(value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`;
  }
  return `R$ ${value.toLocaleString("pt-BR")}`;
};

const priceRange = (b: SearchBriefing): string => {
  const min = formatBriefingPrice(b.priceMin);
  const max = formatBriefingPrice(b.priceMax);
  if (min && max) return `${min} a ${max}`;
  if (max) return `até ${max}`;
  if (min) return `a partir de ${min}`;
  return "";
};

/** Texto que vai para `agency_leads.notes` — é o que o time lê no Kanban. */
export const buildBriefingNotes = (b: SearchBriefing): string => {
  const lines: string[] = ["[Briefing IA · busca personalizada]"];
  lines.push(`Operação: ${b.transaction === "rent" ? "Locação" : "Compra"}`);
  if (b.propertyType) lines.push(`Tipo: ${PROPERTY_TYPE_LABEL[b.propertyType] ?? b.propertyType}`);
  const where = [b.neighborhood, b.city].filter(Boolean).join(" · ");
  if (where) lines.push(`Local: ${where}`);
  const range = priceRange(b);
  if (range) lines.push(`Faixa: ${range}`);
  const specs = [
    b.bedrooms ? `${b.bedrooms} quartos` : "",
    b.bathrooms ? `${b.bathrooms} banheiros` : "",
    b.areaMin ? `${b.areaMin}m² mín.` : "",
  ].filter(Boolean);
  if (specs.length) lines.push(`Specs: ${specs.join(" · ")}`);
  if (b.amenities.length) lines.push(`Diferenciais: ${b.amenities.join(", ")}`);
  if (b.notes) lines.push(`Obs.: ${b.notes}`);
  return lines.join("\n");
};

/** Resumo de uma linha, para `property_interest` (campo curto do CRM). */
export const buildBriefingSummary = (b: SearchBriefing): string => {
  const parts = [
    b.propertyType ? PROPERTY_TYPE_LABEL[b.propertyType] ?? b.propertyType : "Imóvel",
    b.bedrooms ? `${b.bedrooms}q` : "",
    b.neighborhood || b.city,
    priceRange(b),
  ].filter(Boolean);
  return parts.join(" · ").slice(0, 200);
};
