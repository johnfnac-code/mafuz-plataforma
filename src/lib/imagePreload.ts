/**
 * Image preload utility — schedules image fetches during browser idle time.
 * Uses <link rel="preload" as="image"> with imagesrcset/sizes when available
 * for responsive preloads, otherwise falls back to Image() in idle callback.
 */

type PreloadOpts = {
  srcSet?: string;
  sizes?: string;
  fetchPriority?: "high" | "low" | "auto";
};

const preloaded = new Set<string>();

const schedule = (cb: () => void) => {
  if (typeof window === "undefined") return;
  const ric = (window as any).requestIdleCallback as
    | ((cb: () => void, o?: { timeout: number }) => number)
    | undefined;
  if (ric) ric(cb, { timeout: 1500 });
  else window.setTimeout(cb, 200);
};

export function preloadImage(src: string, opts: PreloadOpts = {}) {
  if (!src || typeof document === "undefined" || preloaded.has(src)) return;
  preloaded.add(src);

  schedule(() => {
    try {
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "image";
      link.href = src;
      if (opts.srcSet) link.setAttribute("imagesrcset", opts.srcSet);
      if (opts.sizes) link.setAttribute("imagesizes", opts.sizes);
      if (opts.fetchPriority) link.setAttribute("fetchpriority", opts.fetchPriority);
      document.head.appendChild(link);
    } catch {
      // Fallback: warm cache via Image()
      const img = new Image();
      img.decoding = "async";
      img.src = src;
    }
  });
}

export function preloadImages(urls: string[]) {
  urls.forEach((u) => preloadImage(u));
}
