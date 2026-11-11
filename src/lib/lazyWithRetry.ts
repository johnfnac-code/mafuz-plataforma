import { lazy, type ComponentType } from "react";

// Erros que indicam que o chunk dinâmico não existe mais no CDN — tipicamente
// causados por um deploy novo que trocou o hash dos arquivos enquanto o usuário
// ainda tinha o index.html antigo na memória.
const CHUNK_ERROR_PATTERNS = [
  /Loading chunk \d+ failed/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
];

const isChunkLoadError = (err: unknown): boolean => {
  const msg = err instanceof Error ? err.message : String(err);
  return CHUNK_ERROR_PATTERNS.some((re) => re.test(msg));
};

const RETRY_KEY = "chunk-load-retry-at";
const RETRY_COOLDOWN_MS = 60_000;

// Wrapper de React.lazy que, ao detectar chunk-load failure após deploy,
// força um reload (uma vez por minuto, evitando loop) pra puxar o index.html
// novo com os hashes atualizados. Em outros erros, deixa o ErrorBoundary lidar.
export function lazyWithRetry<T extends ComponentType<unknown>>(
  importer: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      if (!isChunkLoadError(err)) throw err;
      const last = Number(sessionStorage.getItem(RETRY_KEY) || 0);
      const now = Date.now();
      if (now - last > RETRY_COOLDOWN_MS) {
        sessionStorage.setItem(RETRY_KEY, String(now));
        window.location.reload();
        // Mantém o Suspense em loading enquanto a navegação acontece.
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}
