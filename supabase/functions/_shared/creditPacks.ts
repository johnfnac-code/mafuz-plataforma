/**
 * Preço da recarga avulsa de créditos — lado SERVIDOR.
 *
 * Espelho de `src/lib/creditPacks.ts`. A duplicação é deliberada: o front é
 * Vite/TypeScript e as functions são Deno, sem módulo comum entre os dois. O que
 * NÃO é deliberado é a duplicação divergir, e é por isso que
 * `src/test/creditPacks.test.ts` lê os dois arquivos e compara a tabela número
 * por número — se alguém reajustar o preço em um só lado, o teste quebra.
 *
 * Esta cópia é a que vale. O valor que o navegador manda é ignorado: o cliente
 * envia a QUANTIDADE de créditos, e o preço é calculado aqui. Aceitar preço do
 * front seria deixar o comprador escolher quanto pagar.
 */

export interface PriceTier {
  minCredits: number;
  unitPriceCents: number;
}

export const PRICE_TABLE: readonly PriceTier[] = [
  { minCredits: 1, unitPriceCents: 190 },
  { minCredits: 100, unitPriceCents: 180 },
  { minCredits: 250, unitPriceCents: 170 },
  { minCredits: 500, unitPriceCents: 155 },
  { minCredits: 1000, unitPriceCents: 140 },
];

export const PRICE_TABLE_VERSION = "2026-09-v1";

export const CUSTOM_MIN = 10;
export const CUSTOM_MAX = 5000;

export const unitPriceCents = (credits: number): number => {
  let unit = PRICE_TABLE[0].unitPriceCents;
  for (const tier of PRICE_TABLE) {
    if (credits >= tier.minCredits) unit = tier.unitPriceCents;
    else break;
  }
  return unit;
};

/**
 * Total monotônico: nenhuma quantidade custa mais do que a borda de uma faixa
 * acima dela. Sem o teto, 99 créditos sairiam mais caros que 100. Espelha
 * `src/lib/creditPacks.ts`.
 */
export const packPriceCents = (credits: number): number => {
  let total = Math.round(credits * unitPriceCents(credits));
  for (const tier of PRICE_TABLE) {
    if (tier.minCredits > credits) {
      total = Math.min(total, Math.round(tier.minCredits * tier.unitPriceCents));
    }
  }
  return total;
};

/**
 * Valida a quantidade pedida. Mesmos limites do front — e aplicada de novo aqui,
 * porque validação de front é conveniência, não controle.
 */
export interface CreditsValidation {
  ok: boolean;
  credits: number;
  motivo: string;
}

export const validateCredits = (bruto: unknown): CreditsValidation => {
  const credits = typeof bruto === "number" ? bruto : Number.parseInt(String(bruto ?? ""), 10);
  const invalido = (motivo: string): CreditsValidation => ({ ok: false, credits: 0, motivo });

  if (!Number.isFinite(credits) || !Number.isInteger(credits)) {
    return invalido("Quantidade de créditos inválida.");
  }
  if (credits < CUSTOM_MIN) return invalido(`Mínimo de ${CUSTOM_MIN} créditos.`);
  if (credits > CUSTOM_MAX) return invalido(`Máximo de ${CUSTOM_MAX} créditos.`);
  return { ok: true, credits, motivo: "" };
};
