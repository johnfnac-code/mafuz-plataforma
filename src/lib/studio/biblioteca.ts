/**
 * Biblioteca do Studio, guardada no próprio aparelho (IndexedDB).
 * As imagens geradas vêm como data URL (alguns MB cada): localStorage não
 * comporta. O que vai para o site é publicado no anúncio; a biblioteca é o
 * rascunho de trabalho de quem criou.
 */
export type ModoStudio = "image" | "video" | "tour360" | "tour3d";
export type Criacao = { id: string; mode: ModoStudio; title: string; cover: string; photos: string[]; createdAt: string; settings: Record<string, unknown> };

const BANCO = "mafuz-studio";
const LOJA = "biblioteca";

const abrir = (): Promise<IDBDatabase> =>
  new Promise((ok, falha) => {
    if (typeof indexedDB === "undefined") return falha(new Error("sem IndexedDB"));
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(LOJA)) r.result.createObjectStore(LOJA, { keyPath: "id" }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });

const operar = async <T,>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const req = f(db.transaction(LOJA, modo).objectStore(LOJA));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
};

export const listarCriacoes = async (): Promise<Criacao[]> => {
  try {
    const todas = await operar<Criacao[]>("readonly", (s) => s.getAll() as IDBRequest<Criacao[]>);
    return todas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
};
export const salvarCriacao = (c: Criacao) => operar("readwrite", (s) => s.put(c));
export const apagarCriacao = (id: string) => operar("readwrite", (s) => s.delete(id));
