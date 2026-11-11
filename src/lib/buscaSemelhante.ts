/**
 * "Semelhantes ao que você buscou": quando a busca volta vazia (ou quase), o
 * site afrouxa os filtros em etapas, do menor para o maior desvio, e mostra o
 * que chega mais perto. Nunca muda a finalidade (comprar x alugar).
 */
import type { PublishedListFilters } from "@/lib/dbProperty";
import { codigoDaBusca } from "@/lib/buscaCodigo";

export interface EtapaSemelhante {
  filtros: PublishedListFilters;
  /** Explica ao visitante o que foi afrouxado. */
  rotulo: string;
}

const faixa = (v: number | undefined, fator: number) => (typeof v === "number" && v > 0 ? Math.round(v * fator) : v);

export function etapasSemelhantes(f: PublishedListFilters): EtapaSemelhante[] {
  const base: PublishedListFilters = { purpose: f.purpose, type: f.type };
  const etapas: EtapaSemelhante[] = [];
  // 1. Mesmo bairro e tipo, faixa de preço 20% mais larga e um quarto a menos
  if (f.neighborhood && f.neighborhood !== "all") {
    etapas.push({
      filtros: {
        ...base,
        neighborhood: f.neighborhood,
        minPrice: faixa(f.minPrice, 0.8),
        maxPrice: faixa(f.maxPrice, 1.2),
        minBedrooms: f.minBedrooms ? Math.max(0, f.minBedrooms - 1) : undefined,
      },
      rotulo: `Em ${f.neighborhood}, com faixa de preço um pouco mais ampla`,
    });
  }
  // 2. Qualquer bairro, mesmo tipo, faixa 20% mais larga
  etapas.push({
    filtros: { ...base, minPrice: faixa(f.minPrice, 0.8), maxPrice: faixa(f.maxPrice, 1.2), minBedrooms: f.minBedrooms ? Math.max(0, f.minBedrooms - 1) : undefined },
    rotulo: "Mesmo perfil, em outros bairros",
  });
  // 3. Só finalidade e faixa 35% mais larga
  etapas.push({
    filtros: { purpose: f.purpose, minPrice: faixa(f.minPrice, 0.65), maxPrice: faixa(f.maxPrice, 1.35) },
    rotulo: "Na mesma faixa de investimento",
  });
  return etapas;
}

/** Vale mostrar sugestões? Só quando houve filtro de verdade e voltou pouco. */
export const precisaSemelhantes = (total: number, f: PublishedListFilters): boolean =>
  total < 4 &&
  // Busca por código que achou o imóvel: o visitante sabe o que quer.
  !(total > 0 && codigoDaBusca(f.search)) &&
  !!(f.search || (f.neighborhood && f.neighborhood !== "all") || (f.type && f.type !== "all") || f.minPrice || f.maxPrice || f.minBedrooms);
