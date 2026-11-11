-- Public bucket for user profile avatars.
-- Avatars precisam ser visíveis publicamente (perfis de corretor, marketplace, etc.),
-- por isso NÃO usamos o bucket privado "user-documents".
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Leitura pública
CREATE POLICY "Public read for avatars"
ON storage.objects
FOR SELECT
USING (bucket_id = 'avatars');

-- Cada usuário só escreve na sua própria pasta ({user_id}/...)
CREATE POLICY "Users upload own avatar"
ON storage.objects
FOR INSERT
WITH CHECK (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Users update own avatar"
ON storage.objects
FOR UPDATE
USING (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Users delete own avatar"
ON storage.objects
FOR DELETE
USING (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
