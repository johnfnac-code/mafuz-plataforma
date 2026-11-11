/**
 * Dados vetoriais do OpenStreetMap via Overpass.
 *
 * Duas consultas alimentam o mundo: pontos de interesse (o que há por perto) e
 * a malha viária (que vira vida urbana e postes de luz à noite). Os servidores
 * Overpass são comunitários e caem com frequência, então tentamos espelhos em
 * sequência e devolvemos vazio em silêncio no pior caso — nenhum recurso
 * essencial depende disso.
 */

import { POI_CATEGORIES, POI_CATEGORY_KEYS } from "../config";
import type { LatLon, PoiCategory, PoiItem } from "../types";

const MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

interface OverpassElement {
  type: string;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

const runQuery = async (query: string, signal?: AbortSignal): Promise<OverpassElement[]> => {
  for (const mirror of MIRRORS) {
    try {
      const res = await fetch(mirror, {
        method: "POST",
        body: `data=${encodeURIComponent(query)}`,
        signal,
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { elements?: OverpassElement[] };
      if (json.elements?.length) return json.elements;
    } catch {
      /* espelho fora do ar — tenta o próximo */
    }
  }
  return [];
};

const bbox = (center: LatLon, radiusDeg: number): string =>
  [
    center.lat - radiusDeg,
    center.lon - radiusDeg,
    center.lat + radiusDeg,
    center.lon + radiusDeg,
  ].join(",");

/** Classifica um elemento OSM na nossa taxonomia de categorias. */
const categorize = (tags: Record<string, string> | undefined): PoiCategory | null => {
  if (!tags) return null;
  const amenity = tags.amenity ?? "";
  const shop = tags.shop ?? "";
  const leisure = tags.leisure ?? "";
  if (/^(restaurant|cafe|bar|fast_food)$/.test(amenity)) return "restaurante";
  if (/^(supermarket|convenience|bakery|greengrocer)$/.test(shop)) return "mercado";
  if (/^(school|kindergarten|university|college)$/.test(amenity)) return "escola";
  if (/^(hospital|clinic|pharmacy|doctors|dentist)$/.test(amenity)) return "saude";
  if (/^(fitness_centre|sports_centre)$/.test(leisure)) return "academia";
  if (/^(park|playground|garden|pitch)$/.test(leisure)) return "lazer";
  if (/^(bank|atm)$/.test(amenity)) return "banco";
  if (tags.highway === "bus_stop") return "transporte";
  return null;
};

/** Distância aproximada em metros no plano local (suficiente em raio de 1 km). */
const metersBetween = (a: LatLon, b: LatLon): number => {
  const dx = (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  const dy = (b.lat - a.lat) * 110540;
  return Math.hypot(dx, dy);
};

/** ~1 km em volta do centro. */
const POI_RADIUS_DEG = 0.009;

export const fetchPointsOfInterest = async (
  center: LatLon,
  { limit = 120, signal }: { limit?: number; signal?: AbortSignal } = {},
): Promise<PoiItem[]> => {
  const bb = bbox(center, POI_RADIUS_DEG);
  const parts = POI_CATEGORY_KEYS.map(
    (key) => `node[${POI_CATEGORIES[key].query}](${bb});way[${POI_CATEGORIES[key].query}](${bb});`,
  ).join("");
  const elements = await runQuery(`[out:json][timeout:25];(${parts});out center 160;`, signal);

  const items: PoiItem[] = [];
  for (const el of elements) {
    const category = categorize(el.tags);
    if (!category) continue;
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;
    items.push({
      category,
      name: el.tags?.name || POI_CATEGORIES[category].label.replace(/s$/, ""),
      lat,
      lon,
      distance: metersBetween(center, { lat, lon }),
    });
    if (items.length >= limit) break;
  }
  return items;
};

export interface RoadWay {
  /** Polilinha em lat/lon, na ordem original do OSM. */
  points: LatLon[];
  /** Calçadas e vias exclusivas de pedestre não recebem carros. */
  pedestrianOnly: boolean;
}

/** ~900 m em volta do centro — o suficiente para povoar o campo de visão. */
const ROAD_RADIUS_DEG = 0.008;

export const fetchRoads = async (
  center: LatLon,
  signal?: AbortSignal,
): Promise<RoadWay[]> => {
  const bb = bbox(center, ROAD_RADIUS_DEG);
  const query =
    "[out:json][timeout:25];" +
    'way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|footway|pedestrian)$"]' +
    `(${bb});out geom;`;
  const elements = await runQuery(query, signal);

  const ways: RoadWay[] = [];
  for (const el of elements) {
    if (!el.geometry || el.geometry.length < 2) continue;
    ways.push({
      points: el.geometry.map((g) => ({ lat: g.lat, lon: g.lon })),
      pedestrianOnly: /^(footway|pedestrian)$/.test(el.tags?.highway ?? ""),
    });
  }
  return ways;
};
