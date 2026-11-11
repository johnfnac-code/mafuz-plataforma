// Contrato único de filtros de imóveis — usado pelo Marketplace, HeroSection e MapSearch.
// O shape espelha exatamente o que `fetchPublishedProperties` aceita,
// para que qualquer tela possa disparar a mesma busca server-side sem tradução.

import type { PublishedListFilters } from "@/lib/dbProperty";

export type Purpose = "all" | "sale" | "rent";

export type SortKey =
  | "relevance"
  | "price-asc"
  | "price-desc"
  | "area-desc"
  | "wsi-desc";

export interface UnifiedFilters {
  search: string;
  purpose: Purpose;
  type: string;          // 'all' | property_type value (apartamento, casa, ...)
  neighborhood: string;  // 'all' | nome exato do bairro
  bedrooms: number;      // 0 = qualquer, N = N+
  bathrooms: number;     // 0 = qualquer, N = N+
  priceRange: [number, number];
  areaRange: [number, number];
  sort: SortKey;
}

export const PRICE_MIN = 0;
export const PRICE_MAX = 15_000_000;
export const AREA_MIN = 0;
export const AREA_MAX = 3000;

export const DEFAULT_FILTERS: UnifiedFilters = {
  search: "",
  purpose: "all",
  type: "all",
  neighborhood: "all",
  bedrooms: 0,
  bathrooms: 0,
  priceRange: [PRICE_MIN, PRICE_MAX],
  areaRange: [AREA_MIN, AREA_MAX],
  sort: "relevance",
};

export const PROPERTY_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "Todos os tipos" },
  { value: "house", label: "Casa" },
  { value: "apartment", label: "Apartamento" },
  { value: "cobertura", label: "Cobertura" },
  { value: "penthouse", label: "Penthouse" },
  { value: "mansao", label: "Mansão" },
  { value: "studio", label: "Studio" },
  { value: "land", label: "Terreno" },
  { value: "lote_condominio", label: "Lote em condomínio" },
  { value: "commercial", label: "Comercial" },
  { value: "sala", label: "Sala comercial" },
];

export const PURPOSE_OPTIONS: { value: Purpose; label: string }[] = [
  { value: "all", label: "Tudo" },
  { value: "sale", label: "Comprar" },
  { value: "rent", label: "Alugar" },
];

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "relevance", label: "Mais relevantes" },
  { value: "price-asc", label: "Menor preço" },
  { value: "price-desc", label: "Maior preço" },
  { value: "area-desc", label: "Maior área" },
  { value: "wsi-desc", label: "Maior MFI" },
];

export const countActiveFilters = (f: UnifiedFilters): number =>
  (f.purpose !== "all" ? 1 : 0) +
  (f.type !== "all" ? 1 : 0) +
  (f.neighborhood !== "all" ? 1 : 0) +
  (f.bedrooms > 0 ? 1 : 0) +
  (f.bathrooms > 0 ? 1 : 0) +
  (f.priceRange[0] !== PRICE_MIN || f.priceRange[1] !== PRICE_MAX ? 1 : 0) +
  (f.areaRange[0] !== AREA_MIN || f.areaRange[1] !== AREA_MAX ? 1 : 0);

// URL <-> filters. Apenas grava o que diverge do default para manter URLs curtas.
export const filtersToSearchParams = (f: UnifiedFilters): URLSearchParams => {
  const p = new URLSearchParams();
  if (f.search) p.set("q", f.search);
  if (f.purpose !== "all") p.set("purpose", f.purpose);
  if (f.type !== "all") p.set("type", f.type);
  if (f.neighborhood !== "all") p.set("n", f.neighborhood);
  if (f.bedrooms > 0) p.set("beds", String(f.bedrooms));
  if (f.bathrooms > 0) p.set("baths", String(f.bathrooms));
  if (f.priceRange[0] !== PRICE_MIN) p.set("pmin", String(f.priceRange[0]));
  if (f.priceRange[1] !== PRICE_MAX) p.set("pmax", String(f.priceRange[1]));
  if (f.areaRange[0] !== AREA_MIN) p.set("amin", String(f.areaRange[0]));
  if (f.areaRange[1] !== AREA_MAX) p.set("amax", String(f.areaRange[1]));
  if (f.sort !== "relevance") p.set("sort", f.sort);
  return p;
};

export const searchParamsToFilters = (p: URLSearchParams): UnifiedFilters => {
  const num = (k: string, fallback: number) => {
    const v = p.get(k);
    if (v == null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const purpose = p.get("purpose");
  const sort = p.get("sort");
  return {
    search: p.get("q") ?? "",
    purpose: purpose === "sale" || purpose === "rent" ? purpose : "all",
    type: p.get("type") ?? "all",
    neighborhood: p.get("n") ?? "all",
    bedrooms: Math.max(0, num("beds", 0)),
    bathrooms: Math.max(0, num("baths", 0)),
    priceRange: [num("pmin", PRICE_MIN), num("pmax", PRICE_MAX)],
    areaRange: [num("amin", AREA_MIN), num("amax", AREA_MAX)],
    sort:
      sort === "price-asc" || sort === "price-desc" || sort === "area-desc" || sort === "wsi-desc"
        ? sort
        : "relevance",
  };
};

// Converte para o shape consumido por fetchPublishedProperties.
export const filtersToQuery = (f: UnifiedFilters): PublishedListFilters => ({
  search: f.search.trim() || undefined,
  purpose: f.purpose,
  type: f.type,
  neighborhood: f.neighborhood,
  minBedrooms: f.bedrooms > 0 ? f.bedrooms : undefined,
  minBathrooms: f.bathrooms > 0 ? f.bathrooms : undefined,
  minPrice: f.priceRange[0] > PRICE_MIN ? f.priceRange[0] : undefined,
  maxPrice: f.priceRange[1] < PRICE_MAX ? f.priceRange[1] : undefined,
  minArea: f.areaRange[0] > AREA_MIN ? f.areaRange[0] : undefined,
  maxArea: f.areaRange[1] < AREA_MAX ? f.areaRange[1] : undefined,
});

export const sortToOrderBy = (
  sort: SortKey,
): { orderBy: "created_at" | "price" | "area_total"; ascending: boolean } => {
  switch (sort) {
    case "price-asc": return { orderBy: "price", ascending: true };
    case "price-desc": return { orderBy: "price", ascending: false };
    case "area-desc": return { orderBy: "area_total", ascending: false };
    case "wsi-desc": // não há coluna; cai em relevance
    case "relevance":
    default:
      return { orderBy: "created_at", ascending: false };
  }
};
