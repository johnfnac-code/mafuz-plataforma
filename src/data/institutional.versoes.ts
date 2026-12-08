/**
 * Versão vigente e SHA-256 de cada documento que a pessoa aceita.
 * Tem de bater com o texto de institutional.ts e com a tabela `termos_versoes`
 * (src/test/consentimento.test.ts confere as duas pontas).
 */
export type DocumentoAceito = "termos" | "privacidade";

export const VERSOES_DOS_TERMOS: Record<DocumentoAceito, { versao: string; sha256: string }> = {
  termos: { versao: "2026-12-08", sha256: "c6cb541efc94407daae20ec3600b44e8771157d96e7821bad8bab131125c9d87" },
  privacidade: { versao: "2026-12-08", sha256: "ed37a5e51cd26800cd1f52fe974b360f7ced0c9474ace5f96549de94c6c32853" },
};
