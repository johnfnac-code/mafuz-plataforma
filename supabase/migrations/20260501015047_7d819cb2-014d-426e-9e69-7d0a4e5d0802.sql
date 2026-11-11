-- Add listing_type column to properties
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS listing_type TEXT NOT NULL DEFAULT 'sale'
  CHECK (listing_type IN ('sale', 'rent', 'season', 'launch'));

-- Index for fast filtering by type
CREATE INDEX IF NOT EXISTS idx_properties_listing_type
  ON public.properties (listing_type);

-- Backfill: ensure all existing rows are 'sale' (default already covers this, explicit for safety)
UPDATE public.properties SET listing_type = 'sale' WHERE listing_type IS NULL;

-- Add origin tracking columns to leads for conversion attribution
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS origin TEXT DEFAULT 'website',
  ADD COLUMN IF NOT EXISTS origin_section TEXT,
  ADD COLUMN IF NOT EXISTS utm_source TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT;

CREATE INDEX IF NOT EXISTS idx_leads_property_id ON public.leads (property_id);
CREATE INDEX IF NOT EXISTS idx_leads_contact_type ON public.leads (contact_type);
CREATE INDEX IF NOT EXISTS idx_leads_origin ON public.leads (origin);