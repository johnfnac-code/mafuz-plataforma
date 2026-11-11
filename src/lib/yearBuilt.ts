/**
 * Ano de construção — corte e validação.
 *
 * O campo da calculadora era `<input type="number">` sem limite, e o teste de
 * mesa digitou "123213123213123116". `maxLength` não funciona em input
 * numérico (o atributo só vale para tipos de texto), então o corte precisa
 * acontecer no onChange, sobre os dígitos.
 *
 * O ano alimenta a estimativa de valor: idade do imóvel entra na depreciação.
 * Ano absurdo não "quebra" a conta — ela devolve um número sem sentido, que é
 * pior, porque parece resultado.
 */

export const YEAR_DIGITS = 4;

/** Nada construído antes disso é relevante para avaliação de imóvel urbano. */
export const YEAR_MIN = 1900;

/** Aceita lançamento na planta com entrega já datada. */
export const yearMax = (now: Date = new Date()): number => now.getFullYear() + 5;

/**
 * Corta o que o usuário digitou para no máximo 4 dígitos, devolvendo o texto
 * que deve ficar no campo. Não força o intervalo aqui: enquanto digita "2" ou
 * "20" o valor é parcial e travar seria pior que avisar no fim.
 */
export const formatYear = (value: string | number): string =>
  String(value ?? "").replace(/\D/g, "").slice(0, YEAR_DIGITS);

/** Número pronto para o cálculo, ou undefined enquanto o ano está incompleto. */
export const parseYear = (value: string | number): number | undefined => {
  const digits = formatYear(value);
  if (digits.length < YEAR_DIGITS) return undefined;
  return Number(digits);
};

export const isValidYear = (
  value: string | number,
  now: Date = new Date(),
): boolean => {
  const year = parseYear(value);
  if (year === undefined) return false;
  return year >= YEAR_MIN && year <= yearMax(now);
};

/** Garante que um ano vindo de URL/banco caiba no intervalo aceito. */
export const clampYear = (
  value: string | number,
  now: Date = new Date(),
): number | undefined => {
  const year = parseYear(value);
  if (year === undefined) return undefined;
  return Math.min(Math.max(year, YEAR_MIN), yearMax(now));
};

export const yearErrorMessage = (now: Date = new Date()): string =>
  `Informe um ano entre ${YEAR_MIN} e ${yearMax(now)}.`;
