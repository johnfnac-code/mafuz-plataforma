-- =============================================================================
-- Móveis (furniture) — nova entidade de marketplace, espelhando o padrão de
-- `public.properties`: posse por `user_id`, RLS por posse, tabela de imagens
-- 1:N com ON DELETE CASCADE. Um móvel pode, opcionalmente, ser vinculado a UM
-- imóvel (FK nullable `property_id`) — e, quando vinculado, o imóvel precisa
-- pertencer ao mesmo dono do móvel (garantido por trigger abaixo).
-- =============================================================================

-- 1. TABELA PRINCIPAL ---------------------------------------------------------
CREATE TABLE public.furniture (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL,                     -- dono (auth.users), mesmo padrão de properties
  title         text NOT NULL,
  description   text,
  category      text NOT NULL DEFAULT 'sofa',      -- sofa/mesa/cadeira/cama/decoracao/eletro/…
  condition     text NOT NULL DEFAULT 'used',      -- new | used | refurbished
  price         numeric NOT NULL,
  currency      text NOT NULL DEFAULT 'BRL',
  -- dimensões (o análogo de bedrooms/area no imóvel)
  width_cm      numeric,
  height_cm     numeric,
  depth_cm      numeric,
  material      text,
  brand         text,
  color         text,
  quantity      integer DEFAULT 1,
  -- localização (retirada)
  city          text,
  neighborhood  text,
  state         text,
  -- vínculo opcional com imóvel (1 móvel -> 0 ou 1 imóvel)
  property_id   uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  tags          text[] DEFAULT '{}',               -- padrão inline igual amenities
  status        text NOT NULL DEFAULT 'draft',     -- draft | published | sold | rejected
  featured      boolean DEFAULT false,
  boost_plan    text DEFAULT 'none',
  views_count   integer DEFAULT 0,
  shares_count  integer DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz
);

CREATE INDEX idx_furniture_property ON public.furniture(property_id) WHERE property_id IS NOT NULL;
CREATE INDEX idx_furniture_status   ON public.furniture(status);
CREATE INDEX idx_furniture_user     ON public.furniture(user_id);

-- 2. TABELA DE IMAGENS --------------------------------------------------------
CREATE TABLE public.furniture_images (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  furniture_id  uuid NOT NULL REFERENCES public.furniture(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL,
  file_url      text NOT NULL,
  label         text,
  sort_order    integer DEFAULT 0,
  is_cover      boolean DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_furniture_images_furniture ON public.furniture_images(furniture_id);

-- 3. RLS ----------------------------------------------------------------------
ALTER TABLE public.furniture ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view published furniture" ON public.furniture
  FOR SELECT USING (status = 'published' OR auth.uid() = user_id);

CREATE POLICY "Users can insert own furniture" ON public.furniture
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own furniture" ON public.furniture
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own furniture" ON public.furniture
  FOR DELETE USING (auth.uid() = user_id);

ALTER TABLE public.furniture_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view furniture images" ON public.furniture_images
  FOR SELECT USING (true);

CREATE POLICY "Users can insert own furniture images" ON public.furniture_images
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own furniture images" ON public.furniture_images
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own furniture images" ON public.furniture_images
  FOR DELETE USING (auth.uid() = user_id);

-- 4. TRIGGER updated_at (reusa a função compartilhada do schema) ---------------
CREATE TRIGGER update_furniture_updated_at
  BEFORE UPDATE ON public.furniture
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5. TRIGGER de integridade do vínculo ----------------------------------------
-- Só é possível vincular um móvel a um imóvel do PRÓPRIO dono. Roda como
-- SECURITY DEFINER para conseguir ler `properties` (RLS não bloqueia a checagem)
-- sem depender de o dono ter o imóvel publicado.
CREATE OR REPLACE FUNCTION public.enforce_furniture_property_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.property_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = NEW.property_id AND p.user_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'Só é possível vincular um móvel a um imóvel do próprio dono';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_furniture_property_owner_trg
  BEFORE INSERT OR UPDATE OF property_id, user_id ON public.furniture
  FOR EACH ROW EXECUTE FUNCTION public.enforce_furniture_property_owner();
