import { describe, it, expect } from "vitest";
import {
  AREA_MAX,
  AREA_MAX_DIGITS,
  AREA_MIN,
  AREA_SLIDER_CEILING,
  areaSliderMax,
  areaSliderStep,
  clampArea,
  formatAreaInput,
  isValidArea,
  parseArea,
} from "@/lib/propertyArea";

describe("formatAreaInput", () => {
  it("aceita só dígitos", () => {
    expect(formatAreaInput("1500")).toBe("1500");
    expect(formatAreaInput("1.500 m²")).toBe("1500");
    expect(formatAreaInput("abc")).toBe("");
  });

  it("descarta zero à esquerda", () => {
    expect(formatAreaInput("0120")).toBe("120");
    expect(formatAreaInput("000")).toBe("0");
  });

  it("corta no tamanho do máximo", () => {
    expect(formatAreaInput("9".repeat(20))).toHaveLength(AREA_MAX_DIGITS);
  });

  it("é idempotente", () => {
    const uma = formatAreaInput("2.400");
    expect(formatAreaInput(uma)).toBe(uma);
  });
});

describe("parseArea", () => {
  it("distingue campo vazio de área zero", () => {
    // Vazio é "ainda não informou", não "imóvel de 0 m²".
    expect(parseArea("")).toBeNull();
    expect(parseArea("   ")).toBeNull();
    expect(parseArea("0")).toBe(0);
  });

  it("lê o número digitado", () => {
    expect(parseArea("3200")).toBe(3200);
  });
});

describe("clampArea", () => {
  it("prende na faixa aceita — o que vem da query string não é confiável", () => {
    expect(clampArea(0)).toBe(AREA_MIN);
    expect(clampArea(-50)).toBe(AREA_MIN);
    expect(clampArea(999_999_999)).toBe(AREA_MAX);
    expect(clampArea(Number.NaN)).toBe(AREA_MIN);
  });

  it("mantém o que já está na faixa, arredondando", () => {
    expect(clampArea(120)).toBe(120);
    expect(clampArea(120.7)).toBe(121);
  });
});

describe("isValidArea", () => {
  it("aceita a faixa toda, inclusive acima do antigo teto de 1500", () => {
    expect(isValidArea(20)).toBe(true);
    expect(isValidArea(1500)).toBe(true);
    // O caso do relato: 3.000 m² era impossível de informar.
    expect(isValidArea(3000)).toBe(true);
    expect(isValidArea(AREA_MAX)).toBe(true);
  });

  it("recusa o que não é área", () => {
    expect(isValidArea(null)).toBe(false);
    expect(isValidArea(0)).toBe(false);
    expect(isValidArea(AREA_MAX + 1)).toBe(false);
  });
});

describe("areaSliderMax", () => {
  it("usa o teto do tipo quando a área cabe nele", () => {
    expect(areaSliderMax(120, "apartment")).toBe(AREA_SLIDER_CEILING.apartment);
    expect(areaSliderMax(400, "house")).toBe(AREA_SLIDER_CEILING.house);
  });

  it("dá ao lote uma régua de outra ordem de grandeza", () => {
    expect(areaSliderMax(3000, "land")).toBe(AREA_SLIDER_CEILING.land);
    expect(areaSliderMax(3000, "land")).toBeGreaterThan(areaSliderMax(3000, "apartment"));
  });

  it("expande quando a área digitada passa do teto — o cursor não fica na ponta", () => {
    expect(areaSliderMax(3000, "apartment")).toBe(5000);
    expect(areaSliderMax(1600, "apartment")).toBe(2000);
    expect(areaSliderMax(12_000, "land")).toBe(20_000);
  });

  it("nunca passa do máximo aceito", () => {
    expect(areaSliderMax(AREA_MAX, "land")).toBe(AREA_MAX);
    expect(areaSliderMax(AREA_MAX * 10, "land")).toBe(AREA_MAX);
  });

  it("a área digitada sempre cabe na régua — é o que o antigo 1500 não garantia", () => {
    const tipos = ["apartment", "house", "penthouse", "commercial", "store", "land", "desconhecido"];
    for (const tipo of tipos) {
      for (const area of [10, 120, 1499, 1500, 1501, 4200, 9999, 45_000, AREA_MAX]) {
        expect(areaSliderMax(area, tipo)).toBeGreaterThanOrEqual(area);
      }
    }
  });

  it("tipo desconhecido tem um teto próprio em vez de quebrar", () => {
    expect(areaSliderMax(100, "coisa-nova")).toBeGreaterThan(0);
  });
});

describe("areaSliderStep", () => {
  it("passo fino na faixa residencial, grosso na de terreno", () => {
    expect(areaSliderStep(1000)).toBe(5);
    expect(areaSliderStep(20_000)).toBe(50);
  });

  it("a extremidade da régua sempre cai sobre um passo", () => {
    for (const area of [120, 1500, 3000, 12_000, AREA_MAX]) {
      for (const tipo of ["apartment", "land", "store"]) {
        const max = areaSliderMax(area, tipo);
        expect(max % areaSliderStep(max)).toBe(0);
      }
    }
  });
});
