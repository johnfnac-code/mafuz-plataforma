-- Create 'site-media' storage bucket (mídia estática do site: vídeos
-- institucionais, modelo 3D do tour, fotos de cidades/bairros/imóveis-demo,
-- banners). Movido do bundle estático para cá — ver src/lib/media.ts.
--
-- Bucket público: leitura via /storage/v1/object/public/site-media/... (CDN,
-- bypassa RLS). NÃO criamos policy de INSERT/UPDATE/DELETE — este conteúdo é
-- curado e publicado por um admin via service-role (scripts/upload-media.mjs),
-- que ignora RLS. Sem policy de SELECT para não habilitar .list() e vazar nomes.

INSERT INTO storage.buckets (id, name, public)
VALUES ('site-media', 'site-media', true)
ON CONFLICT (id) DO NOTHING;
