import { describe, it, expect } from "vitest";
import {
  formatCNPJ,
  isValidCNPJ,
  cnpjDigits,
  CNPJ_DIGITS,
  CNPJ_MAX_LENGTH,
  CNPJ_PLACEHOLDER,
} from "@/lib/cnpj";

// CNPJs com dígitos verificadores válidos (empresas públicas, dado aberto).
const VALIDOS = [
  "11.222.333/0001-81",
  "34.028.316/0001-03", // Correios
  "00.000.000/0001-91", // Banco do Brasil
];

describe("formatCNPJ", () => {
  it("mascara progressivamente enquanto digita", () => {
    expect(formatCNPJ("11")).toBe("11");
    expect(formatCNPJ("11222")).toBe("11.222");
    expect(formatCNPJ("11222333")).toBe("11.222.333");
    expect(formatCNPJ("112223330001")).toBe("11.222.333/0001");
    expect(formatCNPJ("11222333000181")).toBe("11.222.333/0001-81");
  });

  it("corta o excesso — o caso do teste de mesa", () => {
    // 21 dígitos digitados no cadastro de imobiliária.
    expect(formatCNPJ("123213213123213123213")).toBe("12.321.321/3123-21");
    expect(cnpjDigits(formatCNPJ("9".repeat(40)))).toHaveLength(CNPJ_DIGITS);
  });

  it("descarta letras e pontuação colada", () => {
    expect(formatCNPJ("CNPJ 11.222.333/0001-81")).toBe("11.222.333/0001-81");
  });

  it("é idempotente", () => {
    const uma = formatCNPJ("11222333000181");
    expect(formatCNPJ(uma)).toBe(uma);
  });

  it("nunca passa do maxLength do input", () => {
    for (const entrada of ["", "1", "abc", "1".repeat(50)]) {
      expect(formatCNPJ(entrada).length).toBeLessThanOrEqual(CNPJ_MAX_LENGTH);
    }
    expect(CNPJ_PLACEHOLDER).toHaveLength(CNPJ_MAX_LENGTH);
  });
});

describe("isValidCNPJ", () => {
  it("aceita CNPJ com verificadores corretos, com ou sem máscara", () => {
    for (const cnpj of VALIDOS) {
      expect(isValidCNPJ(cnpj)).toBe(true);
      expect(isValidCNPJ(cnpjDigits(cnpj))).toBe(true);
    }
  });

  it("rejeita quantidade errada de dígitos", () => {
    expect(isValidCNPJ("")).toBe(false);
    expect(isValidCNPJ("1122233300018")).toBe(false);  // 13
    expect(isValidCNPJ("112223330001811")).toBe(false); // 15
  });

  it("rejeita verificador errado", () => {
    expect(isValidCNPJ("11.222.333/0001-82")).toBe(false);
    expect(isValidCNPJ("11.222.333/0001-11")).toBe(false);
  });

  it("rejeita dígito repetido — preenchimento de teste", () => {
    expect(isValidCNPJ("11.111.111/1111-11")).toBe(false);
    expect(isValidCNPJ("00000000000000")).toBe(false);
  });

  it("rejeita o valor que o teste real gravou", () => {
    expect(isValidCNPJ("123213213123213123213")).toBe(false);
  });
});
