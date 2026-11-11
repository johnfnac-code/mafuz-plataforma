import { describe, it, expect } from "vitest";
import {
  checkPassword,
  isStrongPassword,
  passwordStrength,
  PASSWORD_RULES,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_RECOMMENDED_LENGTH,
} from "@/lib/passwordPolicy";

describe("checkPassword", () => {
  it("aprova senha com tamanho, maiúscula, minúscula, número e símbolo", () => {
    const r = checkPassword("Senha@2026");
    expect(r.valid).toBe(true);
    expect(r.failed).toEqual([]);
    expect(r.message).toBeNull();
  });

  it("reprova a senha fraca que passou no teste de mesa", () => {
    // Antes o mínimo era 6 caracteres sem exigência de composição.
    expect(isStrongPassword("123456")).toBe(false);
    expect(isStrongPassword("senha123")).toBe(false);
  });

  it("aponta exatamente qual regra faltou", () => {
    expect(checkPassword("senha@2026").failed).toEqual(["uppercase"]);
    expect(checkPassword("SENHA@2026").failed).toEqual(["lowercase"]);
    expect(checkPassword("Senha@abc").failed).toEqual(["number"]);
    expect(checkPassword("Senha2026").failed).toEqual(["symbol"]);
    expect(checkPassword("Se@1").failed).toEqual(["length"]);
  });

  it("exige o mínimo de caracteres", () => {
    const curta = "Aa1@" + "b".repeat(PASSWORD_MIN_LENGTH - 5);
    expect(curta.length).toBe(PASSWORD_MIN_LENGTH - 1);
    expect(isStrongPassword(curta)).toBe(false);

    const noLimite = curta + "c";
    expect(noLimite.length).toBe(PASSWORD_MIN_LENGTH);
    expect(isStrongPassword(noLimite)).toBe(true);
  });

  it("recusa acima do máximo", () => {
    const gigante = "Aa1@" + "b".repeat(PASSWORD_MAX_LENGTH);
    const r = checkPassword(gigante);
    expect(r.valid).toBe(false);
    expect(r.failed).toContain("max");
  });

  it("não trata letra acentuada como símbolo", () => {
    expect(checkPassword("Senhaç123").failed).toEqual(["symbol"]);
    expect(isStrongPassword("Senhaç123!")).toBe(true);
  });

  it("aceita variedade de símbolos", () => {
    for (const s of ["@", "#", "$", "!", "*", "%", "&", "-", "_", "?", "."]) {
      expect(isStrongPassword(`Senha123${s}`)).toBe(true);
    }
  });

  it("não quebra com entrada vazia ou nula", () => {
    expect(checkPassword("").valid).toBe(false);
    expect(checkPassword(undefined as unknown as string).valid).toBe(false);
  });
});

describe("PASSWORD_RULES", () => {
  it("cada regra tem id único e é aplicável isoladamente", () => {
    const ids = PASSWORD_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(PASSWORD_RULES.every((r) => r.label.length > 0)).toBe(true);
  });

  it("a checklist da UI cobre todas as regras avaliadas", () => {
    const senhaBoa = "Senha@2026";
    expect(PASSWORD_RULES.every((r) => r.test(senhaBoa))).toBe(true);
    expect(checkPassword(senhaBoa).valid).toBe(true);
  });
});

describe("passwordStrength", () => {
  it("classifica senha trivial como fraca", () => {
    expect(passwordStrength("123456")).toBe("weak");
    expect(passwordStrength("abc")).toBe("weak");
  });

  it("classifica senha válida porém curta como boa", () => {
    const valida = "Senha@26";
    expect(valida.length).toBe(PASSWORD_MIN_LENGTH);
    expect(passwordStrength(valida)).toBe("medium");
  });

  it("classifica senha válida e longa como forte", () => {
    const longa = "Minha@Senha2026";
    expect(longa.length).toBeGreaterThanOrEqual(PASSWORD_RECOMMENDED_LENGTH);
    expect(passwordStrength(longa)).toBe("strong");
  });

  it("senha inválida nunca é forte, mesmo longuíssima", () => {
    expect(passwordStrength("a".repeat(40))).not.toBe("strong");
  });
});
