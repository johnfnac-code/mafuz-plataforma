-- Add tables that the frontend already subscribes to but were missing from
-- supabase_realtime publication, so push events actually reach the UI.
--
-- pending_listings — PendingListingsManager (admin approval inbox)
-- mfz_ia_audit     — MFZIAAuditTrail (internal AI audit log)
--
-- Without these, the components subscribe silently and only refresh on manual reload.
-- Idempotent: skips tables already added (ALTER PUBLICATION ADD TABLE has no IF NOT EXISTS).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'pending_listings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pending_listings;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'mfz_ia_audit'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mfz_ia_audit;
  END IF;
END $$;
