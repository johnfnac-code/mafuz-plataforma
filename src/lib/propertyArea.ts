/**
 * Área do imóvel — digitação, limites e faixa do slider da calculadora.
 *
 * ── O PROBLEMA ─────────────────────────────────────────────────────────────
 * A área era só um slider de 20 a 1500 m². Quem tem um imóvel maior não tinha
 * como informar: o cursor encostava no fim e ficava lá. Pior que a limitação em
 * si é o que ela dizia — que a calculadora não avalia imóvel acima de 1500 m²,
 * quando na verdade a conta é `preço/m² × área` e funciona para qualquer área.
 * O teto era arbitrário do controle, não do cálculo.
 *
 * Com Lote/terreno e Loja entrando na lista de tipos o problema deixa de ser
 * de canto: um lote de 3.000 m² é comum, e nenhum deles caberia no slider.
 *
 * ── A SOLUÇÃO ──────────────────────────────────────────────────────────────
 * O valor passa a ser digitável, e o slider acompanha: sua extremidade cresce
 * conforme o que foi digitado, em degraus previsíveis. O slider vira o ajuste
 * fino da faixa provável para aquele tipo, e não mais a única forma de entrar
 * com o número.
 *
 * O teto que sobra (AREA_MAX) não é preferência de UI: acima de 10 hectares o
 * que se avalia é gleba rural, onde preço por m² de bairro não significa nada e
 * a estimativa seria um número inventado com aparência de laudo.
 */

/** Menor área aceita. Abaixo disso é erro de digitação, não imóvel. */
export const AREA_MIN = 1;

/**
 * Maior área aceita: 100.000 m² = 10 hectares. Acima disso a avaliação por
 * baseline de bairro perde sentido (ver cabeçalho).
 */
export const AREA_MAX = 100_000;

/** Dígitos do campo — AREA_MAX tem 6. */
export const AREA_MAX_DIGITS = 6;

const digitsOf = (value: string): string => (value || "").replace(/\D/g, "");

/**
 * Mantém só dígitos e corta no tamanho de AREA_MAX. O corte é na digitação
 * porque é ele que impede o "123213213" que já apareceu em outros campos.
 */
export const formatAreaInput = (value: string): string =>
  digitsOf(value).replace(/^0+(?=\d)/, "").slice(0, AREA_MAX_DIGITS);

/**
 * Converte o texto do campo em número utilizável. Devolve null enquanto está
 * vazio — campo em branco não é área 0, é área ainda não informada, e a
 * diferença importa para não recalcular a estimativa com lixo no meio.
 */
export const parseArea = (value: string): number | null => {
  const d = digitsOf(value);
  if (!d) return null;
  const n = Number(d);
  return Number.isFinite(n) ? n : null;
};

/** Prende o número na faixa aceita. Usado no que vem de fora (query string). */
export const clampArea = (value: number): number => {
  if (!Number.isFinite(value)) return AREA_MIN;
  return Math.min(Math.max(Math.round(value), AREA_MIN), AREA_MAX);
};

export const isValidArea = (value: number | null): boolean =>
  value !== null && Number.isFinite(value) && value >= AREA_MIN && value <= AREA_MAX;

export const AREA_ERROR_MESSAGE =
  `Informe a área entre ${AREA_MIN} e ${AREA_MAX.toLocaleString("pt-BR")} m².`;

// ---------------------------------------------------------------------------
// Faixa do slider
// ---------------------------------------------------------------------------

/**
 * Até onde o slider vai por tipo de imóvel, quando a área cabe aí. Não é
 * limite: é a faixa em que arrastar o cursor tem resolução útil. Cobertura e
 * apartamento raramente passam de 1.000 m²; lote urbano trabalha noutra ordem
 * de grandeza, e um slider até 1.000 seria inútil para ele.
 */
export const AREA_SLIDER_CEILING: Record<string, number> = {
  apartment: 1000,
  penthouse: 1000,
  house: 2000,
  commercial: 2000,
  store: 1000,
  land: 10000,
};

/** Teto padrão para tipo não mapeado. */
const DEFAULT_CEILING = 1500;

/**
 * Degraus de expansão. Todos múltiplos de 50, que é o maior passo usado —
 * assim o fim do slider sempre cai exatamente sobre um passo.
 */
const LADDER = [500, 1000, 2000, 5000, 10_000, 20_000, 50_000, AREA_MAX];

/**
 * Fim do slider para uma área e um tipo: o teto do tipo, ou o primeiro degrau
 * acima da área digitada — o que for maior. Digitar 3.000 num apartamento não
 * deixa o cursor grudado na ponta: a régua cresce para 5.000.
 */
export const areaSliderMax = (area: number, propertyType: string): number => {
  const base = AREA_SLIDER_CEILING[propertyType] ?? DEFAULT_CEILING;
  if (!Number.isFinite(area) || area <= base) return base;
  return LADDER.find((degrau) => degrau >= area) ?? AREA_MAX;
};

/**
 * Passo do slider conforme a régua: 5 m² dá controle fino na faixa de
 * apartamento e vira ruído numa régua de 20.000 m².
 */
export const areaSliderStep = (sliderMax: number): number => (sliderMax > 5000 ? 50 : 5);

/** Menor valor do slider — o mesmo em qualquer tipo. */
export const AREA_SLIDER_MIN = 10;
