import { aplicarManifesto, lerManifestoStudio } from "@/lib/studioManifesto";
import { supabase } from "@/integrations/supabase/client";
import type { Property } from "@/data/properties";
import type { AreaBaseline } from "@/lib/propertyValuation";
import noPhotoPlaceholder from "@/assets/property-placeholder-no-photo.jpg";
import { filtroBuscaImoveis } from "@/lib/buscaCodigo";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: string) => UUID_RE.test(v);

const formatPrice = (v: number) => {
  // Imóveis cadastrados sem valor (price = 0 / null) aparecem como "Sob consulta"
  // em vez de "R$ 0", que não dá nenhuma informação útil ao usuário.
  if (!Number.isFinite(v) || v <= 0) return "Sob consulta";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v);
};

// Fallback determinístico de coordenadas para imóveis sem latitude/longitude no banco.
// O objetivo é exibir o imóvel no mapa com posição plausível (centro da cidade conhecida +
// jitter derivado do id), mantendo a mesma posição em recargas. Quando a row tiver
// coordenadas reais elas SEMPRE prevalecem.
const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  "belo horizonte": { lat: -19.9167, lng: -43.9345 },
  "nova lima":      { lat: -19.9854, lng: -43.8475 },
  "são paulo":      { lat: -23.5505, lng: -46.6333 },
  "sao paulo":      { lat: -23.5505, lng: -46.6333 },
  "rio de janeiro": { lat: -22.9068, lng: -43.1729 },
  "curitiba":       { lat: -25.4284, lng: -49.2733 },
  "florianópolis":  { lat: -27.5949, lng: -48.5482 },
  "florianopolis":  { lat: -27.5949, lng: -48.5482 },
  "balneário camboriú": { lat: -26.9906, lng: -48.6347 },
  "balneario camboriu": { lat: -26.9906, lng: -48.6347 },
  "brasília":  { lat: -15.7942, lng: -47.8825 },
  "brasilia":       { lat: -15.7942, lng: -47.8825 },
  "salvador":       { lat: -12.9714, lng: -38.5014 },
  "recife":         { lat: -8.0476,  lng: -34.877  },
  "fortaleza":      { lat: -3.7172,  lng: -38.5433 },
  "porto alegre":   { lat: -30.0346, lng: -51.2177 },
  "vitória":        { lat: -20.3155, lng: -40.3128 },
  "vitoria":        { lat: -20.3155, lng: -40.3128 },
};
const DEFAULT_CENTER = CITY_CENTERS["belo horizonte"];

// FNV-1a hash 32-bit — barato e determinístico em JS.
const fnv1a = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

// Converte hash em offset no intervalo [-1, 1].
const hashUnit = (s: string): number => {
  // Divide o uint32 em 0..1 e remapeia para -1..1.
  return (fnv1a(s) / 0xffffffff) * 2 - 1;
};

// Coords sintéticas: centro da cidade (lookup pelo nome) + jitter ~ ±0.04° (~4 km).
// Usa neighborhood no seed do jitter de latitude para que imóveis do mesmo bairro
// fiquem aproximadamente agrupados.
export const synthCoords = (
  id: string,
  city?: string | null,
  neighborhood?: string | null,
): { lat: number; lng: number } => {
  const cityKey = (city ?? "").trim().toLowerCase();
  const center = CITY_CENTERS[cityKey] ?? DEFAULT_CENTER;
  const seedLat = `${id}|${neighborhood ?? ""}|lat`;
  const seedLng = `${id}|${neighborhood ?? ""}|lng`;
  const JITTER = 0.04; // ~4 km
  return {
    lat: center.lat + hashUnit(seedLat) * JITTER,
    lng: center.lng + hashUnit(seedLng) * JITTER,
  };
};

// Map a row from `public.properties` (+ optional images/wsi) to the static `Property` shape.
export interface PropertyImageRow {
  property_id: string;
  file_url: string;
  is_cover?: boolean | null;
  sort_order?: number | null;
  label?: string | null;
}

export type PropertyRow = Record<string, unknown> & {
  id: string;
  title: string;
  neighborhood: string;
  city: string;
  state?: string | null;
  address?: string | null;
  price: number | string;
  bedrooms?: number | null;
  bathrooms?: number | null;
  suites?: number | null;
  area_total?: number | null;
  area_built?: number | null;
  parking_spots?: number | null;
  year_built?: number | null;
  property_type?: string | null;
  description?: string | null;
  amenities?: string[] | null;
  highlights?: string[] | null;
  latitude?: number | null;
  longitude?: number | null;
  geocoding_precision?: string | null;
  geocoded_at?: string | null;
  featured?: boolean | null;
  boost_plan?: string | null;
  listing_type?: string | null;
  views_count?: number | null;
  shares_count?: number | null;
  condominium_fee?: number | null;
  iptu?: number | null;
  external_id?: string | null;
  status?: string | null;
};

// listing_type values come from the DB enum: 'sale' | 'rent' | 'season' | 'launch'.
const RENT_TYPES = new Set(["rent", "season"]);
const SALE_TYPES = new Set(["sale", "launch"]);

const deriveTag = (row: PropertyRow): string | undefined => {
  if (row.featured) return "Destaque";
  if (row.boost_plan && row.boost_plan !== "none") return "Premium";
  const lt = (row.listing_type || "").toLowerCase();
  if (RENT_TYPES.has(lt)) return "Aluguel";
  if (lt === "launch") return "Lançamento";
  return "Venda";
};

export const mapDbRowToProperty = (
  row: PropertyRow,
  imagesForRow: PropertyImageRow[] = [],
  wsiScore?: number,
): Property => {
  const priceValue = Number(row.price) || 0;
  // Ordena por sort_order, mas dá prioridade absoluta à row marcada como is_cover (quando existe).
  // Quando NÃO existe cover marcado, cai na primeira por sort_order — antes ficava sem capa.
  // Fallback final: noPhotoPlaceholder (JPG dedicado) em vez de /placeholder.svg genérico.
  const sorted = [...imagesForRow].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const cover =
    sorted.find((i) => i.is_cover)?.file_url ||
    sorted.find((i) => !!i.file_url)?.file_url ||
    noPhotoPlaceholder;
  const images = sorted.map((i) => i.file_url).filter(Boolean);
  // "Sob consulta" sobrescreve outras tags quando o imóvel não tem preço — sinaliza ao usuário
  // que precisa contatar antes de avaliar.
  const tag = priceValue <= 0 ? "Sob consulta" : deriveTag(row);

  // Quando lat/lng faltam no banco, sintetiza coords plausíveis a partir de
  // cidade + bairro + id (determinístico). Imóveis com coords reais não são afetados.
  const hasRealCoords = row.latitude != null && row.longitude != null;
  const coords = hasRealCoords
    ? { lat: row.latitude as number, lng: row.longitude as number }
    : synthCoords(row.id, row.city, row.neighborhood);

  // Precisão só é confiável quando temos coord real do banco. Se caímos no
  // synthCoords, deixa undefined — o consumidor sabe que é sintética.
  const precision = hasRealCoords && row.geocoding_precision
    ? (row.geocoding_precision as Property["geocodingPrecision"])
    : undefined;

  return {
    id: row.id,
    title: row.title,
    location: `${row.neighborhood}, ${row.city}`,
    city: row.city,
    state: row.state ?? "MG",
    // Endereço mascarado pelo Imoview ("**********, **") não vai pra UI — cai no
    // fallback bairro/cidade. /\*{3,}/ = 3+ asteriscos seguidos (mesma heurística do geocoding).
    address: row.address && !/\*{3,}/.test(row.address) ? row.address : `${row.neighborhood}, ${row.city}`,
    price: formatPrice(priceValue),
    priceValue,
    image: cover,
    images: images.length > 0 ? images : [cover],
    bedrooms: row.bedrooms ?? 0,
    bathrooms: row.bathrooms ?? 0,
    suites: row.suites ?? 0,
    area: Number(row.area_built ?? row.area_total ?? 0),
    landArea: Number(row.area_total ?? 0),
    garages: row.parking_spots ?? 0,
    yearBuilt: row.year_built ?? new Date().getFullYear(),
    tag,
    type: row.property_type || "imóvel",
    description: row.description || "",
    features: row.amenities ?? [],
    highlights: row.highlights ?? [],
    coordinates: coords,
    geocodingPrecision: precision,
    views: row.views_count ?? 0,
    shares: row.shares_count ?? 0,
    wsiScore,
    condominiumFee: row.condominium_fee ? Number(row.condominium_fee) : undefined,
    iptu: row.iptu ? Number(row.iptu) : undefined,
    proposals: [],
    amenities: (row.amenities ?? []).map((a) => ({ icon: "sparkles", label: a })),
    condoInfrastructure: [],
    code: row.external_id ?? row.id.slice(0, 8),
    listingType: (row.listing_type ?? "sale") as "sale" | "rent" | "season" | "launch",
    status: row.status ?? null,
  };
};

const buildImageMap = (images: PropertyImageRow[] | null): Record<string, PropertyImageRow[]> => {
  const map: Record<string, PropertyImageRow[]> = {};
  (images ?? []).forEach((img) => {
    (map[img.property_id] = map[img.property_id] || []).push(img);
  });
  return map;
};

// `.in("property_id", ids)` codifica todos os ids na query string. Com ~1000
// UUIDs a URL passa de 16KB e o PostgREST devolve 400 (Request-URI Too Long).
// Quebrar em lotes mantém cada URL sob ~2KB e ainda paraleliza as requests.
const IMAGE_BATCH_SIZE = 80;
const fetchImagesByPropertyIds = async (
  ids: string[],
): Promise<PropertyImageRow[]> => {
  if (ids.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IMAGE_BATCH_SIZE) {
    chunks.push(ids.slice(i, i + IMAGE_BATCH_SIZE));
  }
  // O PostgREST devolve no máximo 1.000 linhas por resposta: 80 imóveis com
  // muitas fotos passavam disso e alguns ficavam sem capa. Pagina cada lote.
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const linhas: PropertyImageRow[] = [];
      for (let de = 0; ; de += 1000) {
        const { data } = await supabase
          .from("property_images")
          .select("property_id, file_url, is_cover, sort_order, label")
          .in("property_id", chunk)
          .order("sort_order", { ascending: true })
          .order("id", { ascending: true })
          .range(de, de + 999);
        const lote = (data as PropertyImageRow[] | null) ?? [];
        linhas.push(...lote);
        if (lote.length < 1000) break;
      }
      return linhas;
    }),
  );
  return results.flat();
};

/**
 * Capa de cada imóvel, por id — para listas que só precisam da foto.
 *
 * A lista "Meus Imóveis" do painel era texto puro: título, bairro e métricas.
 * Quem tem vários anúncios não reconhece qual é qual por títulos como "CASA EM
 * CONDOMÍNIO À VENDA, 4 QUARTOS, 3 SUÍTES..." — dois imóveis diferentes no
 * mesmo condomínio geram títulos quase idênticos, e foi exatamente o que
 * apareceu no teste de mesa. A foto é o que distingue.
 *
 * Devolve só a URL da capa (a marcada `is_cover`, ou a primeira na ordem):
 * carregar a galeria inteira para desenhar uma miniatura seria desperdício em
 * lista que pagina.
 */
export const fetchCoverImagesByPropertyIds = async (
  ids: string[],
): Promise<Record<string, string>> => {
  const images = await fetchImagesByPropertyIds(ids);
  const byId = buildImageMap(images);
  const covers: Record<string, string> = {};
  for (const [propertyId, list] of Object.entries(byId)) {
    const cover = list.find((i) => i.is_cover) ?? list[0];
    if (cover?.file_url) covers[propertyId] = cover.file_url;
  }
  return covers;
};

export interface PublishedListFilters {
  search?: string;
  type?: string;
  neighborhood?: string;
  minBedrooms?: number;
  minBathrooms?: number;
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
  maxArea?: number;
  purpose?: "all" | "sale" | "rent";
}

export interface FetchPublishedOpts {
  from?: number;
  to?: number;
  filters?: PublishedListFilters;
  orderBy?: "created_at" | "price" | "area_total" | "area_built";
  ascending?: boolean;
}

// Server-side paginated + filtered fetch. Returns mapped Properties with cover image.
export const fetchPublishedProperties = async (
  opts: FetchPublishedOpts = {},
): Promise<{ items: Property[]; count: number }> => {
  const { from = 0, to = 23, filters = {}, orderBy = "created_at", ascending = false } = opts;

  let query = supabase
    .from("properties")
    .select("*", { count: "exact" })
    .eq("status", "published");

  if (filters.type && filters.type !== "all") query = query.eq("property_type", filters.type);
  if (filters.neighborhood && filters.neighborhood !== "all") query = query.eq("neighborhood", filters.neighborhood);
  if (typeof filters.minBedrooms === "number" && filters.minBedrooms > 0) query = query.gte("bedrooms", filters.minBedrooms);
  if (typeof filters.minBathrooms === "number" && filters.minBathrooms > 0) query = query.gte("bathrooms", filters.minBathrooms);
  if (typeof filters.minPrice === "number" && filters.minPrice > 0) query = query.gte("price", filters.minPrice);
  if (typeof filters.maxPrice === "number") query = query.lte("price", filters.maxPrice);
  // Área: a mesma que o card mostra (construída; sem ela, a total). 889 imóveis não têm área total.
  const temMin = typeof filters.minArea === "number" && filters.minArea > 0;
  const temMax = typeof filters.maxArea === "number";
  if (temMin || temMax) {
    const faixa = (col: string) => [temMin ? `${col}.gte.${filters.minArea}` : null, temMax ? `${col}.lte.${filters.maxArea}` : null].filter(Boolean).join(",");
    query = query.or(`and(${faixa("area_built")}),and(area_built.is.null,${faixa("area_total")})`);
  }
  if (filters.purpose === "rent") query = query.in("listing_type", Array.from(RENT_TYPES));
  else if (filters.purpose === "sale") query = query.in("listing_type", Array.from(SALE_TYPES));
  if (filters.search && filters.search.trim()) {
    const filtro = filtroBuscaImoveis(filters.search, ["title", "neighborhood", "address", "description"]);
    if (filtro) query = query.or(filtro);
  }

  // Sem valor (preço ou área vazios) vai para o fim, nos dois sentidos.
  // "Menor preço" não abre com "Sob consulta" (preço 0): esses ficam fora só dessa ordenação.
  if (orderBy === "price" && ascending) query = query.gt("price", 0);
  const { data, count } = await query
    .order(orderBy, { ascending, nullsFirst: false })
    .order("id", { ascending: true })
    .range(from, to);

  const rows = (data as PropertyRow[]) || [];
  if (rows.length === 0) return { items: [], count: count ?? 0 };

  const ids = rows.map((r) => r.id);
  const imgs = await fetchImagesByPropertyIds(ids);
  const imageMap = buildImageMap(imgs);
  return {
    items: rows.map((r) => mapDbRowToProperty(r, imageMap[r.id] || [])),
    count: count ?? rows.length,
  };
};

// Distinct neighborhoods of published listings (for marketplace/mapfilter dropdowns).
/** Lê uma coluna de todos os publicados, de 1.000 em 1.000 (o PostgREST corta em 1.000). */
const colunaDosPublicados = async <K extends string>(coluna: K): Promise<Record<K, string | null>[]> => {
  const linhas: Record<K, string | null>[] = [];
  for (let de = 0; de < 50000; de += 1000) {
    const { data } = await supabase.from("properties").select(coluna).eq("status", "published").order("id").range(de, de + 999);
    const lote = (data ?? []) as unknown as Record<K, string | null>[];
    linhas.push(...lote);
    if (lote.length < 1000) break;
  }
  return linhas;
};

export const fetchPublishedNeighborhoods = async (): Promise<string[]> => {
  const data = await colunaDosPublicados("neighborhood");
  const set = new Set<string>();
  (data ?? []).forEach((r: { neighborhood: string | null }) => r.neighborhood && set.add(r.neighborhood));
  return Array.from(set).sort();
};

// Distinct property_type values of published listings.
export const fetchPublishedTypes = async (): Promise<string[]> => {
  const data = await colunaDosPublicados("property_type");
  const set = new Set<string>();
  (data ?? []).forEach((r: { property_type: string | null }) => r.property_type && set.add(r.property_type));
  return Array.from(set).sort();
};

// All published properties — for the map page.
//
// Todos os publicados com coordenada. Endereço exato (ROOFTOP/RANGE_INTERPOLATED)
// vira pin no lugar; centro de rua/condomínio ou bairro (GEOMETRIC_CENTER/APPROXIMATE)
// entra marcado como localização aproximada (o mapa espalha o pin e avisa no card).
// Paginado: o PostgREST devolve no máximo 1.000 linhas por resposta.
export const fetchPropertiesForMap = async (
  limit = 5000,
  purpose?: "all" | "sale" | "rent",
): Promise<Property[]> => {
  const rows: PropertyRow[] = [];
  for (let de = 0; de < limit; de += 1000) {
    let query = supabase
      .from("properties")
      .select("*")
      .eq("status", "published")
      .not("latitude", "is", null)
      .not("longitude", "is", null);
    if (purpose === "rent") query = query.in("listing_type", Array.from(RENT_TYPES));
    else if (purpose === "sale") query = query.in("listing_type", Array.from(SALE_TYPES));
    const { data } = await query.order("id").range(de, Math.min(de + 999, limit - 1));
    const lote = (data as PropertyRow[]) || [];
    rows.push(...lote);
    if (lote.length < 1000) break;
  }
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  // Antes filtrávamos `.eq("is_cover", true)` — mas a maioria dos imóveis não tem nenhuma
  // foto marcada como capa, então o sidebar do mapa ficava sem thumb. Agora puxamos todas
  // as fotos (ordenadas) e `mapDbRowToProperty` escolhe a capa: is_cover quando existir,
  // senão a primeira por sort_order. Custo extra é baixo porque é select de URLs apenas.
  const imgs = await fetchImagesByPropertyIds(ids);
  const imageMap = buildImageMap(imgs);
  return rows.map((r) => mapDbRowToProperty(r, imageMap[r.id] || []));
};

// Listings within a neighborhood (substring match on the first significant word).
export const fetchPropertiesByNeighborhood = async (
  neighborhoodName: string,
  limit = 6,
): Promise<Property[]> => {
  const firstWord = neighborhoodName.split(" ")[0];
  const { data } = await supabase
    .from("properties")
    .select("*")
    .eq("status", "published")
    .ilike("neighborhood", `%${firstWord}%`)
    .order("created_at", { ascending: false })
    .limit(limit);

  const rows = (data as PropertyRow[]) || [];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const imgs = await fetchImagesByPropertyIds(ids);
  const imageMap = buildImageMap(imgs);
  return rows.map((r) => mapDbRowToProperty(r, imageMap[r.id] || []));
};

/**
 * Imóveis semelhantes ao que está aberto — para a pessoa continuar procurando.
 *
 * A página do imóvel terminava sem saída: quem não se interessou pelo anúncio
 * saía do site em vez de ver o vizinho de R$ 200 mil a menos. Esta é a
 * continuação natural da navegação.
 *
 * Semelhança, em ordem de força:
 *   1. mesma finalidade (venda não serve a quem procura aluguel);
 *   2. mesmo bairro — o critério que mais pesa em imóvel;
 *   3. faixa de preço próxima (±40%), para não ofertar o dobro do orçamento.
 *
 * Se o bairro não devolver o suficiente, amplia para a CIDADE em vez de
 * devolver dois cards: a seção existe para dar continuidade, e continuidade com
 * duas opções não é continuidade. O imóvel aberto é sempre excluído.
 */
export const fetchSimilarProperties = async (
  reference: { id: string; neighborhood?: string; city?: string; priceValue?: number; listingType?: string; propertyType?: string },
  limit = 6,
): Promise<Property[]> => {
  const alvo = limit;
  limit = limit * 3; // busca mais candidatos e escolhe os mais parecidos
  const listingType = reference.listingType || "sale";
  const price = reference.priceValue && reference.priceValue > 0 ? reference.priceValue : null;

  const base = () => {
    let q = supabase
      .from("properties")
      .select("*")
      .eq("status", "published")
      .eq("listing_type", listingType)
      .neq("id", reference.id);
    if (price) {
      q = q.gte("price", price * 0.6).lte("price", price * 1.4);
    }
    return q;
  };

  const rows: PropertyRow[] = [];
  const vistos = new Set<string>();
  const juntar = (novos: PropertyRow[] | null) => {
    for (const r of novos ?? []) {
      if (vistos.has(r.id) || rows.length >= limit) continue;
      vistos.add(r.id);
      rows.push(r);
    }
  };

  // 1ª tentativa: mesmo bairro.
  const bairro = (reference.neighborhood || "").split(",")[0].trim();
  if (bairro) {
    const { data } = await base()
      .ilike("neighborhood", `%${bairro.split(" ")[0]}%`)
      .order("created_at", { ascending: false })
      .limit(limit);
    juntar(data as PropertyRow[] | null);
  }

  // 2ª tentativa: mesma cidade, para completar a régua.
  if (rows.length < limit && reference.city) {
    const { data } = await base()
      .ilike("city", `%${reference.city.trim()}%`)
      .order("created_at", { ascending: false })
      .limit(limit * 2);
    juntar(data as PropertyRow[] | null);
  }

  if (rows.length === 0) return [];

  // Mais parecidos primeiro: mesmo tipo, mesmo bairro, preço mais próximo (±30% vale mais).
  const bairroRef = (reference.neighborhood || "").split(",")[0].trim().toLowerCase();
  const nota = (r: PropertyRow) => {
    let n = 0;
    if (reference.propertyType && r.property_type === reference.propertyType) n += 4;
    if (bairroRef && String(r.neighborhood || "").toLowerCase().includes(bairroRef.split(" ")[0])) n += 3;
    const pr = Number(r.price) || 0;
    if (price && pr) {
      const dif = Math.abs(pr - price) / price;
      n += dif <= 0.3 ? 2 - dif : 0;
    }
    return n;
  };
  const escolhidos = [...rows].sort((a, b) => nota(b) - nota(a)).slice(0, alvo);

  const imgs = await fetchImagesByPropertyIds(escolhidos.map((r) => r.id));
  const imageMap = buildImageMap(imgs);
  return escolhidos.map((r) => mapDbRowToProperty(r, imageMap[r.id] || []));
};

// Published listings owned by any of the given users (agency owner + its brokers).
// Used by the public agency page ("Outros imóveis anunciados pela corretora").
export const fetchPublishedPropertiesByOwners = async (
  ownerIds: string[],
  limit = 12,
): Promise<Property[]> => {
  const ids = Array.from(new Set(ownerIds.filter(Boolean)));
  if (ids.length === 0) return [];

  const { data } = await supabase
    .from("properties")
    .select("*")
    .eq("status", "published")
    .in("user_id", ids)
    .order("created_at", { ascending: false })
    .limit(limit);

  const rows = (data as PropertyRow[]) || [];
  if (rows.length === 0) return [];

  const propIds = rows.map((r) => r.id);
  const imgs = await fetchImagesByPropertyIds(propIds);
  const imageMap = buildImageMap(imgs);
  return rows.map((r) => mapDbRowToProperty(r, imageMap[r.id] || []));
};

// ── Baseline R$/m² apurado no banco para a calculadora ──────────────────────
// Mediana de price/area_total dos imóveis publicados, em cascata:
//   1) bairro DENTRO da cidade (≥3 imóveis)  → escopo "neighborhood"
//   2) cidade inteira (≥5 imóveis)           → escopo "city"
//   3) null  → o motor cai no baseline estático
// Usa mediana (robusta a outliers de luxo) em vez de média.
const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const pricePerM2List = (rows: Array<{ price: number | null; area_total: number | null }>): number[] =>
  rows
    .filter((r) => Number(r.price) > 0 && Number(r.area_total) > 0)
    .map((r) => Number(r.price) / Number(r.area_total));

const MIN_NEIGHBORHOOD_SAMPLE = 3;
const MIN_CITY_SAMPLE = 5;

export const fetchAreaBaseline = async (
  city: string,
  neighborhood: string,
): Promise<AreaBaseline | null> => {
  const cityT = city.trim();
  const hoodT = neighborhood.trim();

  // 1) Bairro dentro da cidade.
  if (hoodT) {
    let q = supabase
      .from("properties")
      .select("price, area_total")
      .eq("status", "published")
      .gte("price", 1)
      .gt("area_total", 0)
      .ilike("neighborhood", `%${hoodT}%`);
    if (cityT) q = q.ilike("city", `%${cityT}%`);
    const { data } = await q.limit(80);
    const vals = pricePerM2List((data || []) as Array<{ price: number | null; area_total: number | null }>);
    if (vals.length >= MIN_NEIGHBORHOOD_SAMPLE) {
      return {
        pricePerM2: Math.round(median(vals)),
        sampleSize: vals.length,
        scope: "neighborhood",
        label: cityT ? `${hoodT} · ${cityT}` : hoodT,
      };
    }
  }

  // 2) Cidade inteira.
  if (cityT) {
    const { data } = await supabase
      .from("properties")
      .select("price, area_total")
      .eq("status", "published")
      .gte("price", 1)
      .gt("area_total", 0)
      .ilike("city", `%${cityT}%`)
      .limit(160);
    const vals = pricePerM2List((data || []) as Array<{ price: number | null; area_total: number | null }>);
    if (vals.length >= MIN_CITY_SAMPLE) {
      return {
        pricePerM2: Math.round(median(vals)),
        sampleSize: vals.length,
        scope: "city",
        label: cityT,
      };
    }
  }

  return null;
};

// Imóveis publicados por lista de ids, PRESERVANDO a ordem de entrada — a ordem
// carrega o ranking vindo da recomendação (recommend-by-region). Ids não
// publicados/deletados são silenciosamente omitidos.
export const fetchPropertiesByIds = async (ids: string[]): Promise<Property[]> => {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return [];

  const { data } = await supabase
    .from("properties")
    .select("*")
    .eq("status", "published")
    .in("id", unique);

  const rows = (data as PropertyRow[]) || [];
  if (rows.length === 0) return [];

  const imgs = await fetchImagesByPropertyIds(rows.map((r) => r.id));
  const imageMap = buildImageMap(imgs);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return unique
    .map((id) => byId.get(id))
    .filter((r): r is PropertyRow => !!r)
    .map((r) => mapDbRowToProperty(r, imageMap[r.id] || []));
};

/**
 * Imóveis por código do Imoview ou id do site, na ordem pedida (seleções da
 * Gabi e favoritos da área do cliente). Códigos que saíram do ar são ignorados.
 */
export const fetchPropertiesByCodigos = async (codigos: string[]): Promise<Property[]> => {
  const lista = Array.from(new Set(codigos.map((c) => String(c).trim()).filter(Boolean))).slice(0, 60);
  if (lista.length === 0) return [];
  const uuids = lista.filter(isUuid);
  const codigosImoview = lista.filter((c) => !isUuid(c));
  const consultas = [] as Promise<{ data: unknown }>[];
  if (codigosImoview.length) consultas.push(supabase.from("properties").select("*").eq("status", "published").in("external_id", codigosImoview) as unknown as Promise<{ data: unknown }>);
  if (uuids.length) consultas.push(supabase.from("properties").select("*").eq("status", "published").in("id", uuids) as unknown as Promise<{ data: unknown }>);
  const respostas = await Promise.all(consultas);
  const rows = respostas.flatMap((r) => ((r.data as PropertyRow[]) || []));
  if (rows.length === 0) return [];
  const imgs = await fetchImagesByPropertyIds(rows.map((r) => r.id));
  const imageMap = buildImageMap(imgs);
  const porChave = new Map<string, PropertyRow>();
  for (const r of rows) {
    porChave.set(String(r.id), r);
    if (r.external_id) porChave.set(String(r.external_id), r);
  }
  const vistos = new Set<string>();
  return lista
    .map((c) => porChave.get(c))
    .filter((r): r is PropertyRow => !!r && !vistos.has(r.id) && (vistos.add(r.id), true))
    .map((r) => mapDbRowToProperty(r, imageMap[r.id] || []));
};

// Featured listings (featured=true first, then most recent).
export const fetchFeaturedProperties = async (limit = 9): Promise<Property[]> => {
  const { items } = await fetchPublishedProperties({
    from: 0,
    to: limit - 1,
    orderBy: "created_at",
    ascending: false,
  });
  return items;
};

// Categorias dos chips do hero (home). Cada uma mapeia para um recorte do estoque:
//   residencial → tipos residenciais à venda
//   comercial   → property_type comercial (qualquer finalidade)
//   lote        → property_type terreno/lote (qualquer finalidade)
//   lancamento  → listing_type 'launch' (na planta)
//   aluguel     → listing_type 'rent'/'season'
export type HeroCategory = "residencial" | "comercial" | "lote" | "lancamento" | "aluguel";

// property_type canônicos considerados residenciais (sync grava house/apartment/
// penthouse; cadastro manual pode usar cobertura/mansao/studio; rural incluído
// para não ficar órfão — não há chip próprio para ele).
const RESIDENTIAL_TYPES = ["house", "apartment", "penthouse", "cobertura", "mansao", "studio", "rural"];
const LAND_TYPES = ["land", "lote_condominio"];
const COMMERCIAL_TYPES = ["commercial", "sala"];

// Imóveis em destaque filtrados pela categoria do hero.
export const fetchFeaturedByCategory = async (
  category: HeroCategory,
  limit = 9,
): Promise<Property[]> => {
  let query = supabase.from("properties").select("*").eq("status", "published");

  switch (category) {
    case "residencial":
      query = query.in("property_type", RESIDENTIAL_TYPES).in("listing_type", Array.from(SALE_TYPES));
      break;
    case "comercial":
      query = query.in("property_type", COMMERCIAL_TYPES);
      break;
    case "lote":
      query = query.in("property_type", LAND_TYPES);
      break;
    case "lancamento":
      query = query.eq("listing_type", "launch");
      break;
    case "aluguel":
      query = query.in("listing_type", Array.from(RENT_TYPES));
      break;
  }

  const { data } = await query.order("created_at", { ascending: false }).limit(limit);

  const rows = (data as PropertyRow[]) || [];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const imgs = await fetchImagesByPropertyIds(ids);
  const imageMap = buildImageMap(imgs);
  return rows.map((r) => mapDbRowToProperty(r, imageMap[r.id] || []));
};

/**
 * O mesmo recorte de `fetchFeaturedByCategory`, porém em memória.
 *
 * A home deixou de ter uma grade de "destaques" própria: quem ocupa aquele
 * lugar agora é a lista de RECOMENDADOS, que chega pronta da edge function
 * `recommend-by-region` — e essa function não conhece as categorias do hero.
 * O chip do hero, então, filtra o que já está em mãos em vez de refazer a
 * consulta. As regras aqui e as da query acima são a MESMA regra: mudou uma,
 * mude a outra, senão o mesmo imóvel entra num caminho e some no outro.
 */
/**
 * Reconcilia os DOIS controles de intenção da home.
 *
 * A home tem os chips do hero (RESIDENCIAL / COMERCIAL / LANÇAMENTO / LOTE /
 * ALUGUEL) e, na barra de filtros logo abaixo, um seletor Tudo / Comprar /
 * Alugar. Os dois dizem quase a mesma coisa, e só o primeiro mexia na grade:
 * marcar "Alugar" na barra não mudava nada nos imóveis exibidos — foi o
 * relato. Pior: se os dois valessem sem conversa, "residencial" (que já exige
 * venda) somado a "Alugar" daria interseção vazia e a grade sumiria.
 *
 * A regra: a intenção da barra manda, porque é a mais específica e foi a última
 * escolha explícita. "Alugar" leva a grade para aluguel; "Comprar" tira do
 * aluguel (voltando ao residencial, que é o padrão da home); "Tudo" devolve o
 * comando ao chip.
 */
export const effectiveHeroCategory = (
  category: HeroCategory,
  purpose: "all" | "sale" | "rent",
): HeroCategory => {
  if (purpose === "rent") return "aluguel";
  if (purpose === "sale" && category === "aluguel") return "residencial";
  return category;
};

export const matchesHeroCategory = (property: Property, category: HeroCategory): boolean => {
  const type = (property.type || "").toLowerCase();
  const listing = (property.listingType || "sale").toLowerCase();
  switch (category) {
    case "residencial":
      return RESIDENTIAL_TYPES.includes(type) && SALE_TYPES.has(listing);
    case "comercial":
      return COMMERCIAL_TYPES.includes(type);
    case "lote":
      return LAND_TYPES.includes(type);
    case "lancamento":
      return listing === "launch";
    case "aluguel":
      return RENT_TYPES.has(listing);
    default:
      return true;
  }
};

/**
 * Fetches a published property from the database and maps it to the
 * static `Property` shape used throughout the app, so PropertyDetail
 * can render real listings without conditionals.
 */
/** Código do Imoview no link (mafuz.site/imovel/12345): a Gabi manda esse formato. */
export const isCodigoImoview = (v: string) => /^\d{2,9}$/.test(v);

/** Ficha pelo código do Imoview (external_id). */
export const fetchDbPropertyByCodigo = async (codigo: string): Promise<Property | null> => {
  const { data, error } = await supabase
    .from("properties")
    .select("id")
    .eq("external_id", codigo)
    .eq("status", "published")
    .order("updated_at", { ascending: false })
    .limit(1);
  const id = !error && data && data[0] ? (data[0] as { id: string }).id : null;
  return id ? fetchDbProperty(id) : null;
};

export const fetchDbProperty = async (id: string): Promise<Property | null> => {
  const { data: prop, error } = await supabase
    .from("properties")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !prop) return null;

  // Only show published OR owner can preview
  const { data: { user } } = await supabase.auth.getUser();
  if (prop.status !== "published" && prop.user_id !== user?.id) return null;

  const [{ data: imgsDb }, manifesto] = await Promise.all([
    supabase
      .from("property_images")
      .select("property_id, file_url, is_cover, sort_order, label")
      .eq("property_id", id)
      .order("sort_order", { ascending: true }),
    lerManifestoStudio(id),
  ]);
  // Fotos aprimoradas no Studio valem mesmo depois da sincronização do Imoview.
  const imgs = aplicarManifesto((imgsDb as PropertyImageRow[]) ?? [], manifesto);

  // Optional MFI score
  const { data: wsi } = await supabase
    .from("property_wsi_scores")
    .select("overall_score")
    .eq("property_id", id)
    .maybeSingle();

  return mapDbRowToProperty(
    prop as PropertyRow,
    (imgs as PropertyImageRow[]) ?? [],
    wsi?.overall_score ? Number(wsi.overall_score) : undefined,
  );
};
