/**
 * Erros do Supabase — o toast "Erro / [object Object]".
 *
 * O que o supabase-js devolve em `{ error }` é um objeto simples
 * `{ message, details, hint, code }`, NÃO uma instância de Error. Todo `catch`
 * escrito como `err instanceof Error ? err.message : String(err)` caía no
 * `String(err)` e mostrava "[object Object]" — foi o que apareceu ao criar
 * acesso de equipe. O erro do banco estava certo; a tela é que não sabia lê-lo.
 *
 * A segunda metade: o front sobe antes da migration. Quando a coluna nova ainda
 * não existe o Postgres responde 42703 e a operação inteira falha por causa de
 * um campo acessório — um cadastro completo perdido por duas letras de UF.
 */

import { describe, expect, it, vi } from "vitest";
import {
  dbErrorMessage,
  dbErrorCode,
  isUndefinedColumn,
  omitKeys,
  writeWithOptionalColumns,
  UNDEFINED_COLUMN,
} from "@/lib/dbError";

/** Erro como o PostgREST devolve: objeto simples, sem prototype de Error. */
const erroPostgrest = (over: Record<string, unknown> = {}) => ({
  message: "column agency_brokers.role does not exist",
  details: null,
  hint: null,
  code: UNDEFINED_COLUMN,
  ...over,
});

describe("dbErrorMessage", () => {
  it("lê o erro do supabase — o caso do '[object Object]'", () => {
    const msg = dbErrorMessage(erroPostgrest());
    expect(msg).toBe("column agency_brokers.role does not exist");
    expect(msg).not.toContain("[object Object]");
  });

  it("nunca devolve '[object Object]', qualquer que seja a entrada", () => {
    const entradas = [
      erroPostgrest(),
      {},
      { code: "23505" },
      { foo: "bar" },
      new Error("falhou"),
      "texto solto",
      null,
      undefined,
      42,
    ];
    for (const e of entradas) {
      expect(dbErrorMessage(e)).not.toContain("[object Object]");
      expect(dbErrorMessage(e).trim()).not.toBe("");
    }
  });

  it("junta details e hint quando existem — é onde o Postgres explica", () => {
    const msg = dbErrorMessage(erroPostgrest({
      message: "new row violates check constraint",
      details: 'Failing row contains (Corretor).',
      hint: null,
    }));
    expect(msg).toContain("check constraint");
    expect(msg).toContain("Failing row");
  });

  it("cai no código quando não há texto nenhum", () => {
    expect(dbErrorMessage({ code: "23505" })).toBe("Erro 23505");
  });

  it("usa o fallback quando não há nada aproveitável", () => {
    expect(dbErrorMessage({}, "Não foi possível criar o acesso.")).toBe("Não foi possível criar o acesso.");
    expect(dbErrorMessage(null, "padrão")).toBe("padrão");
  });

  it("continua lendo Error de verdade", () => {
    expect(dbErrorMessage(new Error("sessão expirada"))).toBe("sessão expirada");
  });
});

describe("dbErrorCode / isUndefinedColumn", () => {
  it("reconhece coluna inexistente pelo código", () => {
    expect(dbErrorCode(erroPostgrest())).toBe("42703");
    expect(isUndefinedColumn(erroPostgrest())).toBe(true);
  });

  it("reconhece pela mensagem quando o código se perdeu no caminho", () => {
    expect(isUndefinedColumn({ message: 'column profiles.city_uf does not exist' })).toBe(true);
  });

  it("não confunde com outros erros", () => {
    expect(isUndefinedColumn(erroPostgrest({ code: "23505", message: "duplicate key" }))).toBe(false);
    expect(isUndefinedColumn(new Error("timeout"))).toBe(false);
    expect(isUndefinedColumn(null)).toBe(false);
  });
});

describe("omitKeys", () => {
  it("remove só o que foi pedido", () => {
    expect(omitKeys({ a: 1, b: 2, c: 3 }, ["b"])).toEqual({ a: 1, c: 3 });
  });

  it("não altera o original", () => {
    const original = { a: 1, city_uf: "MG" };
    omitKeys(original, ["city_uf"]);
    expect(original).toEqual({ a: 1, city_uf: "MG" });
  });
});

describe("writeWithOptionalColumns", () => {
  it("grava normalmente quando a coluna existe", async () => {
    const run = vi.fn().mockResolvedValue({ error: null });
    const r = await writeWithOptionalColumns(run, { nome: "Ana", city_uf: "RJ" }, ["city_uf"]);

    expect(r.error).toBeNull();
    expect(r.dropped).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({ nome: "Ana", city_uf: "RJ" });
  });

  it("repete sem o campo novo quando o banco não tem a coluna", async () => {
    const run = vi.fn()
      .mockResolvedValueOnce({ error: erroPostgrest({ message: "column profiles.city_uf does not exist" }) })
      .mockResolvedValueOnce({ error: null });

    const r = await writeWithOptionalColumns(run, { nome: "Ana", city_uf: "RJ" }, ["city_uf"]);

    expect(r.error).toBeNull();
    expect(r.dropped).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    // A segunda tentativa preserva tudo menos a coluna ausente: o cadastro
    // conclui, só sem a UF.
    expect(run).toHaveBeenLastCalledWith({ nome: "Ana" });
  });

  it("não mascara outros erros — RLS continua falhando de verdade", async () => {
    const rls = erroPostgrest({ code: "42501", message: "new row violates row-level security policy" });
    const run = vi.fn().mockResolvedValue({ error: rls });

    const r = await writeWithOptionalColumns(run, { nome: "Ana", city_uf: "RJ" }, ["city_uf"]);

    expect(r.error).toBe(rls);
    expect(r.dropped).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("devolve o erro da segunda tentativa quando ela também falha", async () => {
    const segundo = erroPostgrest({ code: "23505", message: "duplicate key" });
    const run = vi.fn()
      .mockResolvedValueOnce({ error: erroPostgrest() })
      .mockResolvedValueOnce({ error: segundo });

    const r = await writeWithOptionalColumns(run, { a: 1, city_uf: "RJ" }, ["city_uf"]);
    expect(r.error).toBe(segundo);
    expect(r.dropped).toBe(true);
  });
});
