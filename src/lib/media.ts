// Mídia estática pesada (vídeos institucionais, modelo 3D, fotos de
// cidades/bairros/imóveis-demo, banners) vive no Supabase Storage, no bucket
// público `site-media`, e é servida via CDN — NÃO entra no bundle do Vite.
//
// Por que não bundlar: esses arquivos somavam ~82MB no build estático. Movê-los
// para o Storage mantém o build em ~6-8MB e deixa o download sob demanda (lazy)
// na borda. Upload e otimização (WebP/Draco/H.264) ficam em scripts/upload-media.mjs.
//
// Logos por brand, placeholder e foto do fundador continuam como import no
// bundle (são minúsculos e brand-switched em build time).

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const BUCKET = "site-media";

/**
 * Monta a URL pública (CDN) de um arquivo no bucket `site-media`.
 * @param path caminho relativo dentro do bucket, ex.: "cities/brasilia.webp"
 */
export const mediaUrl = (path: string): string =>
  `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path.replace(/^\/+/, "")}`;
