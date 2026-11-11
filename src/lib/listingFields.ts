/**
 * Campos numéricos do anúncio — dinheiro, área e andar.
 *
 * Todos eram `<input type="text">` sem máscara nem limite. O teste de mesa
 * gravou área "213123" (213 mil m², o dobro do Maracanã), andar "21213123" e
 * valor "200000" convivendo com condomínio "100000" — condomínio de metade do
 * preço do imóvel passou sem um aviso sequer.
 *
 * Duas consequências práticas: o MFI e a avaliação consomem esses números
 * direto, então lixo aqui vira índice e estimativa sem sentido; e o anúncio
 * publicado mostra o valor cru ao comprador.
 *
 * Formato pt-BR em tudo: vírgula é decimal, ponto é milhar.
 */

// ---------------------------------------------------------------------------
// Dinheiro
// ---------------------------------------------------------------------------

/** Teto de sanidade: R$ 1 bilhão. Acima disso é digitação, não imóvel. */
export const PRICE_MAX = 1_000_000_000;

const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

/**
 * Máscara de dinheiro por centavos, como todo campo de valor de banco: o
 * usuário digita "150000" e vê "R$ 1.500,00". Sem isso, "1500" era ambíguo —
 * mil e quinhentos reais ou quinze reais?
 */
export const formatCurrencyInput = (value: string | number): string => {
  const digits = onlyDigits(String(value ?? "")).slice(0, 12);
  if (!digits) return "";
  const cents = Number(digits);
  return (
    (cents / 100)
      .toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
      // O Intl separa "R$" do número com espaço não-quebrável (U+00A0). Dentro
      // de um input isso é invisível e traiçoeiro: o valor copiado do campo não
      // casa com o mesmo texto digitado à mão, e qualquer comparação de string
      // falha sem explicação. Espaço comum é o que se espera de um campo.
      .replace(/\u00A0/g, " ")
  );
};

/** "R$ 1.500,00" → 1500. Retorna 0 quando não há número. */
export const parseCurrencyInput = (value: string): number => {
  const digits = onlyDigits(String(value ?? ""));
  return digits ? Number(digits) / 100 : 0;
};

// ---------------------------------------------------------------------------
// Área
// ---------------------------------------------------------------------------

/** Unidade de área aceita no formulário. */
export type AreaUnit = "m2" | "ha";

/** 1 hectare = 10.000 m². */
export const M2_PER_HECTARE = 10_000;

/**
 * Teto por unidade. Em m² o limite cobre o maior imóvel urbano plausível; em
 * hectares cobre fazenda grande sem aceitar "213123 ha" (2,1 milhões de km²,
 * um quarto do Brasil) — que é exatamente o tipo de número que entrava.
 */
export const AREA_MAX: Record<AreaUnit, number> = {
  m2: 1_000_000,
  ha: 100_000,
};

export const AREA_UNIT_LABEL: Record<AreaUnit, string> = {
  m2: "m²",
  ha: "ha",
};

/**
 * Aceita até 2 decimais com vírgula. Terreno raramente é redondo — "360,55 m²"
 * é o que está na matrícula, e o campo só aceitava inteiro.
 */
export const formatAreaInput = (value: string | number): string => {
  let s = String(value ?? "").replace(/\./g, ",");
  // Só dígitos e a primeira vírgula sobrevivem.
  s = s.replace(/[^\d,]/g, "");
  const [inteiro, ...resto] = s.split(",");
  const decimal = resto.join("").slice(0, 2);
  const inteiroLimpo = inteiro.slice(0, 9);
  if (resto.length === 0) return inteiroLimpo;
  return `${inteiroLimpo},${decimal}`;
};

/** "1.234,56" / "1234,56" → 1234.56. NaN vira null. */
export const parseArea = (value: string | number): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const s = String(value ?? "").replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** Converte para m², que é como o banco guarda — a unidade é só de entrada. */
export const areaToM2 = (value: string | number, unit: AreaUnit): number | null => {
  const n = parseArea(value);
  if (n === null) return null;
  return unit === "ha" ? n * M2_PER_HECTARE : n;
};

export const isValidArea = (value: string | number, unit: AreaUnit = "m2"): boolean => {
  const n = parseArea(value);
  return n !== null && n > 0 && n <= AREA_MAX[unit];
};

export const areaErrorMessage = (unit: AreaUnit = "m2"): string =>
  `Informe uma área entre 0 e ${AREA_MAX[unit].toLocaleString("pt-BR")} ${AREA_UNIT_LABEL[unit]}.`;

/** Exibição legível: 12345.6 → "12.345,6 m²". */
export const formatAreaDisplay = (m2: number, unit: AreaUnit = "m2"): string => {
  const value = unit === "ha" ? m2 / M2_PER_HECTARE : m2;
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${AREA_UNIT_LABEL[unit]}`;
};

// ---------------------------------------------------------------------------
// Andar
// ---------------------------------------------------------------------------

/**
 * O prédio mais alto do Brasil (Senna Tower, Balneário Camboriú) tem 81
 * andares. Um campo livre aceitava "21213123". Dois dígitos cobrem qualquer
 * imóvel real; acima disso existe o degrau "99+".
 */
export const FLOOR_MAX = 99;

/** Rótulo do topo da lista, para o caso improvável de passar de 99. */
export const FLOOR_ABOVE_MAX = "99+";

/** Térreo é 0 e precisa de nome próprio: "0" num select lê mal. */
export const FLOOR_GROUND = "0";
export const FLOOR_GROUND_LABEL = "Térreo";

/** Opções do select de andar: Térreo, 1…99, 99+. */
export const FLOOR_OPTIONS: { value: string; label: string }[] = [
  { value: FLOOR_GROUND, label: FLOOR_GROUND_LABEL },
  ...Array.from({ length: FLOOR_MAX }, (_, i) => {
    const n = String(i + 1);
    return { value: n, label: `${n}º` };
  }),
  { value: FLOOR_ABOVE_MAX, label: FLOOR_ABOVE_MAX },
];

/** Número para gravar; "99+" vira 99 e térreo vira 0. */
export const parseFloor = (value: string): number | null => {
  if (!value) return null;
  if (value === FLOOR_ABOVE_MAX) return FLOOR_MAX;
  const n = Number(onlyDigits(value));
  return Number.isFinite(n) ? Math.min(n, FLOOR_MAX) : null;
};

export const isValidFloor = (value: string): boolean =>
  value === "" || value === FLOOR_ABOVE_MAX || FLOOR_OPTIONS.some((o) => o.value === value);

// ---------------------------------------------------------------------------
// Descrição
// ---------------------------------------------------------------------------

/**
 * A descrição era ilimitada. O que entrava passava do que qualquer card ou
 * ficha exibe, e alimenta a IA — texto gigante é custo de token por consulta,
 * repetido em toda leitura do imóvel.
 */
export const DESCRIPTION_MAX = 500;

/** O checklist de publicação já pedia 50 como sinal de anúncio bem preenchido. */
export const DESCRIPTION_MIN = 50;

export const clampDescription = (value: string): string =>
  (value ?? "").slice(0, DESCRIPTION_MAX);

// ---------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------

/**
 * Teto de fotos por anúncio. Eram 10 — pouco para imóvel de alto padrão, onde
 * cada ambiente merece a sua. 30 cobre a casa grande sem virar galeria
 * infinita: cada foto é upload, armazenamento e peso na página do imóvel.
 */
export const MAX_PHOTOS = 30;
