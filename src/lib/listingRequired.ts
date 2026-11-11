/**
 * Obrigatoriedade dos campos do anúncio — por tipologia.
 *
 * ── O PEDIDO ───────────────────────────────────────────────────────────────
 * "Colocar todas as informações como obrigatórias para também facilitar o
 * nosso Gabi IA. Se quisermos ser a régua do mercado temos que ser mais
 * rigorosos."
 *
 * ── POR QUE NÃO É UM `required` EM TUDO ────────────────────────────────────
 * Casa não tem andar. Apartamento não tem área de lote. Exigir esses campos de
 * quem não os tem não produz rigor: produz número inventado — e número
 * inventado é PIOR que campo vazio para a Gabi IA, porque ela não tem como saber
 * que aquilo é chute. O vazio ela ignora; o "andar 1" de uma casa ela consome
 * como fato.
 *
 * Então a regra é obrigatoriedade CONDICIONAL: cada campo é exigido de quem
 * de fato o tem. Assim nada fica em branco por preguiça e nada é inventado por
 * exigência.
 *
 * Onde 0 é resposta verdadeira (suítes, vagas, condomínio, IPTU isento) o campo
 * é sempre obrigatório — não há o que inventar, só o que informar.
 */

/** Tipologias verticais: têm andar e, em geral, taxa de condomínio. */
export const VERTICAL_TYPES = [
  "Apartamento",
  "Apartamento Duplex",
  "Área Privativa",
  "Cobertura",
  "Flat",
  "Loft",
  "Studio",
  "Andar Corporativo",
  "Andar Corrido",
  "Sala",
] as const;

/** Tipologias que ocupam terreno próprio: têm área de lote. */
export const LOT_TYPES = [
  "Casa",
  "Casa em Condomínio",
  "Chácara",
  "Fazenda",
  "Haras",
  "Lote",
  "Lote em Condomínio",
  "Prédio",
  "Rancho",
  "Sítio",
  "Terreno",
] as const;

/** Tipologias sem construção: não se pergunta quarto nem banheiro. */
export const LAND_ONLY_TYPES = ["Lote", "Lote em Condomínio", "Terreno"] as const;

const inclui = (lista: readonly string[], tipo: string) => lista.includes(tipo);

export const isVerticalType = (tipo: string): boolean => inclui(VERTICAL_TYPES, tipo);
export const isLotType = (tipo: string): boolean => inclui(LOT_TYPES, tipo);
export const isLandOnlyType = (tipo: string): boolean => inclui(LAND_ONLY_TYPES, tipo);

/** Campos cuja obrigatoriedade depende do tipo escolhido. */
export interface ConditionalRequirements {
  /** Andar — só faz sentido em tipologia vertical. */
  floor: boolean;
  /** Área do lote — só faz sentido em quem ocupa terreno. */
  lotArea: boolean;
  /** Taxa de condomínio — vertical e lote em condomínio; 0 é resposta válida. */
  condoFee: boolean;
  /** Quartos e banheiros — terreno não tem. */
  rooms: boolean;
}

/**
 * O que este tipo de imóvel precisa informar.
 *
 * Sem tipo escolhido devolve tudo `false`: o anunciante ainda não disse o que
 * está anunciando, e cobrar campo antes disso é cobrar no vácuo.
 */
export const conditionalRequirements = (propertyType: string): ConditionalRequirements => {
  const tipo = (propertyType || "").trim();
  if (!tipo) {
    return { floor: false, lotArea: false, condoFee: false, rooms: false };
  }
  return {
    floor: isVerticalType(tipo),
    lotArea: isLotType(tipo),
    // "Lote em Condomínio" não é vertical mas paga condomínio.
    condoFee: isVerticalType(tipo) || tipo === "Lote em Condomínio" || tipo === "Casa em Condomínio",
    rooms: !isLandOnlyType(tipo),
  };
};

/** Sufixo do rótulo: " *" quando o campo é exigido neste tipo. */
export const requiredMark = (required: boolean): string => (required ? " *" : "");
