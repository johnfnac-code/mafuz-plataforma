-- Add amenities array to pending_listings so anonymous "anunciar" submissions
-- carry the same differentials the logged-in flow already persists in properties.amenities.
-- This is consumed by calculate-wsi (amenities_score, 10% weight) when the
-- pending listing is later promoted to a property.

ALTER TABLE public.pending_listings
  ADD COLUMN IF NOT EXISTS amenities text[] DEFAULT '{}';

COMMENT ON COLUMN public.pending_listings.amenities IS
  'Lista de IDs de diferenciais selecionados pelo proprietário (AMENITY_OPTIONS no front).';
