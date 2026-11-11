// Import só de tipo: propertyValuation carrega o dataset estático de imóveis e
// /anunciar não tem por que arrastar isso para o bundle.
import type { ValuationInput, ValuationResult } from "@/lib/propertyValuation";

export const formatPriceBRL = (n: number): string =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/* Ponte entre a Calculadora e /anunciar.
 *
 * Quem termina a avaliação já descreveu o imóvel inteiro (localização, área,
 * composição, diferenciais). Pedir tudo de novo no formulário de anúncio é a
 * mesma conversa duas vezes — então carregamos o que já foi respondido e
 * deixamos para o usuário só o que a calculadora não pergunta: contato, fotos
 * e a revisão final.
 *
 * O rascunho vai em sessionStorage além do state da rota porque /anunciar exige
 * login: o anônimo é mandado para /login?redirect=/anunciar e o state da
 * navegação se perde no caminho. */

const STORAGE_KEY = "ws:listing-prefill";
/** Depois disso o rascunho vira ruído — a pessoa voltou para anunciar outra coisa. */
const TTL_MS = 2 * 60 * 60 * 1000;

/** Subconjunto do formulário de /anunciar que a calculadora consegue responder. */
export interface ListingPrefill {
  cep?: string;
  address?: string;
  number?: string;
  city?: string;
  neighborhood?: string;
  propertyType?: string;
  area?: string;
  bedrooms?: string;
  suites?: string;
  bathrooms?: string;
  parking?: string;
  price?: string;
  amenities?: string[];
  /** Mediana da estimativa — a origem do preço sugerido, mostrada no formulário. */
  estimatedPrice?: number;
  savedAt?: number;
}

/** Tipos da calculadora → <option> do select de /anunciar.
 *  "commercial" fica de fora de propósito: lá é um guarda-chuva (Sala, Loja,
 *  Prédio, Andar Corporativo…) e chutar um deles seria pior do que deixar o
 *  usuário marcar o tipo certo. */
// Só entram os tipos com equivalente exato no select de /anunciar. "commercial"
// fica de fora de propósito: lá o comercial se divide em Sala, Andar
// Corporativo, Prédio e Loja, e escolher um por conta própria acertaria por
// acaso — melhor o campo abrir vazio para a pessoa marcar o certo.
const TYPE_TO_LISTING_OPTION: Record<string, string> = {
  apartment: "Apartamento",
  house: "Casa",
  penthouse: "Cobertura",
  store: "Loja",
  land: "Terreno",
};

/** Os selects de /anunciar terminam em "6+"/"5+"; um número acima do último
 *  <option> não casaria com nenhum e o campo apareceria vazio. */
const toSelectValue = (n: number | undefined, min: number, max: number, overflow: string): string => {
  if (typeof n !== "number" || !Number.isFinite(n) || n < min) return "";
  return n > max ? overflow : String(n);
};

export function buildListingPrefill(
  input: ValuationInput,
  amenities: string[],
  valuation: ValuationResult | null
): ListingPrefill {
  return {
    cep: input.cep || "",
    address: input.street || "",
    number: input.number || "",
    city: input.city || "",
    neighborhood: input.neighborhood || "",
    propertyType: TYPE_TO_LISTING_OPTION[input.propertyType] || "",
    area: input.area > 0 ? String(input.area) : "",
    bedrooms: toSelectValue(input.bedrooms, 1, 5, "6+"),
    suites: toSelectValue(input.suites, 0, 5, "6+"),
    bathrooms: toSelectValue(input.bathrooms, 1, 5, "6+"),
    parking: toSelectValue(input.parking, 0, 4, "5+"),
    // Sugestão, não veredito: o campo continua editável no formulário.
    price: valuation ? formatPriceBRL(valuation.mid) : "",
    estimatedPrice: valuation?.mid,
    amenities: [...amenities],
  };
}

export function saveListingPrefill(prefill: ListingPrefill): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prefill, savedAt: Date.now() }));
  } catch {
    // navegação privada / storage cheio: o state da rota ainda cobre o caminho direto
  }
}

export function readListingPrefill(): ListingPrefill | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ListingPrefill;
    if (!parsed?.savedAt || Date.now() - parsed.savedAt > TTL_MS) {
      clearListingPrefill();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearListingPrefill(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // idem
  }
}

/** Ignora rascunhos vazios (ex.: calculadora aberta e abandonada no primeiro passo). */
export function hasPrefillContent(prefill: ListingPrefill | null): prefill is ListingPrefill {
  if (!prefill) return false;
  return Boolean(
    prefill.city || prefill.neighborhood || prefill.address || prefill.area ||
    prefill.price || (prefill.amenities?.length ?? 0) > 0
  );
}
