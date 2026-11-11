import { describe, it, expect } from "vitest";
import {
  formatPhoneBR,
  isValidPhoneBR,
  phoneDigits,
  toE164BR,
  PHONE_MAX_DIGITS,
  PHONE_MAX_LENGTH,
} from "@/lib/phone";

describe("formatPhoneBR", () => {
  it("mascara progressivamente enquanto digita", () => {
    expect(formatPhoneBR("")).toBe("");
    expect(formatPhoneBR("3")).toBe("(3");
    expect(formatPhoneBR("31")).toBe("(31");
    expect(formatPhoneBR("319")).toBe("(31) 9");
    expect(formatPhoneBR("31999")).toBe("(31) 999");
    expect(formatPhoneBR("3199999")).toBe("(31) 9999-9");
  });

  it("formata celular como 5+4", () => {
    expect(formatPhoneBR("31999999999")).toBe("(31) 99999-9999");
  });

  it("formata fixo como 4+4", () => {
    expect(formatPhoneBR("3133334444")).toBe("(31) 3333-4444");
  });

  it("corta o excesso — é o que impede o número gigante do teste de mesa", () => {
    const lixo = "41555253525352352535253523525352 35";
    const out = formatPhoneBR(lixo);
    expect(phoneDigits(out)).toHaveLength(PHONE_MAX_DIGITS);
    expect(out).toBe("(41) 55525-3525");
    expect(out.length).toBeLessThanOrEqual(PHONE_MAX_LENGTH);
  });

  it("nunca ultrapassa PHONE_MAX_LENGTH, qualquer que seja a entrada", () => {
    for (const entrada of ["9".repeat(60), "(((31)))999999999999", "31 9 9999 9999 9999"]) {
      expect(formatPhoneBR(entrada).length).toBeLessThanOrEqual(PHONE_MAX_LENGTH);
    }
  });

  it("descarta letras e símbolos colados", () => {
    expect(formatPhoneBR("+55 (31) 99999-9999")).toBe("(55) 31999-9999");
    expect(formatPhoneBR("abc31def99999ghi9999")).toBe("(31) 99999-9999");
  });

  it("é idempotente sobre o próprio resultado", () => {
    const once = formatPhoneBR("31999999999");
    expect(formatPhoneBR(once)).toBe(once);
  });

  it("permite apagar caractere a caractere sem travar", () => {
    let valor = "(31) 99999-9999";
    const passos: string[] = [];
    while (valor.length > 0) {
      valor = formatPhoneBR(valor.slice(0, -1));
      passos.push(valor);
      if (passos.length > 30) break; // guarda contra loop infinito
    }
    expect(passos.at(-1)).toBe("");
    expect(passos.length).toBeLessThanOrEqual(20);
  });
});

describe("isValidPhoneBR", () => {
  it("aceita celular com 11 dígitos e nono dígito", () => {
    expect(isValidPhoneBR("(31) 99999-8888")).toBe(true);
    expect(isValidPhoneBR("11987654321")).toBe(true);
  });

  it("aceita fixo com 10 dígitos", () => {
    expect(isValidPhoneBR("(31) 3333-4444")).toBe(true);
    expect(isValidPhoneBR("2135551234")).toBe(true);
  });

  it("rejeita tamanho fora de 10/11", () => {
    expect(isValidPhoneBR("319999999")).toBe(false); // 9
    expect(isValidPhoneBR("319999999999")).toBe(false); // 12
    expect(isValidPhoneBR("")).toBe(false);
  });

  it("rejeita DDD inexistente", () => {
    expect(isValidPhoneBR("01999998888")).toBe(false);
    expect(isValidPhoneBR("10999998888")).toBe(false);
    expect(isValidPhoneBR("20999998888")).toBe(false);
  });

  it("exige o nono dígito no celular", () => {
    expect(isValidPhoneBR("31899998888")).toBe(false);
  });

  it("rejeita fixo começando em 8 ou 9 (faixa móvel)", () => {
    expect(isValidPhoneBR("3199998888")).toBe(false);
    expect(isValidPhoneBR("3122223333")).toBe(true);
  });

  it("rejeita dígito repetido — preenchimento de teste", () => {
    expect(isValidPhoneBR("11111111111")).toBe(false);
    expect(isValidPhoneBR("99999999999")).toBe(false);
  });
});

describe("toE164BR", () => {
  it("prefixa 55 quando válido", () => {
    expect(toE164BR("(31) 99999-8888")).toBe("5531999998888");
  });

  it("retorna null quando inválido", () => {
    expect(toE164BR("123")).toBeNull();
  });
});
