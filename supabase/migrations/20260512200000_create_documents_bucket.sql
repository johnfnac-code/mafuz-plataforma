-- Create 'documents' storage bucket (property documents — escritura, IPTU, etc.)
-- Public bucket so getPublicUrl works (matches code in PropertyDocManager.tsx).
-- Reads happen via /storage/v1/object/public/... (bypasses RLS for public buckets),
-- so NO broad SELECT policy is needed; that would only enable .list() and leak
-- filenames. Access control on the document records themselves is layered via
-- the property_documents table RLS.

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'Authenticated users can upload documents'
  ) THEN
    CREATE POLICY "Authenticated users can upload documents" ON storage.objects
      FOR INSERT TO authenticated WITH CHECK (bucket_id = 'documents');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'Authenticated users can update documents'
  ) THEN
    CREATE POLICY "Authenticated users can update documents" ON storage.objects
      FOR UPDATE TO authenticated USING (bucket_id = 'documents');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'Authenticated users can delete documents'
  ) THEN
    CREATE POLICY "Authenticated users can delete documents" ON storage.objects
      FOR DELETE TO authenticated USING (bucket_id = 'documents');
  END IF;
END $$;
