/**
 * Obrigatoriedade dos campos do anúncio, por tipologia.
 *
 * O pedido: "colocar todas as informações como obrigatórias para facilitar o
 * nosso WS IA... se quisermos ser a régua do mercado temos que ser mais
 * rigorosos".
 *
 * O que estes testes fixam é o LIMITE desse rigor: casa não tem andar,
 * apartamento não tem área de lote, terreno não tem quarto. Exigir esses campos
 * de quem não os tem não produz rigor — produz número inventado, e chute é pior
 * que branco para a IA: o branco ela ignora, o chute ela consome como fato.
 */

import { describe, expect, it } from "vitest";
import {
  conditionalRequirements,
  isVerticalType,
  isLotType,
  isLandOnlyType,
  requiredMark,
  VERTICAL_TYPES,
  LOT_TYPES,
} from "@/lib/listingRequired";

describe("Apartamento e afins (vertical)", () => {
  it("exige andar e condomínio, não exige área de lote", () => {
    const r = conditionalRequirements("Apartamento");
    expect(r.floor).toBe(true);
    expect(r.condoFee).toBe(true);
    expect(r.lotArea).toBe(false);
    expect(r.rooms).toBe(true);
  });

  it("vale para toda a família vertical", () => {
    for (const t of VERTICAL_TYPES) {
      expect(conditionalRequirements(t).floor).toBe(true);
      expect(conditionalRequirements(t).lotArea).toBe(false);
    }
  });
});

describe("Casa e afins (ocupam terreno)", () => {
  it("exige área de lote e NÃO exige andar — casa não tem andar", () => {
    const r = conditionalRequirements("Casa");
    expect(r.lotArea).toBe(true);
    expect(r.floor).toBe(false);
    expect(r.rooms).toBe(true);
  });

  it("casa avulsa não paga condomínio; em condomínio, paga", () => {
    expect(conditionalRequirements("Casa").condoFee).toBe(false);
    expect(conditionalRequirements("Casa em Condomínio").condoFee).toBe(true);
  });

  it("vale para toda a família de lote", () => {
    for (const t of LOT_TYPES) {
      expect(conditionalRequirements(t).lotArea).toBe(true);
    }
  });
});

describe("Terreno e lote (sem construção)", () => {
  it("não pede quarto nem banheiro", () => {
    for (const t of ["Terreno", "Lote", "Lote em Condomínio"]) {
      expect(conditionalRequirements(t).rooms).toBe(false);
    }
  });

  it("pede área de lote — é o que o imóvel é", () => {
    expect(conditionalRequirements("Terreno").lotArea).toBe(true);
  });

  it("lote em condomínio paga condomínio, mesmo sem ser vertical", () => {
    expect(conditionalRequirements("Lote em Condomínio").condoFee).toBe(true);
    expect(conditionalRequirements("Lote").condoFee).toBe(false);
  });
});

describe("Sem tipo escolhido", () => {
  it("não cobra nada — o anunciante ainda não disse o que está anunciando", () => {
    for (const vazio of ["", "   "]) {
      const r = conditionalRequirements(vazio);
      expect(r.floor).toBe(false);
      expect(r.lotArea).toBe(false);
      expect(r.condoFee).toBe(false);
      expect(r.rooms).toBe(false);
    }
  });
});

describe("Tipo escrito à mão ('Outros')", () => {
  it("não cai em regra de tipologia que não conhece", () => {
    // "Galpão", "Pousada", "Marina" — não são verticais nem lotes conhecidos.
    const r = conditionalRequirements("Galpão");
    expect(r.floor).toBe(false);
    expect(r.lotArea).toBe(false);
    expect(r.condoFee).toBe(false);
    // Mas continua sendo construção: quarto e banheiro seguem exigidos.
    expect(r.rooms).toBe(true);
  });
});

describe("Classificadores", () => {
  it("não confundem as famílias", () => {
    expect(isVerticalType("Apartamento")).toBe(true);
    expect(isVerticalType("Casa")).toBe(false);
    expect(isLotType("Casa")).toBe(true);
    expect(isLotType("Apartamento")).toBe(false);
    expect(isLandOnlyType("Terreno")).toBe(true);
    expect(isLandOnlyType("Casa")).toBe(false);
  });

  it("nenhum tipo é vertical e só-terra ao mesmo tempo", () => {
    for (const t of VERTICAL_TYPES) expect(isLandOnlyType(t)).toBe(false);
  });
});

describe("requiredMark", () => {
  it("marca o rótulo só quando o campo é exigido", () => {
    expect(requiredMark(true)).toBe(" *");
    expect(requiredMark(false)).toBe("");
  });
});
