/**
 * Cidades brasileiras — busca, normalização e validação.
 *
 * ── O PROBLEMA ─────────────────────────────────────────────────────────────
 * Todo campo "Cidade" do cadastro era um `<select>` com três opções:
 * "Belo Horizonte", "Nova Lima" e "Outra". Quem morava em qualquer outro lugar
 * marcava "Outra" — e "Outra" era gravado literalmente em `profiles.city`.
 * Perfil sem cidade real não casa com nada: nem com a recomendação por região,
 * nem com a sugestão de imobiliária por localização, nem com o roteamento de
 * lead. E o campo livre resolveria o alcance mas traria "bh", "B.H.", "belo
 * horizontr" — que também não casam.
 *
 * ── A SOLUÇÃO ──────────────────────────────────────────────────────────────
 * Autocomplete sobre a lista oficial do IBGE: o usuário digita, o sistema
 * sugere, e só um município que existe pode ser selecionado. A busca ignora
 * acento e caixa ("sao joao del rei" acha "São João del Rei"), porque exigir
 * acentuação correta num campo obrigatório é a mesma barreira por outro nome.
 *
 * ── FORMATO GRAVADO ────────────────────────────────────────────────────────
 * `profiles.city` e `agency_profiles.city` continuam recebendo só o nome
 * ("Belo Horizonte") — é o que o restante do sistema já compara (geo_hierarchy,
 * properties.city). A UF vai na coluna nova `city_uf`, que é o que desempata
 * homônimos (há 5 "Bom Jesus" no Brasil) e alimenta a recomendação regional.
 */

/** Município: nome como o IBGE grafa + sigla da UF. */
export interface City {
  name: string;
  uf: string;
}

/** As 27 unidades federativas, em ordem alfabética. */
export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

const UF_SET = new Set<string>(UFS);

export const isUF = (value: string): boolean => UF_SET.has((value || "").toUpperCase());

/**
 * Separa "Belo Horizonte — MG" em nome e UF. Só considera sufixo de UF o que é
 * uma sigla real: sem isso, digitar "Rio de" (a caminho de "Rio de Janeiro")
 * seria lido como cidade "Rio" no estado "DE" e a busca zeraria no meio da
 * digitação.
 */
const splitUf = (value: string): { name: string; uf: string | null } => {
  const m = value.match(/^(.*?)[\s/,—–-]+([A-Za-z]{2})$/);
  if (m && isUF(m[2])) return { name: m[1], uf: m[2].toUpperCase() };
  return { name: value, uf: null };
};

/** Chave de comparação: sem acento, sem caixa, sem espaço duplicado. */
export const cityKey = (value: string): string =>
  (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Rótulo de exibição — "Belo Horizonte — MG". */
export const cityLabel = (city: City): string => `${city.name} — ${city.uf}`;

/**
 * Valores que ficaram gravados pelo select antigo e não são cidade nenhuma.
 * Reconhecê-los deixa o formulário reabrir vazio (pedindo a cidade real) em vez
 * de exibir "Outra" como se fosse um endereço válido.
 */
const PLACEHOLDER_KEYS = new Set(["", "outra", "outro", "outras", "outros", "-", "—"]);

export const isPlaceholderCity = (value: string): boolean =>
  PLACEHOLDER_KEYS.has(cityKey(value));

// ---------------------------------------------------------------------------
// Carga sob demanda
// ---------------------------------------------------------------------------

let cache: City[] | null = null;
let carregando: Promise<City[]> | null = null;

/**
 * Lista completa, achatada e ordenada. O módulo de dados (~70 KB) entra por
 * import dinâmico: só desce quando um seletor de cidade é montado, e uma vez
 * só por sessão.
 */
export const loadCities = async (): Promise<City[]> => {
  if (cache) return cache;
  if (carregando) return carregando;

  carregando = import("@/data/brazilCities").then(({ CITIES_BY_UF }) => {
    const todas: City[] = [];
    for (const [uf, joined] of Object.entries(CITIES_BY_UF)) {
      for (const name of joined.split("|")) todas.push({ name, uf });
    }
    todas.sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.uf.localeCompare(b.uf));
    cache = todas;
    carregando = null;
    return todas;
  });

  return carregando;
};

/** Já carregado? Usado pelo componente para renderizar sem piscar "carregando". */
export const citiesLoaded = (): City[] | null => cache;

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------

/** Quantas sugestões o combobox mostra de uma vez. */
export const CITY_SUGGESTION_LIMIT = 8;

/**
 * Busca por prefixo primeiro, depois por trecho no meio do nome.
 *
 * A ordem importa: quem digita "belo" quer "Belo Horizonte" no topo, não
 * "Monte Belo". Aceita "Cidade/UF", "Cidade - UF" e "Cidade UF" — colar
 * "Belo Horizonte/MG" tem de achar a cidade, não zero resultado.
 */
export const searchCities = (
  cities: City[],
  query: string,
  limit: number = CITY_SUGGESTION_LIMIT,
): City[] => {
  const bruto = (query || "").trim();
  if (!bruto) return [];

  // Separa uma UF explícita no fim ("Belo Horizonte/MG", "Vitória - ES").
  const { name, uf } = splitUf(bruto);
  const termo = cityKey(name);
  if (!termo) return [];

  const candidatas = uf ? cities.filter((c) => c.uf === uf) : cities;

  const prefixo: City[] = [];
  const meio: City[] = [];

  for (const c of candidatas) {
    const key = cityKey(c.name);
    if (key.startsWith(termo)) prefixo.push(c);
    else if (key.includes(termo)) meio.push(c);
    if (prefixo.length >= limit) break;
  }

  return [...prefixo, ...meio].slice(0, limit);
};

/**
 * Resolve um valor gravado (ou colado) para um município da lista.
 * Aceita "Belo Horizonte", "Belo Horizonte — MG", "belo horizonte/mg".
 * Sem UF e com homônimos, devolve null: adivinhar qual "Bom Jesus" é errado em
 * 4 de 5 casos, e o usuário precisa escolher.
 */
export const findCity = (cities: City[], value: string): City | null => {
  const bruto = (value || "").trim();
  if (!bruto || isPlaceholderCity(bruto)) return null;

  const { name, uf } = splitUf(bruto);
  const nome = cityKey(name);

  const iguais = cities.filter((c) => cityKey(c.name) === nome);
  if (iguais.length === 0) return null;
  if (uf) return iguais.find((c) => c.uf === uf) ?? null;
  return iguais.length === 1 ? iguais[0] : null;
};

/** O par (nome, UF) existe no IBGE? É a checagem que o submit faz. */
export const isKnownCity = (cities: City[], name: string, uf?: string | null): boolean => {
  const key = cityKey(name);
  if (!key) return false;
  return cities.some((c) => cityKey(c.name) === key && (!uf || c.uf === uf));
};

// ---------------------------------------------------------------------------
// Proximidade — usado na recomendação de imobiliária por localização
// ---------------------------------------------------------------------------

/**
 * Quão perto duas localizações estão, para ordenar sugestões:
 *   2 = mesma cidade · 1 = mesma UF · 0 = sem relação.
 *
 * Deliberadamente grosseiro: sem coordenada de município no bundle, cidade e
 * estado são o que dá para afirmar com certeza. Ordenar por isso já coloca a
 * imobiliária da praça do corretor no topo, que é o objetivo.
 */
export const locationAffinity = (
  a: { city?: string | null; uf?: string | null },
  b: { city?: string | null; uf?: string | null },
): number => {
  const cidadeA = cityKey(a.city || "");
  const cidadeB = cityKey(b.city || "");
  if (cidadeA && cidadeA === cidadeB) return 2;

  const ufA = (a.uf || "").toUpperCase();
  const ufB = (b.uf || "").toUpperCase();
  if (ufA && ufA === ufB) return 1;

  return 0;
};
