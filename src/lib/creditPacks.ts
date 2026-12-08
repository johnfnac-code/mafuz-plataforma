/**
 * Recarga avulsa de créditos de vitrine (item 94).
 *
 * O corretor só tinha os três planos MENSAIS (`broker_credits_*`). Quem estava
 * fora de plano, ou dentro de um e sem saldo no meio do mês, não tinha como
 * comprar crédito: a única saída era assinar — e ninguém assina R$ 149/mês para
 * ocupar uma vaga de 40 créditos hoje. A vaga ficava vazia, o que é pior para a
 * plataforma do que vender o crédito mais barato.
 *
 * ## Por que uma tabela de FAIXAS e não um preço por pacote
 *
 * O pedido inclui "valor personalizado". Com preço por pacote, 300 créditos não
 * têm preço — e a saída fácil (cobrar pelo pacote de cima, ou pelo de baixo
 * proporcional) inverte a escada de desconto em algum ponto. A faixa resolve os
 * dois casos com a mesma regra: o preço unitário cai por volume, e qualquer
 * quantidade cai na faixa dela.
 *
 * ## Por que mudar preço é seguro aqui
 *
 *  • `PRICE_TABLE` é o único lugar com número de dinheiro. Reajuste é editar uma
 *    linha; nenhum componente tem preço escrito.
 *  • `PACKS` são só quantidades. Adicionar um pacote de 2000 é acrescentar um
 *    número — o preço sai da tabela.
 *  • `PRICE_TABLE_VERSION` viaja no metadata do checkout. Quando o preço mudar,
 *    a compra antiga continua auditável: dá para saber com QUAL tabela ela foi
 *    cobrada, em vez de recalcular com a tabela nova e não fechar.
 *
 * ## Por que o avulso é mais caro por crédito que o plano
 *
 * Plano Pro: 280 créditos por R$ 349 = R$ 1,25 cada. O menor avulso sai a
 * R$ 1,90. Se o avulso empatasse com o plano, o plano perderia a razão de
 * existir — e é o plano que dá previsibilidade de receita.
 *
 * ## O preço aqui NÃO é o preço cobrado
 *
 * Quem cobra é o Stripe, com o valor que a edge function calcula. Este módulo
 * existe para MOSTRAR o preço; o servidor recalcula do zero
 * (`supabase/functions/_shared/creditPacks.ts`, tabela idêntica e verificada por
 * teste). Preço vindo do navegador é preço que o cliente escolhe.
 */

/** Faixa de volume: a partir de `minCredits`, cada crédito custa `unitPriceCents`. */
export interface PriceTier {
  minCredits: number;
  unitPriceCents: number;
}

/**
 * Escada de preço, ascendente por `minCredits`.
 *
 * Em centavos porque é o que o Stripe recebe: preço em reais fracionários
 * (`1.90`) acumula erro de ponto flutuante ao multiplicar por 1000.
 */
export const PRICE_TABLE: readonly PriceTier[] = [
  { minCredits: 1, unitPriceCents: 190 },
  { minCredits: 100, unitPriceCents: 180 },
  { minCredits: 250, unitPriceCents: 170 },
  { minCredits: 500, unitPriceCents: 155 },
  { minCredits: 1000, unitPriceCents: 140 },
] as const;

/**
 * Muda junto com qualquer número de `PRICE_TABLE`.
 *
 * Vai no metadata do checkout. Sem isso, uma compra de antes do reajuste é
 * indistinguível de um erro de cálculo na conciliação.
 */
export const PRICE_TABLE_VERSION = "2026-09-v1";

/** Os pacotes oferecidos na tela. Só quantidades — o preço sai da tabela. */
export const PACKS: readonly number[] = [50, 100, 250, 500, 1000] as const;

/** Mínimo do valor personalizado: abaixo disso a taxa do Stripe come a venda. */
export const CUSTOM_MIN = 10;

/**
 * Teto do valor personalizado.
 *
 * Não é limite técnico: é o ponto em que a compra deixa de ser recarga e passa a
 * ser conversa comercial (e onde uma vírgula errada viraria R$ 14 mil).
 */
export const CUSTOM_MAX = 5000;

/** Preço unitário da FAIXA em que a quantidade cai. Ver `packPriceCents`. */
export const unitPriceCents = (credits: number): number => {
  let unit = PRICE_TABLE[0].unitPriceCents;
  for (const tier of PRICE_TABLE) {
    if (credits >= tier.minCredits) unit = tier.unitPriceCents;
    else break;
  }
  return unit;
};

/**
 * Total em centavos, monotônico.
 *
 * O teto por faixa seguinte não é refinamento: sem ele a escada se INVERTE nas
 * bordas. 99 × R$ 1,90 = R$ 188,10, e 100 × R$ 1,80 = R$ 180,00 — comprar um
 * crédito a menos custava R$ 8 a mais. Quem digitasse 99 no valor personalizado
 * pagaria mais caro por menos, e teria razão em desconfiar do resto da tela.
 *
 * A regra: nenhuma quantidade custa mais do que custaria comprar a borda de
 * qualquer faixa acima dela.
 *
 * Sempre inteiro — o Stripe não aceita fração de centavo.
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
 * Preço unitário REALMENTE cobrado — o total dividido pela quantidade.
 *
 * Difere de `unitPriceCents` justamente nas quantidades em que o teto acima
 * pegou. É este que vai para a tela: mostrar o preço da faixa e cobrar outro é o
 * mesmo defeito de outra forma.
 */
export const effectiveUnitCents = (credits: number): number =>
  credits > 0 ? Math.round(packPriceCents(credits) / credits) : PRICE_TABLE[0].unitPriceCents;

/** `1234567` → `"R$ 12.345,67"`. */
export const formatCents = (cents: number): string =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** `"R$ 1,90"` — o "por crédito" que justifica o pacote maior. */
export const formatUnitPrice = (credits: number): string =>
  formatCents(effectiveUnitCents(credits));

/**
 * Economia percentual em relação à faixa mais cara (a de entrada).
 *
 * É o número que faz o pacote grande valer a pena na tela. `0` no pacote de
 * entrada — e aí a etiqueta não aparece, em vez de anunciar "economize 0%".
 */
export const savingsPercent = (credits: number): number => {
  const base = PRICE_TABLE[0].unitPriceCents;
  return Math.round(((base - effectiveUnitCents(credits)) / base) * 100);
};

/**
 * Lê a quantidade digitada no campo de valor personalizado.
 *
 * Aceita só dígitos: o campo é quantidade de crédito, não moeda. `null` quando
 * não há número — o que separa "campo vazio" (sem preço na tela, botão inerte) de
 * "quantidade inválida" (mensagem de erro).
 */
export const parseCustomCredits = (entrada: string): number | null => {
  const digitos = (entrada || "").replace(/\D/g, "");
  if (!digitos) return null;
  const n = Number.parseInt(digitos, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Prende a quantidade entre o mínimo e o teto. */
export const clampCustomCredits = (credits: number): number =>
  Math.min(Math.max(Math.trunc(credits), CUSTOM_MIN), CUSTOM_MAX);

/**
 * Resultado da validação.
 *
 * Objeto CHATO (`ok`, `credits`, `motivo` sempre presentes) e não união
 * discriminada: o `tsconfig.app.json` roda com `strict: false`, e sem
 * `strictNullChecks` o TypeScript não estreita `{ok:true}|{ok:false}` por
 * `if (!r.ok)` — o acesso a `r.motivo` vira erro de tipo no ramo em que ele
 * existe. O formato chato funciona nos dois mundos.
 */
export interface CreditsValidation {
  ok: boolean;
  /** Quantidade validada. `0` quando inválida — nunca usar sem checar `ok`. */
  credits: number;
  /** Vazio quando `ok`. É este texto que aparece sob o campo. */
  motivo: string;
}

/**
 * Validação de uma quantidade a comprar — a MESMA regra que o servidor aplica.
 *
 * Devolve motivo em português porque é ele que aparece sob o campo; um booleano
 * obrigaria a tela a reconstruir a mensagem e a errar o limite.
 */
export const validateCredits = (credits: number | null): CreditsValidation => {
  const invalido = (motivo: string): CreditsValidation => ({ ok: false, credits: 0, motivo });

  if (credits == null || !Number.isFinite(credits)) {
    return invalido("Informe quantos créditos quer comprar.");
  }
  if (!Number.isInteger(credits)) {
    return invalido("Crédito não é fracionado — use um número inteiro.");
  }
  if (credits < CUSTOM_MIN) {
    return invalido(`Mínimo de ${CUSTOM_MIN} créditos por recarga.`);
  }
  if (credits > CUSTOM_MAX) {
    return invalido(`Máximo de ${CUSTOM_MAX} créditos por recarga. Para mais, fale com a equipe.`);
  }
  return { ok: true, credits, motivo: "" };
};

/** O pacote pronto para a tela. */
export interface CreditPack {
  credits: number;
  totalCents: number;
  totalLabel: string;
  unitLabel: string;
  savings: number;
  /** Melhor relação preço/volume entre os pacotes — recebe o destaque. */
  destaque: boolean;
}

/** Os pacotes de `PACKS`, já precificados. */
export const creditPacks = (): CreditPack[] => {
  /* O destaque é a maior economia, não um pacote escolhido a dedo: mexer na
     tabela de preço move o selo sozinho, em vez de deixá-lo apontando para o
     pacote que deixou de ser o melhor. */
  const melhor = Math.max(...PACKS.map(savingsPercent));
  return PACKS.map((credits) => ({
    credits,
    totalCents: packPriceCents(credits),
    totalLabel: formatCents(packPriceCents(credits)),
    unitLabel: formatUnitPrice(credits),
    savings: savingsPercent(credits),
    destaque: savingsPercent(credits) === melhor,
  }));
};
