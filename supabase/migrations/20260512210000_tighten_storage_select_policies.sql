-- Drop broad SELECT policies on public buckets.
--
-- Why: buckets marked public = true serve files directly via
-- /storage/v1/object/public/<bucket>/<path> regardless of RLS, so
-- getPublicUrl() URLs continue working. The "FOR SELECT USING (bucket_id = X)"
-- policy ONLY enables bucket listing (.list()) for anon/auth clients, which
-- exposes filenames of sensitive documents (escritura, IPTU, CPF for
-- 'documents'; less critical but redundant for 'property-images').
--
-- The frontend does NOT call .list() on any bucket today; if that changes
-- later, add a tighter SELECT policy restricted to owners.

DROP POLICY IF EXISTS "Public read access for documents" ON storage.objects;
DROP POLICY IF EXISTS "Public Access for property images" ON storage.objects;
