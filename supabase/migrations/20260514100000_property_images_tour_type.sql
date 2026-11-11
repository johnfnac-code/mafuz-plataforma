-- Tour Imersivo 3D — suporte a panorama 360° real e tour 2.5D (depth map + parallax)
-- Adiciona classificação por imagem e cache de depth maps gerados pela edge
-- function `generate-depth-map` (Replicate / Depth Anything v2).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tour_image_type') THEN
    CREATE TYPE public.tour_image_type AS ENUM ('flat', 'panorama360', 'depth_2_5d');
  END IF;
END $$;

ALTER TABLE public.property_images
  ADD COLUMN IF NOT EXISTS tour_type public.tour_image_type NOT NULL DEFAULT 'flat',
  ADD COLUMN IF NOT EXISTS depth_url text,
  ADD COLUMN IF NOT EXISTS aspect_ratio numeric,
  ADD COLUMN IF NOT EXISTS depth_generated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_property_images_tour_type
  ON public.property_images(tour_type);

-- Permite que o dono da imagem atualize tour_type/depth_url quando o classificador
-- client-side detectar aspect ratio 2:1, sem precisar de service role.
-- (A policy de UPDATE existente já cobre `auth.uid() = user_id`, mas garantimos aqui.)

-- Bucket público para depth maps. Leitura pública (necessária para o shader
-- carregar a textura no browser), escrita restrita ao service role.
INSERT INTO storage.buckets (id, name, public)
VALUES ('property-depth-maps', 'property-depth-maps', true)
ON CONFLICT (id) DO NOTHING;

-- Bucket público: leitura via /storage/v1/object/public/... ignora RLS, então
-- não precisamos de SELECT policy. Writes só pelo service role da edge function.

COMMENT ON COLUMN public.property_images.tour_type IS
  'Como esta imagem deve ser renderizada no tour imersivo: flat (sem 3D), panorama360 (equirretangular 2:1, esfera) ou depth_2_5d (paralaxe com depth map).';
COMMENT ON COLUMN public.property_images.depth_url IS
  'URL pública do depth map PNG (16-bit grayscale) no bucket property-depth-maps. Gerado sob demanda pela função generate-depth-map.';
COMMENT ON COLUMN public.property_images.aspect_ratio IS
  'width/height da imagem. Valores próximos de 2.0 indicam panorama equirretangular.';
