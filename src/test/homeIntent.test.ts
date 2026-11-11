/**
 * Os DOIS controles de intenção da home.
 *
 * Relato: "na própria página inicial do site, ao selecionar alugar não há uma
 * alteração para os imóveis disponíveis para aluguel".
 *
 * A home tem os chips do hero (RESIDENCIAL / COMERCIAL / LANÇAMENTO / LOTE /
 * ALUGUEL) e, na barra de filtros logo abaixo, um seletor Tudo / Comprar /
 * Alugar. Os dois dizem quase a mesma coisa e só o primeiro mexia na grade.
 *
 * Pior que não funcionar: se valessem os dois sem conversa, "residencial" (que
 * já exige venda) somado a "Alugar" daria interseção vazia e a grade sumiria.
 */

import { describe, expect, it } from "vitest";
import { effectiveHeroCategory, type HeroCategory } from "@/lib/dbProperty";

describe("Alugar na barra de filtros", () => {
  it("leva a grade para aluguel, venha de qualquer chip — o caso relatado", () => {
    const chips: HeroCategory[] = ["residencial", "comercial", "lote", "lancamento", "aluguel"];
    for (const chip of chips) {
      expect(effectiveHeroCategory(chip, "rent")).toBe("aluguel");
    }
  });
});

describe("Comprar na barra de filtros", () => {
  it("tira a grade do aluguel", () => {
    expect(effectiveHeroCategory("aluguel", "sale")).toBe("residencial");
  });

  it("não mexe nos outros chips — comprar comercial e comprar lote existem", () => {
    expect(effectiveHeroCategory("comercial", "sale")).toBe("comercial");
    expect(effectiveHeroCategory("lote", "sale")).toBe("lote");
    expect(effectiveHeroCategory("lancamento", "sale")).toBe("lancamento");
    expect(effectiveHeroCategory("residencial", "sale")).toBe("residencial");
  });
});

describe("Tudo", () => {
  it("devolve o comando ao chip do hero", () => {
    const chips: HeroCategory[] = ["residencial", "comercial", "lote", "lancamento", "aluguel"];
    for (const chip of chips) {
      expect(effectiveHeroCategory(chip, "all")).toBe(chip);
    }
  });
});

describe("Sem contradição possível", () => {
  it("nunca combina exigência de venda com intenção de alugar", () => {
    // "residencial" implica listing_type de venda: casado com "rent" a grade
    // sairia vazia. A regra tem de resolver isso, não repassar.
    expect(effectiveHeroCategory("residencial", "rent")).not.toBe("residencial");
  });

  it("o resultado é sempre um chip válido", () => {
    const validos = new Set<HeroCategory>(["residencial", "comercial", "lote", "lancamento", "aluguel"]);
    for (const chip of [...validos]) {
      for (const purpose of ["all", "sale", "rent"] as const) {
        expect(validos.has(effectiveHeroCategory(chip, purpose))).toBe(true);
      }
    }
  });
});
