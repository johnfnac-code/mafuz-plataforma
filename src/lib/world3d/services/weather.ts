/**
 * Clima real do ponto onde a câmera está.
 *
 * O dado alimenta a atmosfera: nuvem controla turbidez do céu, névoa e
 * exposição; precipitação liga as partículas de chuva. Tentamos a Weather API
 * do Google (mesma chave do resto) e caímos no Open-Meteo, que é gratuito e sem
 * chave — assim o efeito nunca fica desligado por questão de billing.
 */

import { getMapsApiKey } from "../config";
import type { WeatherSnapshot } from "../types";

const WEATHER_CODE: Record<number, string> = {
  0: "céu limpo",
  1: "quase limpo",
  2: "parcialmente nublado",
  3: "nublado",
  45: "nevoeiro",
  48: "nevoeiro",
  51: "garoa",
  53: "garoa",
  55: "garoa forte",
  61: "chuva fraca",
  63: "chuva",
  65: "chuva forte",
  66: "chuva congelante",
  71: "neve",
  73: "neve",
  75: "neve forte",
  80: "pancadas de chuva",
  81: "pancadas",
  82: "pancadas fortes",
  95: "tempestade",
  96: "tempestade c/ granizo",
  99: "tempestade forte",
};

const fromGoogle = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherSnapshot | null> => {
  const key = getMapsApiKey();
  if (!key) return null;

  const url =
    "https://weather.googleapis.com/v1/currentConditions:lookup" +
    `?key=${encodeURIComponent(key)}&location.latitude=${lat}&location.longitude=${lon}` +
    "&languageCode=pt-BR";
  const res = await fetch(url, { signal });
  if (!res.ok) return null;

  const json = (await res.json()) as {
    temperature?: { degrees?: number };
    cloudCover?: number;
    precipitation?: { qpf?: { quantity?: number } };
    weatherCondition?: { description?: { text?: string } };
  };

  const temperature = json.temperature?.degrees;
  if (temperature == null) return null;

  const description = json.weatherCondition?.description?.text ?? "—";
  return {
    temperature,
    cloudCover: json.cloudCover ?? 0,
    precipitation: json.precipitation?.qpf?.quantity ?? 0,
    label: `${Math.round(temperature)}°C · ${description}`,
  };
};

const fromOpenMeteo = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherSnapshot | null> => {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    "&current=temperature_2m,precipitation,weather_code,cloud_cover&timezone=auto";
  const res = await fetch(url, { signal });
  if (!res.ok) return null;

  const json = (await res.json()) as {
    current?: {
      temperature_2m?: number;
      precipitation?: number;
      weather_code?: number;
      cloud_cover?: number;
    };
  };
  const c = json.current;
  if (!c || c.temperature_2m == null) return null;

  const precipitation = c.precipitation ?? 0;
  const description = WEATHER_CODE[c.weather_code ?? -1] ?? "—";
  return {
    temperature: c.temperature_2m,
    cloudCover: c.cloud_cover ?? 0,
    precipitation,
    label:
      `${Math.round(c.temperature_2m)}°C · ${description}` + (precipitation > 0 ? " · chovendo" : ""),
  };
};

export const fetchWeather = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherSnapshot | null> => {
  try {
    const google = await fromGoogle(lat, lon, signal);
    if (google) return google;
  } catch {
    /* segue para o Open-Meteo */
  }
  try {
    return await fromOpenMeteo(lat, lon, signal);
  } catch {
    return null;
  }
};
