-- Remove the overly permissive upload policy that allows anyone to upload
DROP POLICY IF EXISTS "Anyone can upload property images" ON storage.objects;