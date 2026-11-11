-- ============================================================
-- Rastreio de precisão do geocoding em `public.properties`
--
-- Contexto: o script `scripts/backfill-geocoding.mjs` aceitava qualquer
-- resultado com status=OK da Google Geocoding API, inclusive precisão
-- APPROXIMATE — que retorna o centroide do bairro/cidade quando o
-- endereço da row é genérico (ex.: address vazio, ou só "Belvedere").
-- Como dezenas de imóveis caíram no mesmo centroide, no mapa aparecem
-- empilhados pixel-perfect e o cluster mostra "12" mas só um marker é
-- visível ao dar zoom máximo.
--
-- Esta migration adiciona dois campos para a app distinguir coordenadas
-- "boas" (ROOFTOP, RANGE_INTERPOLATED, GEOMETRIC_CENTER) de coordenadas
-- "aproximadas" (APPROXIMATE = centroide). A app pode então:
--   * aplicar jitter visual nos APPROXIMATE para não empilhar pins
--   * exibir badge "endereço aproximado" no card do imóvel
--   * filtrar para revisão pelo corretor ("imóveis com endereço incompleto")
-- ============================================================

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS geocoding_precision text,
  ADD COLUMN IF NOT EXISTS geocoded_at timestamptz;

-- Restringe aos valores documentados pela Google Geocoding API
-- (https://developers.google.com/maps/documentation/geocoding/requests-geocoding#Results).
-- NULL = ainda não geocodificado (a app cai no fallback synthCoords).
ALTER TABLE public.properties
  DROP CONSTRAINT IF EXISTS properties_geocoding_precision_check;

ALTER TABLE public.properties
  ADD CONSTRAINT properties_geocoding_precision_check
  CHECK (
    geocoding_precision IS NULL OR geocoding_precision IN (
      'ROOFTOP',
      'RANGE_INTERPOLATED',
      'GEOMETRIC_CENTER',
      'APPROXIMATE'
    )
  );

COMMENT ON COLUMN public.properties.geocoding_precision IS
  'Precisão devolvida pela Google Geocoding API. APPROXIMATE indica centroide de bairro/cidade — a UI deve aplicar jitter e sinalizar que o endereço precisa de revisão.';

COMMENT ON COLUMN public.properties.geocoded_at IS
  'Timestamp da última geocodificação bem-sucedida. Usado para decidir se vale re-geocodificar (ex.: endereço editado depois desta data).';
