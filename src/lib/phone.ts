/**
 * Telefone brasileiro — máscara e validação compartilhadas.
 *
 * Os campos de telefone do cadastro aceitavam qualquer coisa: um teste de
 * mesa gravou "41555253525352352535253523525352 35" no perfil de um corretor
 * porque nada limitava o tamanho (o CPF, ao lado, já era mascarado). Número
 * quebrado significa lead que ninguém consegue retornar, então o corte tem de
 * acontecer na digitação, não só na validação do submit.
 *
 * Formato aceito: DDD (2 dígitos) + 8 (fixo) ou 9 (celular) dígitos.
 * Máscara: (31) 99999-9999 / (31) 3333-4444.
 */

/** Dígitos do celular brasileiro: DDD + 9 dígitos. */
const MOBILE_DIGITS = 11;
/** Dígitos do fixo brasileiro: DDD + 8 dígitos. */
const LANDLINE_DIGITS = 10;

/** Máximo de dígitos aceitos — usado para cortar a digitação. */
export const PHONE_MAX_DIGITS = MOBILE_DIGITS;

/**
 * Tamanho do valor já mascarado — "(31) 99999-9999" tem 15 caracteres.
 * É o que vai no `maxLength` do input: o corte visual precisa contar a máscara,
 * não os dígitos.
 */
export const PHONE_MAX_LENGTH = 15;

/** Placeholder padrão dos campos de telefone. */
export const PHONE_PLACEHOLDER = "(31) 99999-9999";

export const phoneDigits = (value: string): string => (value || "").replace(/\D/g, "");

/**
 * Aplica a máscara progressivamente, para o campo formatar enquanto digita.
 * Excesso de dígitos é descartado — é isso que impede o número gigante.
 */
export const formatPhoneBR = (value: string): string => {
  const d = phoneDigits(value).slice(0, PHONE_MAX_DIGITS);

  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;

  const ddd = d.slice(0, 2);
  const rest = d.slice(2);

  // Até 10 dígitos formata como fixo (4+4); o 11º empurra para celular (5+4).
  const splitAt = d.length <= LANDLINE_DIGITS ? 4 : 5;

  if (rest.length <= splitAt) return `(${ddd}) ${rest}`;
  return `(${ddd}) ${rest.slice(0, splitAt)}-${rest.slice(splitAt)}`;
};

/**
 * Aceita fixo (10) e celular (11). Exige DDD real (11–99, sem 10/20/…/x0 que
 * não existem) e, no celular, o 9 inicial obrigatório desde 2016.
 */
export const isValidPhoneBR = (value: string): boolean => {
  const d = phoneDigits(value);
  if (d.length !== LANDLINE_DIGITS && d.length !== MOBILE_DIGITS) return false;

  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99 || d[1] === "0") return false;

  // Todos iguais ((11) 11111-1111) é digitação de teste, não telefone.
  if (/^(\d)\1+$/.test(d)) return false;

  const subscriber = d.slice(2);
  if (subscriber.length === 9) return subscriber[0] === "9";
  // Fixo: primeiro dígito de 2 a 5 (8 e 9 são faixas móveis).
  return /^[2-5]/.test(subscriber);
};

/** Mensagem única para não divergir entre formulários. */
export const PHONE_ERROR_MESSAGE =
  "Telefone inválido — informe DDD + número, ex.: (31) 99999-9999.";

/**
 * Normaliza para gravar no banco: E.164 sem "+", como o restante do sistema
 * já guarda os números de WhatsApp. Retorna null se não for válido.
 */
export const toE164BR = (value: string): string | null => {
  if (!isValidPhoneBR(value)) return null;
  return `55${phoneDigits(value)}`;
};
