/**
 * CRECI — máscara e validação do número de inscrição do corretor.
 *
 * O campo aceitava texto livre e um teste gravou "123123213213213". O número
 * não tem tamanho fixo (varia com a antiguidade do registro e o Conselho
 * Regional), mas fica entre 4 e 6 dígitos na prática — não existe inscrição de
 * 15. Vale cortar na digitação porque a edge function `verify-creci` compara
 * `onlyDigits(declarado)` com o que o OCR leu da carteira: um dígito a mais
 * reprova a verificação e queima uma das tentativas do corretor.
 *
 * A UF vai em campo separado (`creci_uf`), então aqui só entram dígitos —
 * "CRECI", pontos e a sigla do estado são descartados na colagem.
 */

export const CRECI_MIN_DIGITS = 4;
export const CRECI_MAX_DIGITS = 6;

/** Placeholder padrão dos campos de CRECI. */
export const CRECI_PLACEHOLDER = "123456";

const digitsOf = (value: string): string => (value || "").replace(/\D/g, "");

/**
 * Mantém só dígitos e corta no máximo. Colar "CRECI-MG 41.880" resulta em
 * "41880" — o que o servidor espera comparar.
 */
export const formatCreci = (value: string): string =>
  digitsOf(value).slice(0, CRECI_MAX_DIGITS);

export const isValidCreci = (value: string): boolean => {
  const d = digitsOf(value);
  if (d.length < CRECI_MIN_DIGITS || d.length > CRECI_MAX_DIGITS) return false;
  // Só zeros ou dígito repetido é preenchimento de teste, não inscrição.
  if (/^(\d)\1+$/.test(d)) return false;
  return true;
};

export const CRECI_ERROR_MESSAGE =
  `Número de CRECI inválido — informe de ${CRECI_MIN_DIGITS} a ${CRECI_MAX_DIGITS} dígitos, sem a UF.`;

export const CRECI_HINT =
  `Somente os números da inscrição (${CRECI_MIN_DIGITS} a ${CRECI_MAX_DIGITS} dígitos). A UF vai ao lado.`;

// ---------------------------------------------------------------------------
// CRECI-J (pessoa jurídica) — usado no cadastro de imobiliária.
// Mesma faixa de dígitos, mas exibido com o prefixo "J-" que consta do cartão.
// ---------------------------------------------------------------------------

export const formatCreciJ = (value: string): string => {
  const d = formatCreci(value);
  return d ? `J-${d}` : "";
};

export const isValidCreciJ = (value: string): boolean => isValidCreci(value);

export const CRECI_J_PLACEHOLDER = "J-12345";
