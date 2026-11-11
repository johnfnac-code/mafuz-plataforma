import type { PublishedListFilters } from "@/lib/dbProperty";

/**
 * Ponte entre a busca da home e os "Imóveis em destaque": quando o visitante
 * aplica filtros, os destaques passam a recomendar imóveis dessa busca.
 */
export type FiltrosHome = { filtros: PublishedListFilters; resumo: string; total: number | null } | null;

const EVENTO = "mfz-filtros-home";
let ultimo: FiltrosHome = null;

export const publicarFiltros = (f: FiltrosHome) => {
  ultimo = f;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENTO, { detail: f }));
};

export const ouvirFiltros = (fn: (f: FiltrosHome) => void) => {
  const h = (e: Event) => fn((e as CustomEvent<FiltrosHome>).detail);
  window.addEventListener(EVENTO, h);
  return () => window.removeEventListener(EVENTO, h);
};

export const filtrosAtuais = () => ultimo;
