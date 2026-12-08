import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { INSTITUTIONAL_DOCS } from "@/data/institutional";
import { VERSOES_DOS_TERMOS } from "@/data/institutional.versoes";
import { conteudoCanonico, sha256Hex } from "@/lib/consentimento";

/**
 * Mudou o texto dos Termos ou da Privacidade sem versão nova? Este teste falha.
 * Versão nova sem linha em `termos_versoes`? Também falha: o banco recusaria o aceite.
 */
describe("aceite versionado", () => {
  const migracoes = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");

  for (const doc of ["termos", "privacidade"] as const) {
    it(`${doc}: hash do texto = manifesto = migração`, async () => {
      const { versao, sha256 } = VERSOES_DOS_TERMOS[doc];
      expect(await sha256Hex(conteudoCanonico(INSTITUTIONAL_DOCS[doc]))).toBe(sha256);
      expect(migracoes.replace(/\s+/g, " ")).toContain(`('${doc}', '${versao}', '${sha256}')`);
    });
  }
});
