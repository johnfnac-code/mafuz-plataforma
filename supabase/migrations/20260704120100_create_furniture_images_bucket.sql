-- Bucket público para as fotos dos móveis, espelhando `property-images`.
-- Mantém a curadoria/limpeza separada do domínio de imóveis.
-- Leitura pública (URLs em /storage/v1/object/public/...); escrita por qualquer
-- usuário autenticado (vender móveis não exige role seller/broker como imóveis).
INSERT INTO storage.buckets (id, name, public)
VALUES ('furniture-images', 'furniture-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read for furniture images"
ON storage.objects
FOR SELECT
USING (bucket_id = 'furniture-images');

CREATE POLICY "Authenticated can upload furniture images"
ON storage.objects
FOR INSERT
WITH CHECK (bucket_id = 'furniture-images' AND auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated can update furniture images"
ON storage.objects
FOR UPDATE
USING (bucket_id = 'furniture-images' AND auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated can delete furniture images"
ON storage.objects
FOR DELETE
USING (bucket_id = 'furniture-images' AND auth.uid() IS NOT NULL);
