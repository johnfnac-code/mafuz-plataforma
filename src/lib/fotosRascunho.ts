/**
 * Fotos do anúncio guardadas no próprio navegador (IndexedDB) até o envio.
 *
 * Quem clica em Anunciar preenche tudo antes de entrar na conta. As fotos não
 * podem subir para o armazenamento antes disso (a escrita exige login e a pasta
 * do imóvel, que só existe depois do envio), então ficam aqui: sobrevivem a
 * recarregar a página e à ida ao login, inclusive pelo Google, que sai do site.
 *
 * No formulário, uma foto local aparece como "local:<id>". No envio, cada uma
 * sobe para a pasta do imóvel e vira endereço público.
 */

const BANCO = "mafuz-anuncio";
const LOJA = "fotos";
export const PREFIXO_LOCAL = "local:";

export const ehFotoLocal = (src: string) => typeof src === "string" && src.startsWith(PREFIXO_LOCAL);
const idDe = (src: string) => src.slice(PREFIXO_LOCAL.length);

interface Guardada {
  id: string;
  blob: Blob;
  nome: string;
  criadaEm: number;
}

let conexao: Promise<IDBDatabase> | null = null;
function abrir(): Promise<IDBDatabase> {
  if (conexao) return conexao;
  conexao = new Promise((ok, falha) => {
    if (typeof indexedDB === "undefined") return falha(new Error("navegador sem IndexedDB"));
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(LOJA)) r.result.createObjectStore(LOJA, { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
  conexao.catch(() => (conexao = null));
  return conexao;
}

async function operar<T>(modo: IDBTransactionMode, fn: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const tx = db.transaction(LOJA, modo);
    const req = fn(tx.objectStore(LOJA));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
}

/** Guarda a foto e devolve a referência "local:<id>" para o formulário. */
export async function guardarFotoLocal(arquivo: File): Promise<string> {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  await operar("readwrite", (l) => l.put({ id, blob: arquivo, nome: arquivo.name, criadaEm: Date.now() } satisfies Guardada));
  return PREFIXO_LOCAL + id;
}

/** Arquivo de uma foto local (null se o navegador já não a tiver). */
export async function lerFotoLocal(src: string): Promise<File | null> {
  if (!ehFotoLocal(src)) return null;
  try {
    const g = (await operar("readonly", (l) => l.get(idDe(src)))) as Guardada | undefined;
    if (!g) return null;
    return new File([g.blob], g.nome || "foto.jpg", { type: g.blob.type || "image/jpeg" });
  } catch {
    return null;
  }
}

export async function apagarFotoLocal(src: string): Promise<void> {
  if (!ehFotoLocal(src)) return;
  try {
    await operar("readwrite", (l) => l.delete(idDe(src)));
  } catch {
    /* sem IndexedDB: nada a apagar */
  }
}

export async function apagarFotosLocais(srcs: string[]): Promise<void> {
  await Promise.all(srcs.filter(ehFotoLocal).map(apagarFotoLocal));
}

/** Fotos locais com mais de 14 dias: o rascunho já expirou (7 dias), então saem. */
export async function limparFotosAntigas(dias = 14): Promise<void> {
  try {
    const todas = (await operar("readonly", (l) => l.getAll())) as Guardada[];
    const limite = Date.now() - dias * 86400000;
    await Promise.all(todas.filter((g) => g.criadaEm < limite).map((g) => operar("readwrite", (l) => l.delete(g.id))));
  } catch {
    /* silencioso */
  }
}

/**
 * Sobe as fotos locais para a pasta do imóvel e devolve a lista final, na mesma
 * ordem. Endereços que já eram públicos ficam como estão. Foto que falhar sai da
 * lista (e é contada em `falhas`), para o anúncio não ficar com imagem quebrada.
 */
export async function enviarFotos(
  srcs: string[],
  subir: (caminho: string, arquivo: File) => Promise<string | null>,
  pasta: string,
): Promise<{ urls: string[]; falhas: number }> {
  const urls: string[] = [];
  let falhas = 0;
  for (const src of srcs) {
    if (!ehFotoLocal(src)) {
      urls.push(src);
      continue;
    }
    const arquivo = await lerFotoLocal(src);
    if (!arquivo) {
      falhas++;
      continue;
    }
    const ext = (arquivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const caminho = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${ext}`;
    const url = await subir(caminho, arquivo).catch(() => null);
    if (url) urls.push(url);
    else falhas++;
  }
  return { urls, falhas };
}
