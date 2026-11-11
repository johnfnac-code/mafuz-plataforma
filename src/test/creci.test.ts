import { describe, it, expect } from "vitest";
import {
  formatCreci,
  isValidCreci,
  formatCreciJ,
  isValidCreciJ,
  CRECI_MIN_DIGITS,
  CRECI_MAX_DIGITS,
} from "@/lib/creci";

describe("formatCreci", () => {
  it("mantém apenas dígitos", () => {
    expect(formatCreci("41880")).toBe("41880");
    expect(formatCreci("CRECI-MG 41.880")).toBe("41880");
    expect(formatCreci("  12 345  ")).toBe("12345");
  });

  it("corta no máximo de dígitos — o caso do teste de mesa", () => {
    expect(formatCreci("123123213213213")).toBe("123123");
    expect(formatCreci("9".repeat(40))).toHaveLength(CRECI_MAX_DIGITS);
  });

  it("descarta a UF colada junto", () => {
    // "MG" some; sobra o número que o servidor compara com o OCR.
    expect(formatCreci("MG12345")).toBe("12345");
  });

  it("é idempotente", () => {
    const once = formatCreci("CRECI 41.880/MG");
    expect(formatCreci(once)).toBe(once);
  });

  it("nunca ultrapassa o limite, qualquer que seja a entrada", () => {
    for (const entrada of ["", "abc", "1", "1234567890123456789"]) {
      expect(formatCreci(entrada).length).toBeLessThanOrEqual(CRECI_MAX_DIGITS);
    }
  });
});

describe("isValidCreci", () => {
  it("aceita de 4 a 6 dígitos", () => {
    expect(isValidCreci("1234")).toBe(true);
    expect(isValidCreci("41880")).toBe(true);
    expect(isValidCreci("123456")).toBe(true);
  });

  it("rejeita curto demais", () => {
    expect(isValidCreci("")).toBe(false);
    expect(isValidCreci("1")).toBe(false);
    expect(isValidCreci("123")).toBe(false);
    expect("123".length).toBeLessThan(CRECI_MIN_DIGITS);
  });

  it("rejeita longo demais", () => {
    expect(isValidCreci("1234567")).toBe(false);
    expect(isValidCreci("123123213213213")).toBe(false);
  });

  it("rejeita dígito repetido", () => {
    expect(isValidCreci("0000")).toBe(false);
    expect(isValidCreci("111111")).toBe(false);
  });

  it("valida o que formatCreci produz a partir de entrada suja", () => {
    expect(isValidCreci(formatCreci("CRECI-MG 41.880"))).toBe(true);
  });
});

describe("CRECI-J", () => {
  it("prefixa J- quando há número", () => {
    expect(formatCreciJ("12345")).toBe("J-12345");
    expect(formatCreciJ("J-12345")).toBe("J-12345");
    expect(formatCreciJ("")).toBe("");
  });

  it("corta o excesso como o CRECI de pessoa física", () => {
    expect(formatCreciJ("123123213213213")).toBe("J-123123");
  });

  it("valida a mesma faixa de dígitos", () => {
    expect(isValidCreciJ("J-12345")).toBe(true);
    expect(isValidCreciJ("J-123")).toBe(false);
  });
});
