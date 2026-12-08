/**
 * Prova de aceite (camada de segurança trazida da Windoor, adaptada à MAFUZ).
 *
 * Cada aceite grava a versão e o SHA-256 do texto que a pessoa leu
 * (Termos de Uso e Política de Privacidade, de src/data/institutional.ts).
 * O banco confere a versão e o hash contra `termos_versoes` antes de gravar:
 * texto mudado sem versão nova é recusado, e prova falsa não entra.
 *
 * MUDOU O TEXTO? Três passos (src/test/consentimento.test.ts cobra os dois primeiros):
 *   1. nova `versao` e novo `sha256` em src/data/institutional.versoes.ts;
 *   2. migração inserindo a mesma linha em `termos_versoes`;
 *   3. quem já aceitou passa a ver o aviso de novo aceite ao entrar.
 */
import { supabase } from "@/integrations/supabase/client";
import { INSTITUTIONAL_DOCS, type InstitutionalDoc } from "@/data/institutional";
import { VERSOES_DOS_TERMOS, type DocumentoAceito } from "@/data/institutional.versoes";

export type { DocumentoAceito };
export const DOCUMENTOS_ACEITOS: DocumentoAceito[] = ["termos", "privacidade"];

const rpc = supabase.rpc as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

/** O que entra no hash: exatamente o que a pessoa lê. */
export const conteudoCanonico = (doc: InstitutionalDoc): string =>
  JSON.stringify({ titulo: doc.title, subtitulo: doc.subtitle, secoes: doc.sections.map((s) => [s.h, s.p]) });

export const sha256Hex = async (texto: string): Promise<string> => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
};

export const MENSAGEM_ACEITE_NAO_REGISTRADO = "Não conseguimos registrar o seu aceite. Confira a conexão e tente de novo.";

/** Registra o aceite da versão vigente de cada documento. Exige sessão. */
export async function registrarAceites(tela: string, documentos: DocumentoAceito[] = DOCUMENTOS_ACEITOS): Promise<void> {
  for (const documento of documentos) {
    const sha256 = await sha256Hex(conteudoCanonico(INSTITUTIONAL_DOCS[documento]));
    const { error } = await rpc("registrar_consentimento", {
      p_documento: documento,
      p_versao: VERSOES_DOS_TERMOS[documento].versao,
      p_sha256: sha256,
      p_tela: tela,
    });
    if (error) throw new Error(MENSAGEM_ACEITE_NAO_REGISTRADO);
  }
}

/** Documentos cuja versão vigente esta conta ainda não aceitou. */
export async function aceitesPendentes(): Promise<DocumentoAceito[]> {
  const { data, error } = await rpc("mafuz_aceites_pendentes");
  if (error || !Array.isArray(data)) return [];
  return (data as Array<{ documento: string }>).map((d) => d.documento).filter((d): d is DocumentoAceito => d === "termos" || d === "privacidade");
}
