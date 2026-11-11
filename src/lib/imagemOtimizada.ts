/**
 * Imagens otimizadas pela CDN de imagens da Netlify.
 *
 * As fotos dos imóveis vêm do Imoview (cdn.imoview.com.br) e do Storage do
 * Supabase em tamanho original. No site publicado, cada foto passa por
 * `/.netlify/images`, que entrega WebP (ou AVIF) na largura pedida e guarda em
 * cache na borda. Em desenvolvimento, na prévia de arquivo único e fora da
 * Netlify a URL original é usada sem mudança.
 *
 * Os domínios liberados ficam em `netlify.toml` ([images] remote_images).
 * Para desligar sem novo código: VITE_IMAGE_CDN=off.
 */

const HOSTS = [/(^|\.)cdn\.imoview\.com\.br$/i, /(^|\.)imoview\.com\.br$/i, /\.supabase\.co$/i];

export const hostOtimizavel = (url: string): boolean => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
};

export const cdnAtivo = (): boolean => {
  if (typeof window === "undefined") return false;
  if (import.meta.env.DEV || import.meta.env.MODE === "preview-local") return false;
  if ((import.meta.env.VITE_IMAGE_CDN as string | undefined) === "off") return false;
  const { protocol, hostname } = window.location;
  if (!/^https?:$/.test(protocol)) return false;
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(hostname)) return false;
  return true;
};

/** URL da foto na largura pedida, em formato moderno. */
export const imagemCdn = (url: string, largura: number, qualidade = 72): string => {
  if (!url || !cdnAtivo() || !hostOtimizavel(url)) return url;
  const p = new URLSearchParams({ url, w: String(Math.round(largura)), q: String(qualidade) });
  return `/.netlify/images?${p.toString()}`;
};

/** srcSet com as larguras usuais dos cartões e da galeria. */
export const srcSetCdn = (url: string, larguras = [400, 640, 960, 1280, 1600, 1920]): string | undefined => {
  if (!url || !cdnAtivo() || !hostOtimizavel(url)) return undefined;
  return larguras.map((w) => `${imagemCdn(url, w, w > 1200 ? 70 : 72)} ${w}w`).join(", ");
};
