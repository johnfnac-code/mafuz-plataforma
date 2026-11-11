/**
 * Ponte entre o catálogo do Supabase (`Property`) e o mundo 3D (`WorldProperty`).
 *
 * O motor three.js nunca enxerga o shape do banco: tudo que ele precisa é
 * lat/lon, rótulos já formatados e fotos. Isso mantém a camada 3D imune a
 * mudanças de schema e permite alimentá-la com qualquer fonte no futuro.
 */

import type { Property } from "@/data/properties";
import type { WorldProperty } from "./types";

const brl = (v: number): string => {
  if (!Number.isFinite(v) || v <= 0) return "Sob consulta";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(v);
};

const STATUS_BY_LISTING: Record<string, string> = {
  launch: "Lançamento",
  rent: "Locação",
  season: "Temporada",
  sale: "À venda",
};

/**
 * Converte um imóvel do catálogo. Retorna `null` para registros sem coordenada
 * utilizável — no mundo 3D um pin fora de lugar é pior que pin nenhum, porque
 * ele é ancorado no terreno real e o usuário lê aquilo como endereço.
 */
export const toWorldProperty = (p: Property): WorldProperty | null => {
  const lat = p.coordinates?.lat;
  const lon = p.coordinates?.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat === 0 && lon === 0) return null;

  // Portão de fidelidade. `dbProperty` deixa `geocodingPrecision` indefinido
  // justamente quando a coordenada é sintética (centro da cidade + jitter), e
  // qualquer coisa abaixo de ROOFTOP é centroide de bairro ou interpolação de
  // numeração. No mapa 2D isso ainda informa; cravado no terreno 3D vira uma
  // afirmação falsa sobre qual lote é o imóvel — melhor não exibir.
  if (p.geocodingPrecision !== "ROOFTOP") return null;

  const images = [p.image, ...(p.images ?? [])].filter(
    (src, i, arr): src is string => Boolean(src) && arr.indexOf(src) === i,
  );

  return {
    id: p.id,
    name: p.title,
    address: p.address || p.location,
    lat,
    lon,
    price: p.priceValue,
    priceLabel: p.priceValue > 0 ? brl(p.priceValue) : p.price || "Sob consulta",
    area: p.area ?? 0,
    bedrooms: p.bedrooms ?? 0,
    suites: p.suites ?? 0,
    garages: p.garages ?? 0,
    status: p.tag || STATUS_BY_LISTING[p.listingType ?? ""] || undefined,
    description: p.description,
    images: images.slice(0, 6),
    href: `/imovel/${p.id}`,
    wsiScore: p.wsiScore,
  };
};

export const toWorldProperties = (list: Property[]): WorldProperty[] =>
  list.map(toWorldProperty).filter((p): p is WorldProperty => p !== null);
