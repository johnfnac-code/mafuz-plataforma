
-- Add intent field to agency_leads (buy/rent/sell/valuation)
ALTER TABLE public.agency_leads
  ADD COLUMN IF NOT EXISTS interest text;

-- Pending listings: imóveis anunciados de forma 100% remota, ainda não aprovados
CREATE TABLE IF NOT EXISTS public.pending_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_user_id uuid NOT NULL DEFAULT public.mafuz_main_agency_id(),
  -- Owner contact
  owner_name text NOT NULL,
  owner_email text,
  owner_phone text NOT NULL,
  -- Listing core
  purpose text NOT NULL DEFAULT 'sell',           -- sell | rent
  property_type text NOT NULL DEFAULT 'apartment',
  title text,
  address text,
  city text DEFAULT 'Belo Horizonte',
  neighborhood text,
  cep text,
  bedrooms integer DEFAULT 0,
  suites integer DEFAULT 0,
  bathrooms integer DEFAULT 0,
  parking_spots integer DEFAULT 0,
  area_total numeric,
  area_built numeric,
  price numeric,
  condominium_fee numeric,
  iptu numeric,
  description text,
  photos jsonb DEFAULT '[]'::jsonb,
  -- Workflow
  status text NOT NULL DEFAULT 'pending',         -- pending | approved | rejected | contacted
  reviewed_by uuid,
  reviewed_at timestamptz,
  approved_property_id uuid,
  rejection_reason text,
  contacted_at timestamptz,
  notes text,
  source text DEFAULT 'site_anuncie',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pending_listings_agency_status
  ON public.pending_listings (agency_user_id, status, created_at DESC);

ALTER TABLE public.pending_listings ENABLE ROW LEVEL SECURITY;

-- Anyone (anon ou autenticado) pode submeter um anúncio
CREATE POLICY "Anyone can submit a pending listing"
  ON public.pending_listings FOR INSERT
  WITH CHECK (true);

-- Apenas a agência dona vê
CREATE POLICY "Agency can view own pending listings"
  ON public.pending_listings FOR SELECT
  USING (auth.uid() = agency_user_id);

-- Apenas a agência atualiza (aprovar/rejeitar/marcar contatado)
CREATE POLICY "Agency can update own pending listings"
  ON public.pending_listings FOR UPDATE
  USING (auth.uid() = agency_user_id);

CREATE POLICY "Agency can delete own pending listings"
  ON public.pending_listings FOR DELETE
  USING (auth.uid() = agency_user_id);

-- Trigger updated_at
DROP TRIGGER IF EXISTS pending_listings_updated_at ON public.pending_listings;
CREATE TRIGGER pending_listings_updated_at
  BEFORE UPDATE ON public.pending_listings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
