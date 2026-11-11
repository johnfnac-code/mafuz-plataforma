import { describe, it, expect } from "vitest";
import {
  formatYear,
  parseYear,
  isValidYear,
  clampYear,
  YEAR_DIGITS,
  YEAR_MIN,
  yearMax,
} from "@/lib/yearBuilt";

// Data fixa: senão o teste do limite superior muda de resultado no ano que vem.
const AGORA = new Date("2026-09-08T12:00:00Z");

describe("formatYear", () => {
  it("corta o ano gigante do teste de mesa", () => {
    expect(formatYear("123213123213123116")).toBe("1232");
    expect(formatYear("123213123213123116")).toHaveLength(YEAR_DIGITS);
  });

  it("mantém ano normal intacto", () => {
    expect(formatYear("2015")).toBe("2015");
    expect(formatYear(2015)).toBe("2015");
  });

  it("aceita digitação parcial sem atrapalhar", () => {
    expect(formatYear("2")).toBe("2");
    expect(formatYear("20")).toBe("20");
    expect(formatYear("201")).toBe("201");
  });

  it("descarta separadores, letras e sinais", () => {
    expect(formatYear("2.015")).toBe("2015");
    expect(formatYear("ano 2015")).toBe("2015");
    expect(formatYear("-2015")).toBe("2015");
    expect(formatYear("20e5")).toBe("205");
  });

  it("lida com vazio e nulo", () => {
    expect(formatYear("")).toBe("");
    expect(formatYear(null as unknown as string)).toBe("");
    expect(formatYear(undefined as unknown as string)).toBe("");
  });

  it("é idempotente", () => {
    const once = formatYear("123213123213123116");
    expect(formatYear(once)).toBe(once);
  });
});

describe("parseYear", () => {
  it("só devolve número com os 4 dígitos completos", () => {
    expect(parseYear("201")).toBeUndefined();
    expect(parseYear("2015")).toBe(2015);
  });

  it("devolve o ano cortado, nunca o número gigante", () => {
    expect(parseYear("123213123213123116")).toBe(1232);
  });
});

describe("isValidYear", () => {
  it("aceita anos plausíveis", () => {
    expect(isValidYear("2015", AGORA)).toBe(true);
    expect(isValidYear(String(YEAR_MIN), AGORA)).toBe(true);
  });

  it("aceita lançamento com entrega futura próxima", () => {
    expect(isValidYear(String(yearMax(AGORA)), AGORA)).toBe(true);
  });

  it("recusa ano antigo demais para avaliação urbana", () => {
    expect(isValidYear("1899", AGORA)).toBe(false);
    expect(isValidYear("1232", AGORA)).toBe(false);
  });

  it("recusa futuro distante", () => {
    expect(isValidYear(String(yearMax(AGORA) + 1), AGORA)).toBe(false);
    expect(isValidYear("9999", AGORA)).toBe(false);
  });

  it("recusa ano incompleto", () => {
    expect(isValidYear("20", AGORA)).toBe(false);
    expect(isValidYear("", AGORA)).toBe(false);
  });
});

describe("clampYear", () => {
  it("prende dentro do intervalo", () => {
    expect(clampYear("1232", AGORA)).toBe(YEAR_MIN);
    expect(clampYear("9999", AGORA)).toBe(yearMax(AGORA));
    expect(clampYear("2015", AGORA)).toBe(2015);
  });

  it("devolve undefined quando não há ano completo", () => {
    expect(clampYear("", AGORA)).toBeUndefined();
    expect(clampYear("20", AGORA)).toBeUndefined();
  });

  it("protege o ano vindo da URL (?year=)", () => {
    // A calculadora lê ?year= sem validar; valor absurdo virava depreciação absurda.
    expect(clampYear("123213123213123116", AGORA)).toBe(YEAR_MIN);
  });
});
