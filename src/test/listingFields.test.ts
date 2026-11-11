import { describe, it, expect } from "vitest";
import {
  formatCurrencyInput,
  parseCurrencyInput,
  formatAreaInput,
  parseArea,
  areaToM2,
  isValidArea,
  formatAreaDisplay,
  AREA_MAX,
  M2_PER_HECTARE,
  FLOOR_OPTIONS,
  FLOOR_MAX,
  FLOOR_ABOVE_MAX,
  parseFloor,
  isValidFloor,
  clampDescription,
  DESCRIPTION_MAX,
  MAX_PHOTOS,
} from "@/lib/listingFields";

describe("dinheiro", () => {
  it("mascara por centavos enquanto digita", () => {
    expect(formatCurrencyInput("")).toBe("");
    expect(formatCurrencyInput("1")).toBe("R$ 0,01");
    expect(formatCurrencyInput("150")).toBe("R$ 1,50");
    expect(formatCurrencyInput("150000")).toBe("R$ 1.500,00");
    expect(formatCurrencyInput("20000000")).toBe("R$ 200.000,00");
  });

  it("sempre traz duas casas decimais — era inteiro cru no print", () => {
    expect(formatCurrencyInput("200000")).toMatch(/,\d{2}$/);
  });

  it("ignora o que não é dígito", () => {
    expect(formatCurrencyInput("R$ 1.500,00")).toBe("R$ 1.500,00");
    expect(formatCurrencyInput("abc150000")).toBe("R$ 1.500,00");
  });

  it("é idempotente — reaplicar a máscara não muda o valor", () => {
    const once = formatCurrencyInput("150000");
    expect(formatCurrencyInput(once)).toBe(once);
  });

  it("converte de volta para número", () => {
    expect(parseCurrencyInput("R$ 1.500,00")).toBe(1500);
    expect(parseCurrencyInput("R$ 200.000,00")).toBe(200000);
    expect(parseCurrencyInput("")).toBe(0);
  });
});

describe("área", () => {
  it("aceita até duas casas decimais", () => {
    expect(formatAreaInput("360")).toBe("360");
    expect(formatAreaInput("360,55")).toBe("360,55");
    expect(formatAreaInput("360,555")).toBe("360,55");
  });

  it("aceita ponto como vírgula — o teclado numérico manda ponto", () => {
    expect(formatAreaInput("360.5")).toBe("360,5");
  });

  it("mantém só a primeira vírgula", () => {
    expect(formatAreaInput("360,5,5")).toBe("360,55");
  });

  it("descarta letras", () => {
    expect(formatAreaInput("360m2")).toBe("3602");
    expect(formatAreaInput("abc")).toBe("");
  });

  it("converte para número", () => {
    expect(parseArea("360,55")).toBe(360.55);
    expect(parseArea("1.234,56")).toBe(1234.56);
    expect(parseArea("")).toBeNull();
    expect(parseArea("abc")).toBeNull();
  });

  it("converte hectare para m² — é como o banco guarda", () => {
    expect(areaToM2("1", "ha")).toBe(M2_PER_HECTARE);
    expect(areaToM2("2,5", "ha")).toBe(25_000);
    expect(areaToM2("360", "m2")).toBe(360);
  });

  it("rejeita a área absurda do teste de mesa", () => {
    // 213.123 m² é o dobro do Maracanã, digitado como área interna.
    expect(isValidArea("213123", "m2")).toBe(true); // cabe no teto de m²…
    expect(isValidArea("213123", "ha")).toBe(false); // …mas não em hectares.
    expect(isValidArea(String(AREA_MAX.m2 + 1), "m2")).toBe(false);
  });

  it("rejeita zero e negativo", () => {
    expect(isValidArea("0")).toBe(false);
    expect(isValidArea("")).toBe(false);
  });

  it("formata para exibição na unidade pedida", () => {
    expect(formatAreaDisplay(360)).toBe("360 m²");
    expect(formatAreaDisplay(25_000, "ha")).toBe("2,5 ha");
  });
});

describe("andar", () => {
  it("oferece térreo, 1..99 e o degrau 99+", () => {
    expect(FLOOR_OPTIONS[0]).toEqual({ value: "0", label: "Térreo" });
    expect(FLOOR_OPTIONS.at(-1)).toEqual({ value: FLOOR_ABOVE_MAX, label: FLOOR_ABOVE_MAX });
    // Térreo + 99 andares + o degrau final.
    expect(FLOOR_OPTIONS).toHaveLength(FLOOR_MAX + 2);
  });

  it("não oferece nada acima de 99 — o prédio mais alto do Brasil tem 81", () => {
    const numericos = FLOOR_OPTIONS.map(o => Number(o.value)).filter(Number.isFinite);
    expect(Math.max(...numericos)).toBe(FLOOR_MAX);
  });

  it("converte para número", () => {
    expect(parseFloor("0")).toBe(0);
    expect(parseFloor("12")).toBe(12);
    expect(parseFloor(FLOOR_ABOVE_MAX)).toBe(FLOOR_MAX);
    expect(parseFloor("")).toBeNull();
  });

  it("rejeita o andar gigante do teste de mesa", () => {
    expect(isValidFloor("21213123")).toBe(false);
    expect(isValidFloor("12")).toBe(true);
    expect(isValidFloor("")).toBe(true); // vazio é "não informado"
  });
});

describe("descrição", () => {
  it("corta em 500 caracteres", () => {
    expect(clampDescription("a".repeat(900))).toHaveLength(DESCRIPTION_MAX);
    expect(clampDescription("curta")).toBe("curta");
  });

  it("não quebra com vazio", () => {
    expect(clampDescription("")).toBe("");
    expect(clampDescription(undefined as unknown as string)).toBe("");
  });
});

describe("fotos", () => {
  it("permite 30 por anúncio — eram 10, pouco para alto padrão", () => {
    expect(MAX_PHOTOS).toBe(30);
  });
});
