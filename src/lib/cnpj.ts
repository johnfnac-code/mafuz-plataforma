/**
 * CNPJ — máscara e validação.
 *
 * O campo era texto livre e um teste de mesa gravou "123213213123213123213"
 * (21 dígitos) no cadastro de imobiliária, do mesmo jeito que já havia
 * acontecido com telefone e CRECI. CNPJ inválido no cadastro é imobiliária que
 * não passa na verificação documental: a edge function `verify-agency` compara
 * os dígitos declarados com o que o OCR lê do cartão CNPJ, e um dígito a mais
 * reprova.
 *
 * São exatamente 14 dígitos, formatados como 00.000.000/0000-00, com dois
 * dígitos verificadores (módulo 11) — o mesmo padrão de conferência do CPF.
 */

export const CNPJ_DIGITS = 14;

/** Tamanho do valor mascarado — "00.000.000/0000-00" tem 18 caracteres. */
export const CNPJ_MAX_LENGTH = 18;

export const CNPJ_PLACEHOLDER = "00.000.000/0001-00";

const digitsOf = (value: string): string => (value || "").replace(/\D/g, "");

/** Só dígitos, sem máscara — é o formato que o servidor compara. */
export const cnpjDigits = digitsOf;

/**
 * Aplica a máscara progressivamente, cortando o excesso. É o corte na
 * digitação que impede o número gigante; a validação sozinha chegaria tarde.
 */
export const formatCNPJ = (value: string): string => {
  const d = digitsOf(value).slice(0, CNPJ_DIGITS);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
};

/** Dígito verificador do CNPJ (módulo 11 com pesos 2..9 cíclicos). */
const checkDigit = (base: string): number => {
  let peso = 2;
  let soma = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += Number(base[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
};

/**
 * 14 dígitos com os dois verificadores corretos. Sequência repetida
 * ("11.111.111/1111-11") é preenchimento de teste, não empresa — e passaria no
 * módulo 11 se não fosse barrada aqui.
 */
export const isValidCNPJ = (value: string): boolean => {
  const d = digitsOf(value);
  if (d.length !== CNPJ_DIGITS) return false;
  if (/^(\d)\1{13}$/.test(d)) return false;
  return checkDigit(d.slice(0, 12)) === Number(d[12])
    && checkDigit(d.slice(0, 13)) === Number(d[13]);
};

export const CNPJ_ERROR_MESSAGE =
  "CNPJ inválido — confira os 14 dígitos do cartão CNPJ.";
