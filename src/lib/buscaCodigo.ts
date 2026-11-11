/**
 * Busca por código de imóvel nos filtros (site e painel).
 *
 * Aceita o código puro ("4521") e as formas que o cliente e a equipe digitam:
 * "cód 4521", "código: 4521", "#4521", "ref 4521", "AP-4521".
 * Também limpa a busca livre dos caracteres que quebram o filtro `.or()` do
 * PostgREST (vírgula, parênteses, %, *, aspas, dois-pontos, barra invertida).
 */

const PADRAO_CODIGO = /^\s*(?:c[oó]d(?:igo)?\.?\s*:?\s*|#\s*|ref\.?\s*:?\s*)?([a-z]{0,3}-?\d{2,8})\s*$/i;

/** Devolve o código procurado ou null quando a busca não é um código. */
export function codigoDaBusca(busca: string | null | undefined): string | null {
  const m = PADRAO_CODIGO.exec(String(busca ?? ""));
  return m ? m[1].toUpperCase() : null;
}

/** Busca livre segura para usar dentro de `.or()` do Supabase. */
export function limparBusca(busca: string | null | undefined): string {
  return String(busca ?? "")
    .replace(/[%,()*"'\\:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/** Só os dígitos do código (o Imoview guarda o código numérico em external_id). */
export function digitosDoCodigo(codigo: string): string {
  return codigo.replace(/\D/g, "");
}

/**
 * Monta o filtro `.or()` de imóveis: código exato quando a busca é um código,
 * senão busca livre nos campos de texto (incluindo o código, por trecho).
 */
export function filtroBuscaImoveis(busca: string, campos: string[]): string | null {
  const codigo = codigoDaBusca(busca);
  if (codigo) {
    const d = digitosDoCodigo(codigo);
    const alvos = new Set([codigo, d].filter(Boolean));
    return [...alvos].map((c) => `external_id.eq.${c}`).join(",");
  }
  const q = limparBusca(busca);
  if (!q) return null;
  const like = `%${q}%`;
  return [...campos, "external_id"].map((c) => `${c}.ilike.${like}`).join(",");
}

/** Versão para listas já carregadas no navegador. */
export function combinaCodigo(busca: string, codigoDoImovel: string | null | undefined): boolean {
  const codigo = codigoDaBusca(busca);
  if (!codigo || !codigoDoImovel) return false;
  const alvo = String(codigoDoImovel).toUpperCase();
  return alvo === codigo || alvo.replace(/\D/g, "") === digitosDoCodigo(codigo);
}
