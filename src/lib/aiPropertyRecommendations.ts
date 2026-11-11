import { getPropertyById, properties, type Property } from "@/data/properties";
import { isUuid } from "@/lib/dbProperty";

const EXPLICIT_ID_RE = /\[ID:([a-z0-9-]+)\]/gi;
// Captura ID + opcional "(NN% match)" logo após. Permite espaço, parênteses e variações.
const ID_WITH_PERCENT_RE = /\[ID:([a-z0-9-]+)\](?:\s*\(\s*(\d{1,3})\s*%\s*match\s*\))?/gi;
const PROPERTY_INTENT_RE = /\b(imovel|imoveis|casa|casas|apartamento|apartamentos|cobertura|coberturas|mansao|mansoes|suite|suites|quarto|quartos|vaga|vagas|condominio|bairro|comprar|compra|venda|alugar|aluguel|locacao|investir|lagoa|vista|alphaville|nova lima|mangabeiras|belvedere)\b/i;

const STOPWORDS = new Set([
  "para", "com", "sem", "uma", "umas", "uns", "por", "dos", "das", "que", "nos", "nas", "del",
  "rey", "alto", "padrao", "venda", "nova", "lima", "belo", "horizonte", "sobre", "mais", "muito",
  "essa", "esse", "isso", "como", "qual", "quais", "onde", "pela", "pelas", "pelo", "pelos",
]);

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const tokenize = (value: string) =>
  normalize(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));

const propertyIndex = properties.map((property) => {
  const searchableText = [
    property.id,
    property.title,
    property.location,
    property.city,
    property.state,
    property.address,
    property.type,
    property.tag || "",
    property.condoName || "",
    property.description,
    ...property.features,
    ...property.highlights,
    ...(property.amenities || []).map((item) => item.label),
    ...(property.condoInfrastructure || []).map((item) => item.label),
  ].join(" ");

  return {
    property,
    normalized: normalize(searchableText),
    tokens: Array.from(new Set(tokenize(searchableText))),
  };
});

const resolvePropertyId = (candidate: string) => {
  if (candidate.startsWith("kb-")) return candidate;
  if (isUuid(candidate)) return candidate; // UUIDs do Supabase são válidos (dados buscados sob demanda)
  if (getPropertyById(candidate)) return candidate;

  const words = tokenize(candidate);
  if (words.length === 0) return null;

  // Fuzzy match contra IDs do estático (slug-based). Score mínimo elevado
  // pra evitar matches espúrios em UUIDs ou strings curtas.
  const scored = propertyIndex
    .map(({ property, normalized, tokens }) => {
      let score = 0;
      for (const word of words) {
        if (property.id.includes(word)) score += 6;
        if (normalized.includes(word)) score += 2;
        if (tokens.includes(word)) score += 3;
      }
      return { id: property.id, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.score >= 6 ? scored[0].id : null;
};

// Off-market = entrada gerada a partir da lista de CONDOMINIUMS (sem ficha pública,
// sem fotos, sem specs reais). Identificável por ID com prefixo kb- ou priceValue=0.
const isOffMarketProperty = (property: Property | undefined): boolean => {
  if (!property) return false;
  if (property.id.startsWith("kb-")) return true;
  if (property.priceValue === 0) return true;
  return false;
};

export const stripPropertyIds = (content: string) =>
  content
    .replace(ID_WITH_PERCENT_RE, "")
    .replace(EXPLICIT_ID_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim();

interface IdWithMatch {
  id: string;
  modelMatch?: number; // % escrito pelo modelo (ex.: 95)
}

const extractIdsWithMatch = (content: string): IdWithMatch[] => {
  const found: IdWithMatch[] = [];
  const seen = new Set<string>();
  for (const m of content.matchAll(ID_WITH_PERCENT_RE)) {
    const raw = m[1];
    const resolved = resolvePropertyId(raw);
    if (!resolved || seen.has(resolved)) continue;
    seen.add(resolved);
    const pct = m[2] ? Math.min(100, Math.max(1, Number(m[2]))) : undefined;
    found.push({ id: resolved, modelMatch: pct });
  }
  return found;
};

export const extractPropertyIds = (content: string) => extractIdsWithMatch(content).map((x) => x.id);

export const getRecommendedPropertyIds = ({
  assistantContent,
  userContent = "",
  limit = 3,
}: {
  assistantContent: string;
  userContent?: string;
  limit?: number;
}) => {
  return getRankedRecommendations({ assistantContent, userContent, limit }).map((r) => r.id);
};

export interface RankedRecommendation {
  id: string;
  score: number;
  matchPercent: number; // 0-100
  tier: "live" | "offmarket";
}

export const hasPropertySearchIntent = (content: string) => PROPERTY_INTENT_RE.test(normalize(content));

/**
 * Retorna recomendações ranqueadas COM specs reais (tier=live).
 * Off-market entries são filtradas — use getOffMarketSuggestions para essas.
 *
 * REGRA: confia 100% nos IDs que o modelo emitiu. Não faz busca livre por tokens
 * como fallback (essa busca cega era a causa de mostrar imóveis aleatórios fora
 * do critério da query). Se o modelo não emitiu IDs, retorna []; UI usa o
 * card 24h pra capturar lead.
 *
 * Match %: preferência pelo % escrito pelo modelo. Fallback: score local 60-99.
 */
export const getRankedRecommendations = ({
  assistantContent,
  userContent = "",
  limit = 9,
}: {
  assistantContent: string;
  userContent?: string;
  limit?: number;
}): RankedRecommendation[] => {
  const explicit = extractIdsWithMatch(assistantContent);
  if (explicit.length === 0) return [];

  const liveOnly = explicit.filter((x) => !isOffMarketProperty(getPropertyById(x.id)));
  const ranked = liveOnly.map((x) => ({
    id: x.id,
    modelMatch: x.modelMatch,
    score: scoreAgainstQuery(x.id, userContent),
  }));
  return finalizeRanking(ranked, limit);
};

/**
 * Off-market: itens citados pelo modelo cujo ID resolve para uma entrada sem specs.
 * Renderizados em seção separada, sem % match, ordem alfabética por título.
 */
export interface OffMarketSuggestion {
  id: string;
  title: string;
}

export const getOffMarketSuggestions = (assistantContent: string, limit = 8): OffMarketSuggestion[] => {
  const explicit = extractIdsWithMatch(assistantContent);
  const items: OffMarketSuggestion[] = [];
  for (const x of explicit) {
    const prop = getPropertyById(x.id);
    if (isOffMarketProperty(prop)) {
      items.push({ id: x.id, title: prop?.title ?? x.id });
    }
  }
  items.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
  return items.slice(0, limit);
};

const scoreAgainstQuery = (propertyId: string, userQuery: string): number => {
  const entry = propertyIndex.find((p) => p.property.id === propertyId);
  if (!entry) return 0;
  const words = tokenize(userQuery);
  let score = 5; // base for explicit recommendation
  for (const word of words) {
    if (entry.property.id.includes(word)) score += 6;
    if (entry.tokens.includes(word)) score += 3;
    if (entry.normalized.includes(word)) score += 1;
  }
  return score;
};

const finalizeRanking = (
  items: { id: string; score: number; modelMatch?: number }[],
  limit: number
): RankedRecommendation[] => {
  if (items.length === 0) return [];
  const max = Math.max(...items.map((i) => i.score), 1);
  return items
    .sort((a, b) => {
      // Quando o modelo deu %, ordena por ele (decrescente). Senão, por score local.
      const aPct = a.modelMatch ?? -1;
      const bPct = b.modelMatch ?? -1;
      if (aPct !== bPct) return bPct - aPct;
      return b.score - a.score;
    })
    .slice(0, limit)
    .map((i) => ({
      id: i.id,
      score: i.score,
      // Prioriza % do modelo. Fallback: normaliza score local pra 60-99.
      matchPercent:
        i.modelMatch !== undefined
          ? Math.min(99, Math.max(1, i.modelMatch))
          : Math.min(99, Math.max(55, Math.round(60 + (i.score / max) * 39))),
      tier: "live" as const,
    }));
};

/**
 * Retorna o imóvel mais próximo (apenas LIVE) quando não há match alto.
 * Usado pelo card "Find in 24h" para mostrar uma alternativa.
 */
export const getClosestProperty = (userContent: string): RankedRecommendation | null => {
  if (!userContent.trim()) return null;
  const ranked = getRankedRecommendations({ assistantContent: "", userContent, limit: 1 });
  return ranked[0] || null;
};
