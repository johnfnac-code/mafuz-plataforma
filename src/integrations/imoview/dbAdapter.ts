// DB-backed adapter for Imoview imóveis hooks.
// Reads from public.properties (kept in sync by imoview-sync cron) and reshapes
// each row to match the upstream Imoview ImovelResumo contract — so all existing
// painel components (Overview, Capture, Launch, Properties, Empreendimentos,
// Indicators) work transparently without re-implementation.
//
// Why: a single SQL query (~50-200ms) replaces 109 paginated upstream calls
// (30-100s) for the same dataset.
//
// Limitations vs upstream API:
//   • listing_type is not populated by imoview-sync, so finalidade=1/2 filters
//     fall back to "no filter". KPIs "Para aluguel"/"Para venda" can therefore
//     diverge from what the live Imoview UI shows.
//   • Captação metadata (complaca, placanaoautorizada, exclusividade, captador)
//     is not synced; defaults to false/undefined.
//   • tipoImovel/codigoCidade/codigoBairro/codigoUnidade filters are not applied
//     (no codigo↔name mapping locally).

import { supabase } from "@/integrations/supabase/client";
import type { ImoveisQuery, ImoveisResponse, ImovelResumo } from "./types";

const IMOVIEW_SOURCE = "imoview";
const MAX_AGGREGATE_ROWS = 5000;

const formatBR = (n: number): string =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 }).format(n);

const formatDateBR = (iso: string | null | undefined): string | undefined => {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}:00`;
};

const reverseTypeMap: Record<string, string> = {
  house: "Casa",
  penthouse: "Cobertura",
  apartment: "Apartamento",
  land: "Terreno",
  commercial: "Comercial",
  rural: "Rural",
};

interface DbPropertyRow {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  property_type: string | null;
  price: number | string;
  city: string;
  state: string | null;
  neighborhood: string;
  address: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  suites: number | null;
  parking_spots: number | null;
  area_total: number | string | null;
  area_built: number | string | null;
  year_built: number | null;
  condominium_fee: number | string | null;
  iptu: number | string | null;
  amenities: string[] | null;
  status: string;
  listing_type: string | null;
  created_at: string;
  updated_at: string;
}

interface DbImageRow {
  property_id: string;
  file_url: string;
  is_cover: boolean | null;
  sort_order: number | null;
}

const mapDbRowToImovel = (row: DbPropertyRow, images: DbImageRow[]): ImovelResumo => {
  const codigoNum = Number(row.external_id ?? "0") || 0;
  const priceValue = Number(row.price) || 0;
  const sorted = [...images].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const fotos = sorted.map((i) => ({ url: i.file_url }));
  const cover = sorted.find((i) => i.is_cover)?.file_url ?? sorted[0]?.file_url;

  // listing_type não é populado pelo cron — usa o default. Heurística:
  // se for explicitamente "rent"/"aluguel", marca como Aluguel; senão Venda.
  const finalidade: "Aluguel" | "Venda" = /alug|rent|season/i.test(row.listing_type ?? "")
    ? "Aluguel"
    : "Venda";

  return {
    codigo: codigoNum,
    propertyId: row.id,
    codigoauxiliar: row.external_id ?? undefined,
    titulo: row.title,
    metadescription: row.description ?? undefined,
    tipo: reverseTypeMap[row.property_type ?? ""] ?? row.property_type ?? "Imóvel",
    finalidade,
    situacao: row.status === "published" ? "Disponível" : row.status,
    valor: formatBR(priceValue),
    valorcondominio: row.condominium_fee != null ? formatBR(Number(row.condominium_fee)) : undefined,
    valoriptu: row.iptu != null ? formatBR(Number(row.iptu)) : undefined,
    bairro: row.neighborhood,
    cidade: row.city,
    estado: row.state ?? "MG",
    endereco: row.address ?? undefined,
    quartos: row.bedrooms ?? 0,
    suites: row.suites ?? 0,
    banheiros: row.bathrooms ?? 0,
    vagas: row.parking_spots ?? 0,
    areaprivativa: row.area_built != null ? Number(row.area_built) : undefined,
    areaconstruida: row.area_built != null ? Number(row.area_built) : undefined,
    areatotal: row.area_total != null ? Number(row.area_total) : undefined,
    fotos,
    urlfotoprincipal: cover,
    urlFotoPrincipal: cover,
    datacadastro: formatDateBR(row.created_at),
    dataultimaatualizacao: formatDateBR(row.updated_at),
    comfoto: fotos.length > 0,
    // Sem informação no DB — defaultados:
    complaca: false,
    placanaoautorizada: false,
    exclusividade: false,
    captador: undefined,
    nomeunidade: undefined,
  };
};

interface FetchOpts {
  aggregate?: boolean;
}

export const fetchImoveisFromDb = async (
  query: ImoveisQuery = {},
  opts: FetchOpts = {},
): Promise<ImoveisResponse> => {
  let q = supabase
    .from("properties")
    .select(
      "id, external_id, title, description, property_type, price, city, state, neighborhood, address, bedrooms, bathrooms, suites, parking_spots, area_total, area_built, year_built, condominium_fee, iptu, amenities, status, listing_type, created_at, updated_at",
      { count: "exact" },
    );
  if (!query.todasFontes) q = q.eq("external_source", IMOVIEW_SOURCE);

  // Situação default = published (Vago/Disponível). Sobrescrito quando a UI
  // passar situacaoNome explicitamente.
  if (!query.situacaoNome || query.situacaoNome.trim() === "") {
    q = q.eq("status", "published");
  }

  // finalidade: 1=Aluguel, 2=Venda. Veja limitação no header do arquivo.
  // A sincronização grava listing_type = 'rent' | 'season' para locação e 'sale' para venda.
  if (query.finalidade === 1) q = q.in("listing_type", ["rent", "season", "aluguel"]);
  else if (query.finalidade === 2) q = q.not("listing_type", "in", "(rent,season,aluguel)");

  if (typeof query.valorMinimo === "number") q = q.gte("price", query.valorMinimo);
  if (typeof query.valorMaximo === "number") q = q.lte("price", query.valorMaximo);
  if (typeof query.valorCondominioMinimo === "number") q = q.gte("condominium_fee", query.valorCondominioMinimo);
  if (typeof query.valorCondominioMaximo === "number") q = q.lte("condominium_fee", query.valorCondominioMaximo);
  if (typeof query.areaMinima === "number") q = q.gte("area_total", query.areaMinima);
  if (typeof query.areaMaxima === "number") q = q.lte("area_total", query.areaMaxima);
  if (typeof query.quartos === "number" && query.quartos > 0) q = q.gte("bedrooms", query.quartos);
  if (typeof query.suites === "number" && query.suites > 0) q = q.gte("suites", query.suites);
  if (typeof query.banheiros === "number" && query.banheiros > 0) q = q.gte("bathrooms", query.banheiros);
  if (typeof query.vagas === "number" && query.vagas > 0) q = q.gte("parking_spots", query.vagas);

  // Localização — a API upstream usa codigos, mas o DB armazena strings.
  // A UI resolve codigo→nome e passa cidadeNome/bairroNome via query.
  if (query.cidadeNome && query.cidadeNome.trim()) q = q.ilike("city", query.cidadeNome.trim());
  if (query.bairroNome && query.bairroNome.trim()) q = q.ilike("neighborhood", query.bairroNome.trim());

  // Tipo de imóvel — UI passa o slug (apartment/house/etc) ou o nome PT (Apartamento/Casa).
  // Suportamos ambos via match exato/ilike contra property_type.
  if (query.tipoImovelNome && query.tipoImovelNome.trim()) {
    const tipoSlugMap: Record<string, string> = {
      "Casa": "house",
      "Cobertura": "penthouse",
      "Apartamento": "apartment",
      "Terreno": "land",
      "Comercial": "commercial",
      "Rural": "rural",
    };
    const nome = query.tipoImovelNome.trim();
    const slug = tipoSlugMap[nome];
    if (slug) q = q.eq("property_type", slug);
    else q = q.ilike("property_type", `%${nome}%`);
  }

  if (query.situacaoNome && query.situacaoNome.trim()) {
    const sitMap: Record<string, string> = {
      "Disponível": "published",
      "Vago/Disponível": "published",
      "Vendido": "sold",
      "Alugado": "rented",
      "Reservado": "reserved",
      "Pausado": "paused",
      "Desativado": "paused",
    };
    const mapped = sitMap[query.situacaoNome.trim()];
    if (mapped) q = q.eq("status", mapped);
  }

  if (query.textoPesquisa && query.textoPesquisa.trim()) {
    const t = `%${query.textoPesquisa.trim()}%`;
    q = q.or(`title.ilike.${t},neighborhood.ilike.${t},address.ilike.${t},external_id.ilike.${t},description.ilike.${t}`);
  }

  // Pagination vs aggregate
  const aggregate = !!opts.aggregate;
  if (aggregate) {
    q = q.range(0, MAX_AGGREGATE_ROWS - 1).order("created_at", { ascending: false });
  } else {
    const page = Math.max(1, query.numeroPagina ?? 1);
    const size = Math.max(1, Math.min(query.numeroRegistros ?? 20, 200));
    const from = (page - 1) * size;
    q = q.range(from, from + size - 1).order("created_at", { ascending: false });
  }

  const { data: rows, count, error } = await q;
  if (error) throw new Error(`DB Imoview adapter: ${error.message}`);

  const list = (rows ?? []) as DbPropertyRow[];
  const ids = list.map((r) => r.id);

  let images: DbImageRow[] = [];
  if (ids.length > 0) {
    const { data: imgs } = await supabase
      .from("property_images")
      .select("property_id, file_url, is_cover, sort_order")
      .in("property_id", ids)
      .order("sort_order", { ascending: true });
    images = (imgs ?? []) as DbImageRow[];
  }
  const byId: Record<string, DbImageRow[]> = {};
  for (const img of images) (byId[img.property_id] = byId[img.property_id] || []).push(img);

  const lista = list.map((r) => mapDbRowToImovel(r, byId[r.id] ?? []));

  // Aggregates típicos do Imoview (menorvalor/maiorvalor) — calculamos quando agregando.
  let menorvalor: number | undefined;
  let maiorvalor: number | undefined;
  let menorarea: number | undefined;
  let maiorarea: number | undefined;
  if (aggregate && lista.length > 0) {
    const valores = list.map((r) => Number(r.price) || 0).filter((v) => v > 0);
    const areas = list.map((r) => Number(r.area_total ?? r.area_built ?? 0)).filter((v) => v > 0);
    if (valores.length) { menorvalor = Math.min(...valores); maiorvalor = Math.max(...valores); }
    if (areas.length) { menorarea = Math.min(...areas); maiorarea = Math.max(...areas); }
  }

  return {
    quantidade: count ?? lista.length,
    lista,
    menorvalor,
    maiorvalor,
    menorarea,
    maiorarea,
    __aggregated: aggregate ? { pages: 1, total: lista.length } : undefined,
  };
};
