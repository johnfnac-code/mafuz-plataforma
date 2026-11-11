-- Codify columns that were added to public.properties via the Lovable Cloud UI
-- on the legacy project without ever being written as a versioned migration.
-- They already exist on the new project (gdkzyhvqyqucnbwtsryg), applied inline
-- during Phase 3 data migration. This file just records them so a fresh
-- `supabase db reset` or new environment provisions the same schema.
--
-- Types match the live schema (information_schema.columns query, 2026-05-13).
-- IF NOT EXISTS makes this idempotent — no-op against the current remote.

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS latitude numeric,
  ADD COLUMN IF NOT EXISTS longitude numeric,
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS highlights jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS neighborhood_wsi integer,
  ADD COLUMN IF NOT EXISTS panorama_scenes jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS tour_3d_url text,
  ADD COLUMN IF NOT EXISTS wsi_cached_at timestamptz,
  ADD COLUMN IF NOT EXISTS wsi_cached_score integer;
