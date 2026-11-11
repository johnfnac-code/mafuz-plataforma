/**
 * Posição solar real por latitude, hora e dia do ano.
 *
 * As fórmulas são as clássicas de engenharia solar (NOAA simplificado):
 * equação do tempo + declinação + ângulo horário. Precisão de ~1° é mais que
 * suficiente para sombra e cor de céu — o objetivo é que o sol de 17h em junho
 * bata na fachada certa do imóvel.
 */

import { Vector3 } from "three";

const D2R = Math.PI / 180;

/** Meridiano padrão do fuso (UTC-3 → -45°). */
const STANDARD_MERIDIAN = -45;

export interface SunPosition {
  /** Direção do sol em coordenadas da cena (Y = cima, Z = sul). */
  direction: Vector3;
  /** Elevação em radianos: negativa = abaixo do horizonte. */
  elevation: number;
  /** Azimute em radianos. */
  azimuth: number;
}

/** Equação do tempo em minutos, para o dia do ano `d`. */
const equationOfTime = (d: number): number => {
  const b = (2 * Math.PI * (d - 81)) / 364;
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
};

/** Declinação solar em radianos. */
const declination = (d: number): number => 23.44 * D2R * Math.sin((2 * Math.PI * (284 + d)) / 365);

/**
 * Calcula a posição do sol.
 *
 * @param hour  hora local decimal (13.5 = 13h30)
 * @param doy   dia do ano (1–365)
 */
export const computeSunPosition = (
  hour: number,
  doy: number,
  lat: number,
  lon: number,
  target = new Vector3(),
): SunPosition => {
  const latRad = lat * D2R;
  const dec = declination(doy);
  const solarTime = hour + (equationOfTime(doy) + 4 * (lon - STANDARD_MERIDIAN)) / 60;
  const hourAngle = (solarTime - 12) * 15 * D2R;

  const elevation = Math.asin(
    Math.sin(latRad) * Math.sin(dec) + Math.cos(latRad) * Math.cos(dec) * Math.cos(hourAngle),
  );
  const azimuth =
    Math.PI +
    Math.atan2(
      Math.sin(hourAngle),
      Math.cos(hourAngle) * Math.sin(latRad) - Math.tan(dec) * Math.cos(latRad),
    );

  target.set(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    -Math.cos(azimuth) * Math.cos(elevation),
  );

  return { direction: target, elevation, azimuth };
};

/** Dia do ano (1–365) para uma data. */
export const dayOfYear = (date: Date): number =>
  Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000);

/** Hora local decimal para uma data. */
export const decimalHour = (date: Date): number => date.getHours() + date.getMinutes() / 60;

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "13h30" */
export const formatHour = (h: number): string => {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${hh}h${String(mm).padStart(2, "0")}`;
};

/** "14 mar" */
export const formatDayOfYear = (d: number): string => {
  const date = new Date(new Date().getFullYear(), 0, d);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
};
