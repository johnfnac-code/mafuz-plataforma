// Local heuristic property valuation engine.
// Uses neighborhood baselines + adjustments. No AI cost, instant response.

import { properties, type Property } from "@/data/properties";
import { isValidYear } from "@/lib/yearBuilt";

export interface ValuationInput {
  propertyType: string;            // apartment | house | penthouse | commercial | store | land
  neighborhood: string;            // free text (matches against location substring)
  city?: string;
  state?: string;                  // UF (ex.: MG)
  cep?: string;
  street?: string;                 // logradouro
  number?: string;                 // número
  area: number;                    // m²
  bedrooms: number;
  suites: number;
  bathrooms: number;
  parking: number;
  yearBuilt?: number;
  amenitiesCount?: number;         // 0-15
  condition?: "new" | "good" | "needs_renovation";
}

export interface ValuationResult {
  min: number;
  mid: number;
  max: number;
  pricePerM2: number;
  baseline: number;                // baseline price/m² used for the neighborhood
  comparables: Property[];
  confidence: "low" | "medium" | "high";
  rationale: string[];
}

// Baseline R$/m² apurado no banco para um recorte (bairro-na-cidade ou cidade).
// Calculado por fetchAreaBaseline (dbProperty.ts) e injetado no valuateProperty
// como fonte primária do preço.
export interface AreaBaseline {
  pricePerM2: number;
  sampleSize: number;              // nº de imóveis que embasaram a mediana
  scope: "neighborhood" | "city";
  label: string;                   // ex.: "Vila da Serra · Nova Lima"
}

// Default baselines (R$/m²) by neighborhood. Falls back to global average.
const DEFAULT_PRICE_PER_M2: Record<string, number> = {
  "vila da serra": 18000,
  "belvedere": 16000,
  "savassi": 14000,
  "lourdes": 13500,
  "funcionários": 12500,
  "alphaville": 14500,
  "vale dos cristais": 17000,
  "nova lima": 13000,
  "buritis": 8500,
  "sion": 11000,
  "mangabeiras": 15500,
  "santa lúcia": 13000,
};
// Baseline m\u00e9dio por cidade (R$/m\u00b2) \u2014 usado quando o bairro n\u00e3o tem baseline
// pr\u00f3prio nem compar\u00e1veis suficientes. Faz a cidade pesar de fato no c\u00e1lculo.
const CITY_PRICE_PER_M2: Record<string, number> = {
  "nova lima": 13000,
  "belo horizonte": 9000,
  "sao paulo": 12000,
  "rio de janeiro": 12500,
  "florianopolis": 11000,
  "balneario camboriu": 14000,
  "brasilia": 9500,
  "curitiba": 8500,
  "vitoria": 9000,
  "salvador": 7500,
};
const GLOBAL_AVG = 11000;

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// Resolve o baseline R$/m\u00b2 e descreve a fonte usada (para o "como chegamos").
// Ordem de prioridade: bairro conhecido \u2192 compar\u00e1veis do bairro \u2192 cidade \u2192 m\u00e9dia geral.
function neighborhoodBaseline(
  neighborhood: string,
  city: string | undefined,
  fallbackProps: Property[],
): { value: number; source: string } {
  const key = norm(neighborhood);
  // Direct match in defaults
  if (key) {
    for (const k of Object.keys(DEFAULT_PRICE_PER_M2)) {
      if (key.includes(norm(k))) return { value: DEFAULT_PRICE_PER_M2[k], source: `bairro ${neighborhood}` };
    }
    // Average from comparable properties of same neighborhood
    const matched = fallbackProps.filter((p) => norm(p.location).includes(key));
    if (matched.length >= 2) {
      const valid = matched.filter((p) => p.area > 0 && p.priceValue > 0);
      if (valid.length) {
        return {
          value: valid.reduce((s, p) => s + p.priceValue / p.area, 0) / valid.length,
          source: `${valid.length} im\u00f3veis do bairro`,
        };
      }
    }
  }
  // City-level fallback
  const ck = norm(city || "");
  if (ck) {
    for (const k of Object.keys(CITY_PRICE_PER_M2)) {
      if (ck.includes(norm(k))) return { value: CITY_PRICE_PER_M2[k], source: `cidade ${city}` };
    }
  }
  return { value: GLOBAL_AVG, source: "m\u00e9dia geral de mercado" };
}

export function valuateProperty(input: ValuationInput, dbBaseline?: AreaBaseline | null): ValuationResult {
  const rationale: string[] = [];

  // Fonte do baseline R$/m², em cascata:
  //   1) mediana real do bairro-na-cidade (banco)  → mais confiável
  //   2) mediana real da cidade (banco)
  //   3) baseline estático de bairro / cidade (neighborhoodBaseline)
  let baseline: number;
  // Confiança derivada da força dos dados (sobrescreve a de comparáveis estáticos quando há dado real).
  let dataConfidence: ValuationResult["confidence"] | null = null;
  if (dbBaseline && dbBaseline.pricePerM2 > 0) {
    baseline = dbBaseline.pricePerM2;
    if (dbBaseline.scope === "neighborhood") {
      rationale.push(
        `Baseline (mediana de ${dbBaseline.sampleSize} imóveis em ${dbBaseline.label}): R$ ${baseline.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}/m²`,
      );
      dataConfidence = dbBaseline.sampleSize >= 5 ? "high" : "medium";
    } else {
      rationale.push(
        `Baseline (mediana de ${dbBaseline.sampleSize} imóveis em ${dbBaseline.label}): R$ ${baseline.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}/m²`,
      );
      dataConfidence = "medium";
    }
  } else {
    const base = neighborhoodBaseline(input.neighborhood, input.city, properties);
    baseline = base.value;
    rationale.push(
      `Baseline (${base.source}): R$ ${baseline.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}/m²`,
    );
  }
  // Endereço completo informado → registra no laudo e melhora o casamento de comparáveis.
  const addrBits = [
    input.street && input.number ? `${input.street}, ${input.number}` : input.street,
    input.neighborhood,
    input.city && input.state ? `${input.city}/${input.state}` : input.city,
    input.cep ? `CEP ${input.cep}` : undefined,
  ].filter(Boolean);
  if (addrBits.length) rationale.push(`Localização: ${addrBits.join(" · ")}`);

  // Ajuste por tipo, sobre o R$/m² do bairro (que é majoritariamente
  // residencial). Heurística, não tabela de mercado — vale calibrar com dados
  // reais quando houver volume por tipo.
  //
  // `store` (loja de rua) fica entre o residencial e a sala comercial: o ponto
  // térreo com vitrine é mais disputado que andar de escritório, sem alcançar
  // o m² do alto padrão residencial do mesmo bairro.
  const typeMul =
    input.propertyType === "penthouse" ? 1.18
    : input.propertyType === "house" ? 1.05
    : input.propertyType === "store" ? 0.98
    : input.propertyType === "commercial" ? 0.92
    : input.propertyType === "land" ? 0.55
    : 1.0;
  if (typeMul !== 1) rationale.push(`Tipo: ajuste de ${(typeMul - 1) * 100 > 0 ? "+" : ""}${Math.round((typeMul - 1) * 100)}%`);

  // Bedroom / suite premium
  const bedroomMul = 1 + Math.min(input.bedrooms, 5) * 0.015 + Math.min(input.suites, 4) * 0.025;

  // Parking premium (each spot ~ +1.5%)
  const parkingMul = 1 + Math.min(input.parking, 5) * 0.015;

  // Age adjustment
  //
  // O ano chega de três lugares — campo da calculadora, `?year=` da URL e o
  // prefill de anúncio — e só o campo é validado. Ano fora da faixa plausível
  // é ignorado em vez de virar idade negativa ou de centenas de anos, que
  // saía como um ajuste de -15% travado com uma justificativa absurda no
  // rationale ("Idade 794 anos").
  let ageMul = 1;
  if (input.yearBuilt && isValidYear(input.yearBuilt)) {
    const age = new Date().getFullYear() - input.yearBuilt;
    if (age <= 5) ageMul = 1.08;
    else if (age <= 15) ageMul = 1.0;
    else if (age <= 30) ageMul = 0.92;
    else ageMul = 0.85;
    rationale.push(`Idade ${age} anos: ajuste ${((ageMul - 1) * 100).toFixed(0)}%`);
  }

  // Amenities
  const amenMul = 1 + Math.min(input.amenitiesCount ?? 0, 15) * 0.008;

  // Condition
  const condMul =
    input.condition === "new" ? 1.07
    : input.condition === "needs_renovation" ? 0.85
    : 1.0;

  const pricePerM2 =
    baseline * typeMul * bedroomMul * parkingMul * ageMul * amenMul * condMul;
  const mid = Math.round(pricePerM2 * Math.max(input.area, 1));
  const min = Math.round(mid * 0.92);
  const max = Math.round(mid * 1.10);

  // Comparables: same neighborhood substring + ±25% area
  const key = norm(input.neighborhood);
  const minA = input.area * 0.75;
  const maxA = input.area * 1.25;
  const comparables = properties
    .filter((p) => p.priceValue > 0)
    .filter((p) => norm(p.location).includes(key) || (norm(p.location).split(",")[0] === key))
    .filter((p) => p.area >= minA && p.area <= maxA)
    .sort((a, b) => Math.abs(a.area - input.area) - Math.abs(b.area - input.area))
    .slice(0, 6);

  const comparablesConfidence: ValuationResult["confidence"] =
    comparables.length >= 4 ? "high" : comparables.length >= 2 ? "medium" : "low";
  // Fica com a maior confiança entre o dado real (baseline do banco) e os comparáveis estáticos.
  const rank = { low: 0, medium: 1, high: 2 } as const;
  const confidence: ValuationResult["confidence"] =
    dataConfidence && rank[dataConfidence] >= rank[comparablesConfidence]
      ? dataConfidence
      : comparablesConfidence;

  return {
    min, mid, max, pricePerM2: Math.round(pricePerM2),
    baseline: Math.round(baseline),
    comparables, confidence, rationale,
  };
}

export const formatBRL = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });