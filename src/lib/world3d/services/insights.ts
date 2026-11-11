/**
 * Inteligência de localização para a ficha do imóvel dentro do mundo 3D.
 *
 * Combina três fontes do Google — Places (New) para conveniências, Solar para
 * insolação do telhado e, opcionalmente, TomTom para fluidez do trânsito — numa
 * nota única. Toda chamada é best-effort: se a chave não tiver a API liberada,
 * o bloco simplesmente não aparece na ficha.
 */

import { getMapsApiKey, getTomTomKey } from "../config";
import type { LocationScore } from "../types";

export interface NearbyPlace {
  name: string;
  typeLabel: string;
  rating?: number;
}

const PLACE_TYPE_LABEL: Record<string, string> = {
  school: "Escola",
  supermarket: "Mercado",
  restaurant: "Restaurante",
  pharmacy: "Farmácia",
  park: "Parque",
  gym: "Academia",
  hospital: "Hospital",
  shopping_mall: "Shopping",
  bank: "Banco",
  bakery: "Padaria",
};

const NEARBY_TYPES = Object.keys(PLACE_TYPE_LABEL);

interface PlacesResponse {
  places?: Array<{
    displayName?: { text?: string };
    types?: string[];
    rating?: number;
  }>;
}

const searchNearby = async (
  lat: number,
  lon: number,
  fieldMask: string,
  maxResults: number,
  radius: number,
  signal?: AbortSignal,
): Promise<PlacesResponse | null> => {
  const key = getMapsApiKey();
  if (!key) return null;
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": fieldMask,
      },
      body: JSON.stringify({
        includedTypes: NEARBY_TYPES,
        maxResultCount: maxResults,
        rankPreference: "DISTANCE",
        languageCode: "pt-BR",
        locationRestriction: { circle: { center: { latitude: lat, longitude: lon }, radius } },
      }),
      signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as PlacesResponse;
  } catch {
    return null;
  }
};

/** Lista "o que há por perto" da ficha (raio de 900 m, por distância). */
export const fetchNearbyPlaces = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<NearbyPlace[]> => {
  const json = await searchNearby(
    lat,
    lon,
    "places.displayName,places.types,places.rating",
    10,
    900,
    signal,
  );
  if (!json?.places) return [];
  return json.places.slice(0, 8).map((p) => ({
    name: p.displayName?.text ?? "Local",
    typeLabel: (p.types ?? []).map((t) => PLACE_TYPE_LABEL[t]).find(Boolean) ?? "Local",
    rating: p.rating,
  }));
};

interface SolarResponse {
  solarPotential?: {
    maxSunshineHoursPerYear?: number;
    maxArrayPanelsCount?: number;
  };
}

const fetchSolar = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<SolarResponse | null> => {
  const key = getMapsApiKey();
  if (!key) return null;
  try {
    const res = await fetch(
      "https://solar.googleapis.com/v1/buildingInsights:findClosest" +
        `?location.latitude=${lat}&location.longitude=${lon}&requiredQuality=LOW&key=${encodeURIComponent(key)}`,
      { signal },
    );
    if (!res.ok) return null;
    return (await res.json()) as SolarResponse;
  } catch {
    return null;
  }
};

const fetchTrafficRatio = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<number | null> => {
  const key = getTomTomKey();
  if (!key) return null;
  try {
    const res = await fetch(
      "https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/12/json" +
        `?point=${lat},${lon}&key=${encodeURIComponent(key)}`,
      { signal },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      flowSegmentData?: { currentSpeed?: number; freeFlowSpeed?: number };
    };
    const d = json.flowSegmentData;
    if (!d?.freeFlowSpeed || !d.currentSpeed) return null;
    return Math.min(1, Math.max(0.2, d.currentSpeed / d.freeFlowSpeed));
  } catch {
    return null;
  }
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * MFI de localização (0–100): 45% conveniências, 30% sol, 25% mobilidade.
 * Sem dado de trânsito a mobilidade entra neutra (0,72) em vez de zerar a nota.
 */
export const fetchLocationScore = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<LocationScore | null> => {
  const [places, solar, traffic] = await Promise.all([
    searchNearby(lat, lon, "places.types", 20, 900, signal),
    fetchSolar(lat, lon, signal),
    fetchTrafficRatio(lat, lon, signal),
  ]);

  if (!places && !solar) return null;

  const list = places?.places ?? [];
  const distinctTypes = new Set<string>();
  list.forEach((p) => (p.types ?? []).forEach((t) => distinctTypes.add(t)));
  const conveniences = clamp01(list.length / 12) * 0.6 + clamp01(distinctTypes.size / 10) * 0.4;

  const sunshineHours = solar?.solarPotential?.maxSunshineHoursPerYear ?? 0;
  const sunlight = sunshineHours ? clamp01((sunshineHours - 1100) / 500) : 0.5;

  const mobility = traffic ?? 0.72;

  return {
    total: Math.round(conveniences * 45 + sunlight * 30 + mobility * 25),
    conveniences: Math.round(conveniences * 100),
    sunlight: Math.round(sunlight * 100),
    mobility: Math.round(mobility * 100),
    sunshineHours: sunshineHours || undefined,
    panelCount: solar?.solarPotential?.maxArrayPanelsCount,
  };
};

export interface TrafficSegment {
  points: Array<{ lat: number; lon: number }>;
  /** 0–1: razão velocidade atual / fluxo livre. */
  ratio: number;
}

/** Amostra 3×3 pontos em volta do centro e devolve os segmentos com fluxo. */
export const fetchTrafficSegments = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<TrafficSegment[]> => {
  const key = getTomTomKey();
  if (!key) return [];

  const STEP = 0.0055;
  const points: Array<[number, number]> = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) points.push([lat + i * STEP, lon + j * STEP]);
  }

  const results = await Promise.all(
    points.map(async ([pLat, pLon]): Promise<TrafficSegment | null> => {
      try {
        const res = await fetch(
          "https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/12/json" +
            `?point=${pLat},${pLon}&unit=KMPH&key=${encodeURIComponent(key)}`,
          { signal },
        );
        if (!res.ok) return null;
        const json = (await res.json()) as {
          flowSegmentData?: {
            currentSpeed?: number;
            freeFlowSpeed?: number;
            coordinates?: { coordinate?: Array<{ latitude: number; longitude: number }> };
          };
        };
        const d = json.flowSegmentData;
        const coords = d?.coordinates?.coordinate ?? [];
        if (!d || coords.length < 2) return null;
        return {
          points: coords.map((c) => ({ lat: c.latitude, lon: c.longitude })),
          ratio: (d.currentSpeed ?? 0) / Math.max(1, d.freeFlowSpeed ?? 1),
        };
      } catch {
        return null;
      }
    }),
  );

  return results.filter((s): s is TrafficSegment => s !== null);
};
