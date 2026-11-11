-- ============================================================================
-- Perfil público personalizável da imobiliária (/imobiliaria/:id)
--
-- Até aqui a página era 100% fixa: hero → "Sobre" → corretores → imóveis, sem
-- nenhuma escolha do dono. Esta migração dá a ele um perfil modular — banner,
-- cor de destaque e seções que ele liga/desliga e reordena — no espírito de um
-- LinkedIn reduzido, mas dentro do design system (tipografia, espaçamento e
-- paleta continuam nossos; a única variável de cor é um preset aprovado).
--
-- Modelagem: uma única coluna jsonb em vez de tabela filha. As seções nunca são
-- consultadas isoladamente — são sempre lidas junto com o perfil e gravadas em
-- bloco pelo editor —, então uma tabela só adicionaria joins e ordenação manual.
--
-- Shape de `public_profile` (todas as chaves opcionais; {} = perfil padrão):
--   {
--     "banner_url": "https://.../profile-media/<uid>/banner-...webp",
--     "accent": "champagne" | "olive" | "petrol" | "bordeaux" | "terracotta" | "graphite",
--     "sections": [
--       { "id": "<uuid>", "type": "about",        "visible": true, "data": {} },
--       { "id": "<uuid>", "type": "stats",        "visible": true, "data": { "items": [{ "label": "...", "value": "..." }] } },
--       { "id": "<uuid>", "type": "specialties",  "visible": true, "data": { "tags": ["..."] } },
--       { "id": "<uuid>", "type": "team",         "visible": true, "data": {} },
--       { "id": "<uuid>", "type": "gallery",      "visible": true, "data": { "images": [{ "url": "...", "caption": "..." }] } },
--       { "id": "<uuid>", "type": "video",        "visible": true, "data": { "url": "...", "title": "..." } },
--       { "id": "<uuid>", "type": "testimonials", "visible": true, "data": { "items": [{ "name": "...", "role": "...", "text": "..." }] } },
--       { "id": "<uuid>", "type": "awards",       "visible": true, "data": { "items": [{ "title": "...", "issuer": "...", "year": "..." }] } },
--       { "id": "<uuid>", "type": "socials",      "visible": true, "data": { "instagram": "...", "linkedin": "...", "facebook": "...", "youtube": "...", "whatsapp": "..." } },
--       { "id": "<uuid>", "type": "properties",   "visible": true, "data": {} },
--       { "id": "<uuid>", "type": "text",         "visible": true, "data": { "title": "...", "body": "..." } }
--     ]
--   }
--
-- A ORDEM do array É a ordem de renderização — não há campo `position` para sair
-- de sincronia com ela. `text` é o único tipo que pode repetir; por isso todo
-- item carrega `id` próprio (drag-and-drop e chaves de render dependem disso).
--
-- Default '{}': quem nunca editou continua vendo exatamente a página de hoje —
-- o front materializa about → team → properties a partir do perfil vazio.
-- ============================================================================

ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS public_profile jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.agency_profiles.public_profile IS
  'Layout do perfil público: banner, cor de destaque e seções ordenadas. Ver 20260818120000_agency_public_profile.sql.';

-- Sanidade mínima no banco: o front normaliza tudo (tipos desconhecidos são
-- descartados na leitura), mas um objeto de topo é pressuposto de todo o parse.
ALTER TABLE public.agency_profiles
  DROP CONSTRAINT IF EXISTS agency_profiles_public_profile_is_object;
ALTER TABLE public.agency_profiles
  ADD CONSTRAINT agency_profiles_public_profile_is_object
  CHECK (jsonb_typeof(public_profile) = 'object');

-- Leitura/escrita já estão cobertas pelas policies existentes de
-- agency_profiles (SELECT público para approval_status='approved' em
-- 20260606120000; UPDATE para founder + co-admins em 20260607130000), e
-- policies valem para a linha inteira — a coluna nova entra junto.

-- ----------------------------------------------------------------------------
-- Bucket das mídias de perfil (banner, logo, galeria)
--
-- Bucket próprio em vez de reaproveitar `avatars`: ali mora foto de pessoa,
-- com ciclo de vida e moderação diferentes de material institucional. Escrita
-- restrita à pasta do próprio usuário ({auth.uid()}/...), como em `avatars` —
-- co-admin sobe na pasta dele e a URL pública fica no jsonb da agência.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('profile-media', 'profile-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read for profile media" ON storage.objects;
CREATE POLICY "Public read for profile media"
ON storage.objects
FOR SELECT
USING (bucket_id = 'profile-media');

DROP POLICY IF EXISTS "Users upload own profile media" ON storage.objects;
CREATE POLICY "Users upload own profile media"
ON storage.objects
FOR INSERT
WITH CHECK (
  bucket_id = 'profile-media'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

DROP POLICY IF EXISTS "Users update own profile media" ON storage.objects;
CREATE POLICY "Users update own profile media"
ON storage.objects
FOR UPDATE
USING (
  bucket_id = 'profile-media'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

DROP POLICY IF EXISTS "Users delete own profile media" ON storage.objects;
CREATE POLICY "Users delete own profile media"
ON storage.objects
FOR DELETE
USING (
  bucket_id = 'profile-media'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
