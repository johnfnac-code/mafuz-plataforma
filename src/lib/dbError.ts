/**
 * Erros do Supabase/PostgREST — leitura e tolerância a migration pendente.
 *
 * ── POR QUE ISTO EXISTE ────────────────────────────────────────────────────
 * O que o supabase-js devolve em `{ error }` NÃO é um `Error`: é um objeto
 * simples `{ message, details, hint, code }`. Todo `catch` escrito como
 *
 *     err instanceof Error ? err.message : String(err)
 *
 * cai no `String(err)` e mostra ao usuário **"[object Object]"** — foi
 * exatamente o que apareceu no toast de "Criar acesso". O erro estava correto;
 * a tela é que não sabia lê-lo.
 *
 * ── A SEGUNDA METADE DO PROBLEMA ───────────────────────────────────────────
 * O front sobe antes da migration. Quando a coluna nova ainda não existe, o
 * Postgres responde 42703 (undefined_column) e o SELECT/INSERT inteiro falha —
 * a tela quebra por causa de um campo acessório. `src/lib/agency.ts` já tratava
 * isso à mão (a constante UNDEFINED_COLUMN nasceu lá); aqui a lógica vira
 * utilitário para os outros pontos que passaram a depender de coluna nova
 * (`agency_brokers.role`, `profiles.city_uf`, `agency_profiles.city_uf`).
 */

/** 42703 = undefined_column. Coluna que a migration ainda não criou. */
export const UNDEFINED_COLUMN = "42703";

/** Formato do erro do PostgREST — objeto simples, nunca uma instância de Error. */
export interface PostgrestLikeError {
  message?: string;
  details?: string | null;
  hint?: string | null;
  code?: string;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;

/**
 * Mensagem legível de qualquer coisa que chegue num `catch`: Error, erro do
 * PostgREST, string ou objeto inesperado. Nunca devolve "[object Object]".
 */
export const dbErrorMessage = (err: unknown, fallback = "Erro inesperado."): string => {
  if (!err) return fallback;
  if (typeof err === "string") return err.trim() || fallback;
  if (err instanceof Error && err.message) return err.message;

  const obj = asRecord(err);
  if (obj) {
    const partes = [obj.message, obj.details, obj.hint]
      .filter((p): p is string => typeof p === "string" && p.trim().length > 0);
    if (partes.length) return partes.join(" — ");
    if (typeof obj.code === "string" && obj.code) return `Erro ${obj.code}`;
  }

  return fallback;
};

/** Código do erro, quando houver (ex.: "42703", "23505"). */
export const dbErrorCode = (err: unknown): string | null => {
  const obj = asRecord(err);
  return obj && typeof obj.code === "string" ? obj.code : null;
};

/**
 * O erro é "coluna não existe"? Checa o código e também a mensagem, porque
 * nem toda camada preserva o `code` (o PostgREST devolve, uma edge function
 * repassando o erro como texto não).
 */
export const isUndefinedColumn = (err: unknown): boolean => {
  if (dbErrorCode(err) === UNDEFINED_COLUMN) return true;
  return /column .* does not exist|does not exist on/i.test(dbErrorMessage(err, ""));
};

/**
 * Remove de um payload as chaves cuja coluna ainda não existe no banco.
 * Usado para repetir a escrita sem o campo novo quando o 42703 aparece —
 * o cadastro conclui e só o campo acessório fica de fora, em vez de a ação
 * inteira falhar por causa de uma migration pendente.
 */
export const omitKeys = <T extends Record<string, unknown>>(
  payload: T,
  keys: readonly string[],
): Record<string, unknown> => {
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (!keys.includes(k)) saida[k] = v;
  }
  return saida;
};

/**
 * Executa uma escrita e, se o banco reclamar de coluna inexistente, repete sem
 * os campos opcionais.
 *
 * O caso concreto: `profiles.city_uf` e `agency_profiles.city_uf` nasceram numa
 * migration que pode não ter rodado ainda. Sem este cuidado, um cadastro
 * inteiro (nome, telefone, e-mail, consentimento LGPD) falha porque a sigla do
 * estado não tinha onde ser gravada — o usuário perde o preenchimento por causa
 * de duas letras acessórias.
 *
 * `run` recebe o payload e devolve o resultado do supabase-js. `dropped` diz se
 * a segunda tentativa foi usada, para quem chamou poder avisar (ou registrar).
 *
 * O retorno de `run` é `PromiseLike`, não `Promise`: o query builder do
 * supabase-js é um thenable que só vira Promise quando aguardado, e exigir
 * `Promise` aqui rejeitaria toda chamada direta como `db.from(x).insert(y)`.
 */
export const writeWithOptionalColumns = async (
  run: (payload: Record<string, unknown>) => PromiseLike<{ error: unknown }>,
  payload: Record<string, unknown>,
  optional: readonly string[],
): Promise<{ error: unknown; dropped: boolean }> => {
  const primeira = await run(payload);
  if (primeira.error && isUndefinedColumn(primeira.error)) {
    const segunda = await run(omitKeys(payload, optional));
    return { error: segunda.error, dropped: true };
  }
  return { error: primeira.error, dropped: false };
};
