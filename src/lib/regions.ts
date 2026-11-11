/**
 * Regiões selecionáveis no onboarding do comprador.
 *
 * O wizard mostrava um chip "Outro" que apenas gravava a string "Outro" em
 * `preferred_neighborhoods` — o comprador dizia querer outra região e o
 * sistema não registrava qual, então a recomendação por região não tinha o que
 * casar. "Outro" agora abre a lista completa de regiões do sistema, com campo
 * livre para bairro fora da cobertura.
 *
 * A lista completa junta os bairros do catálogo (`data/neighborhoods`) com as
 * regiões de captação de lead (`data/leadOptions`), para não haver uma terceira
 * lista para manter em sincronia.
 */

import { neighborhoods } from "@/data/neighborhoods";
import { REGION_OPTIONS } from "@/data/leadOptions";
import { locationAffinity } from "@/lib/cities";

/** Região de destaque com a praça a que pertence. */
export interface FeaturedRegion {
  name: string;
  city: string;
  uf: string;
}

/**
 * Chips de acesso rápido — as praças onde a marca tem operação direta.
 *
 * Cada chip carrega a cidade porque a lista era exibida inteira para todo
 * mundo: quem informava "Rio de Janeiro" continuava vendo Belvedere, Savassi e
 * Mangabeiras como sugestão de bairro preferido. Além de inútil, isso ensina o
 * comprador que o sistema não leu a cidade que ele acabou de digitar — e uma
 * região de outro estado gravada em `preferred_neighborhoods` estraga a
 * recomendação por região daí em diante.
 */
export const FEATURED_REGION_PLACES: FeaturedRegion[] = [
  { name: "Belvedere", city: "Belo Horizonte", uf: "MG" },
  { name: "Lourdes", city: "Belo Horizonte", uf: "MG" },
  { name: "Savassi", city: "Belo Horizonte", uf: "MG" },
  { name: "Funcionários", city: "Belo Horizonte", uf: "MG" },
  { name: "Santo Agostinho", city: "Belo Horizonte", uf: "MG" },
  { name: "Sion", city: "Belo Horizonte", uf: "MG" },
  { name: "Serra", city: "Belo Horizonte", uf: "MG" },
  { name: "Mangabeiras", city: "Belo Horizonte", uf: "MG" },
  { name: "Vila da Serra", city: "Nova Lima", uf: "MG" },
  { name: "Vale do Sereno", city: "Nova Lima", uf: "MG" },
  // Alphaville aqui é o Lagoa dos Ingleses (Nova Lima), como em REGION_OPTIONS
  // — não o de Barueri/SP.
  { name: "Alphaville", city: "Nova Lima", uf: "MG" },
  { name: "Jardins", city: "São Paulo", uf: "SP" },
  { name: "Itaim Bibi", city: "São Paulo", uf: "SP" },
  { name: "Leblon", city: "Rio de Janeiro", uf: "RJ" },
  { name: "Ipanema", city: "Rio de Janeiro", uf: "RJ" },
  { name: "Barra da Tijuca", city: "Rio de Janeiro", uf: "RJ" },
];

/** Só os nomes — o que o restante do sistema já consumia. */
export const FEATURED_REGIONS: string[] = FEATURED_REGION_PLACES.map((r) => r.name);

/**
 * Chips que fazem sentido para quem mora em `city`/`uf`, na ordem: mesma
 * cidade primeiro, mesmo estado depois. Reaproveita `locationAffinity`, a
 * mesma medida que ordena a sugestão de imobiliária.
 *
 * Sem cidade informada devolve tudo (é o comportamento antigo, e é o melhor
 * palpite quando não se sabe onde a pessoa está). Cidade conhecida sem nenhuma
 * região mapeada devolve VAZIO de propósito: mostrar bairro de outro estado
 * como "região preferida" é pior do que não sugerir nada — quem está fora das
 * praças usa o campo livre, que existe logo abaixo.
 */
export const featuredRegionsFor = (
  city?: string | null,
  uf?: string | null,
): FeaturedRegion[] => {
  const origem = { city: city ?? "", uf: uf ?? "" };
  if (!origem.city.trim() && !origem.uf.trim()) return [...FEATURED_REGION_PLACES];

  return FEATURED_REGION_PLACES
    .map((r) => ({ r, score: locationAffinity(origem, { city: r.city, uf: r.uf }) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ r }) => r);
};

/** Valor do chip que abre o seletor completo. Não é gravado como região. */
export const OTHER_REGION = "Outro";

/**
 * Regiões que só existem nas outras praças (SP/RJ) e não estão no catálogo
 * nem em REGION_OPTIONS, mas aparecem nos chips — precisam constar da lista
 * completa para o select não ficar sem elas.
 */
const EXTRA_REGIONS = [
  "Jardins",
  "Itaim Bibi",
  "Leblon",
  "Ipanema",
  "Barra da Tijuca",
  "Vale do Sereno",
];

/**
 * Todas as regiões conhecidas, sem duplicata e em ordem alfabética pt-BR.
 * "Outra região" de REGION_OPTIONS é descartada: é o mesmo marcador de escape
 * que este módulo substitui.
 */
export const ALL_REGIONS: string[] = (() => {
  const seen = new Set<string>();
  const out: string[] = [];

  const add = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toLocaleLowerCase("pt-BR");
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  FEATURED_REGIONS.forEach(add);
  EXTRA_REGIONS.forEach(add);
  neighborhoods.forEach((n) => add(n.name));
  REGION_OPTIONS.forEach((r) => {
    if (r.value === "Outra") return;
    add(r.value);
  });

  return out.sort((a, b) => a.localeCompare(b, "pt-BR"));
})();

/** Cidade da região, quando o catálogo conhece — usado como legenda no select. */
export const regionCity = (region: string): string | null => {
  const key = region.trim().toLocaleLowerCase("pt-BR");
  const fromCatalog = neighborhoods.find(
    (n) => n.name.toLocaleLowerCase("pt-BR") === key,
  );
  if (fromCatalog) return fromCatalog.city;

  const fromOptions = REGION_OPTIONS.find(
    (r) => r.value.toLocaleLowerCase("pt-BR") === key,
  );
  // "Savassi — BH" → "BH"
  const dash = fromOptions?.label.split("—")[1];
  return dash ? dash.trim() : null;
};

/** Rótulo do select: "Savassi (BH)" quando a cidade é conhecida. */
export const regionLabel = (region: string): string => {
  const city = regionCity(region);
  return city ? `${region} (${city})` : region;
};

/**
 * Regiões que ainda cabem no select, dado o que já foi escolhido nos chips.
 * Evita a opção que só reabriria uma seleção já feita.
 */
export const availableRegions = (selected: string[]): string[] => {
  const chosen = new Set(selected.map((s) => s.trim().toLocaleLowerCase("pt-BR")));
  return ALL_REGIONS.filter((r) => !chosen.has(r.toLocaleLowerCase("pt-BR")));
};

/**
 * Normaliza o que o usuário digitou no campo livre. Retorna null quando é
 * curto demais para ser bairro — impede gravar "a" como região preferida.
 */
export const normalizeCustomRegion = (input: string): string | null => {
  const clean = (input || "").trim().replace(/\s+/g, " ");
  if (clean.length < 2) return null;
  if (clean.toLocaleLowerCase("pt-BR") === OTHER_REGION.toLocaleLowerCase("pt-BR")) {
    return null;
  }
  return clean.slice(0, 60);
};

/**
 * Adiciona uma região respeitando o limite e ignorando repetição
 * (case-insensitive, porque o campo livre é digitado à mão).
 */
export const addRegion = (
  selected: string[],
  region: string,
  max: number,
): string[] => {
  const clean = region.trim();
  if (!clean || selected.length >= max) return selected;
  const key = clean.toLocaleLowerCase("pt-BR");
  if (selected.some((s) => s.trim().toLocaleLowerCase("pt-BR") === key)) return selected;
  return [...selected, clean];
};
