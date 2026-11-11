/**
 * Busca de lugares do mundo 3D.
 *
 * Estratégia em três degraus, do mais preciso ao que nunca falha:
 *  1. `lat, lon` digitado direto — resolve sem rede;
 *  2. Geocoder do Maps JS (respeita restrição por referrer da nossa chave);
 *  3. Nominatim/OSM — gratuito e sem chave, garante que a busca sempre responda.
 */

import type { GeocodeHit } from "../types";
import { loadGoogleMapsJs } from "./mapsJs";

const COORD_RE = /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/;

/** Reconhece "‑19.9691, -43.9337" e evita ida à rede. */
export const parseCoordinates = (query: string): GeocodeHit | null => {
  const m = query.match(COORD_RE);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { label: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon };
};

const geocodeWithGoogle = async (query: string, limit: number): Promise<GeocodeHit[]> => {
  const maps = await loadGoogleMapsJs();
  const results = await new Promise<google.maps.GeocoderResult[]>((resolve, reject) => {
    new maps.Geocoder().geocode({ address: query, region: "br" }, (res, status) => {
      if (status === "OK" && res) resolve(res);
      else reject(new Error(`Geocoder: ${status}`));
    });
  });
  return results.slice(0, limit).map((r) => ({
    label: r.formatted_address,
    lat: r.geometry.location.lat(),
    lon: r.geometry.location.lng(),
  }));
};

const geocodeWithNominatim = async (
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<GeocodeHit[]> => {
  const url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=pt-BR" +
    `&limit=${limit}&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const json = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  return json.map((it) => ({
    label: it.display_name.split(",").slice(0, 4).join(",").trim(),
    lat: Number(it.lat),
    lon: Number(it.lon),
  }));
};

export const searchPlaces = async (
  query: string,
  { limit = 6, signal }: { limit?: number; signal?: AbortSignal } = {},
): Promise<GeocodeHit[]> => {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const coords = parseCoordinates(trimmed);
  if (coords) return [coords];

  try {
    const hits = await geocodeWithGoogle(trimmed, limit);
    if (hits.length) return hits;
  } catch {
    // Chave sem Geocoding liberado ou offline — segue para o OSM.
  }

  return geocodeWithNominatim(trimmed, limit, signal);
};

/** Primeira palavra útil do endereço — vira o rótulo "local" do HUD. */
export const shortPlaceName = (label: string): string => label.split(",")[0].trim();
