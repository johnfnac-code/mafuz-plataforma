-- ============================================================================
-- Análise manual da verificação de corretor
--
-- A verify-creci já dizia ao corretor que o cadastro "foi enviado para análise
-- manual da nossa equipe" depois de 6 tentativas, mas essa fila não existia de
-- fato: o painel do super admin lê só broker_profiles, então quem estourou o
-- limite era indistinguível de quem nunca tentou verificar, e o documento do
-- CRECI não era acessível nem por SQL — o bucket só liberava o dono da pasta.
--
-- Esta migration dá ao super admin o que falta para decidir: o documento e uma
-- leitura consolidada da verificação.
-- ============================================================================

-- 1. STORAGE: super admin lê o DOCUMENTO, nunca a selfie -----------------------
--
-- A pasta do corretor guarda dois tipos de arquivo:
--   {user_id}/creci_<timestamp>.jpg  — foto da carteira profissional
--   {user_id}/selfie_template.jpg    — template biométrico
--
-- Só o primeiro entra nesta policy. A selfie é dado pessoal SENSÍVEL (LGPD art.
-- 5º, II) e a revisão manual não precisa dela: os casos que chegam à fila são,
-- na maioria, documento ilegível ou titular divergente, que se resolvem olhando
-- a carteira. Quando a reprova for de match facial, a saída correta é o corretor
-- refazer a captura — não um administrador comparando rostos a olho.
--
-- Allowlist em vez de "tudo menos selfie_template": arquivo novo que apareça no
-- bucket nasce inacessível, em vez de nascer exposto por esquecimento.
DROP POLICY IF EXISTS "Super admin reads broker documents" ON storage.objects;
CREATE POLICY "Super admin reads broker documents" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'broker-verification'
    AND public.is_super_admin(auth.uid())
    AND starts_with(split_part(name, '/', 2), 'creci_')
  );

-- 2. LEITURA CONSOLIDADA PARA A FILA ------------------------------------------
--
-- O super admin já tem SELECT em broker_verifications por RLS (migration
-- 20260730120000), mas o painel precisa de duas coisas que não estão na tabela:
-- o total de tentativas biométricas registradas e a melhor similaridade obtida.
-- Sai como função para o cliente não precisar montar agregação no front nem
-- puxar a trilha inteira de broker_face_checks.
--
-- Não expõe declared_cpf: o CPF não ajuda a decidir a aprovação (o que importa é
-- se o titular do documento confere, e isso já vem em ocr_extracted) e é dado
-- pessoal que não precisa trafegar para o painel.
CREATE OR REPLACE FUNCTION public.admin_broker_verifications()
RETURNS TABLE (
  user_id              uuid,
  status               text,
  ocr_status           text,
  ocr_reason           text,
  ocr_extracted        jsonb,
  ocr_confidence       numeric,
  declared_name        text,
  declared_creci       text,
  declared_creci_uf    text,
  doc_path             text,
  face_enrolled        boolean,
  enrollment_similarity numeric,
  best_similarity      numeric,
  attempts             int,
  face_checks          bigint,
  rejection_reason     text,
  last_attempt_at      timestamptz,
  verified_at          timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    v.user_id, v.status, v.ocr_status, v.ocr_reason, v.ocr_extracted, v.ocr_confidence,
    v.declared_name, v.declared_creci, v.declared_creci_uf, v.doc_path,
    v.selfie_path IS NOT NULL AND v.face_enrolled_at IS NOT NULL,
    v.enrollment_similarity,
    (SELECT max(c.similarity) FROM public.broker_face_checks c
      WHERE c.user_id = v.user_id AND c.purpose = 'enrollment'),
    v.attempts,
    (SELECT count(*) FROM public.broker_face_checks c
      WHERE c.user_id = v.user_id AND c.purpose = 'enrollment'),
    v.rejection_reason, v.last_attempt_at, v.verified_at
  FROM public.broker_verifications v
  -- SECURITY DEFINER ignora RLS: sem esta guarda a função devolveria a
  -- verificação de todo mundo para qualquer usuário autenticado.
  WHERE public.is_super_admin(auth.uid());
$$;

-- Revoga de PUBLIC, não de anon: privilégios no Postgres são aditivos e o grant
-- implícito a PUBLIC sobrevive a um REVOKE nominal — anon continuaria podendo.
REVOKE EXECUTE ON FUNCTION public.admin_broker_verifications() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_broker_verifications() TO authenticated;

-- 3. AVISO QUANDO O LIMITE ESTOURA --------------------------------------------
--
-- Sem isto o cadastro entrava numa fila que ninguém sabia ter recebido algo.
-- Notifica todos os super admins; a edge function chama na tentativa que
-- consome a última chance, então dispara uma vez por corretor.
CREATE OR REPLACE FUNCTION public.notify_admins_verification_exhausted(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  broker_name text;
BEGIN
  -- Só o service role dispara: é a edge function que sabe que a última
  -- tentativa foi consumida, e ninguém mais tem motivo para gerar este aviso.
  IF NOT public.is_service_role() THEN
    RAISE EXCEPTION 'apenas o service role pode notificar esgotamento de tentativas';
  END IF;

  SELECT p.full_name INTO broker_name
    FROM public.profiles p WHERE p.user_id = _user_id;

  INSERT INTO public.notifications (user_id, title, message, type, related_entity_type, related_entity_id)
  SELECT
    r.user_id,
    'Verificação de corretor para análise',
    coalesce(broker_name, 'Um corretor') ||
      ' esgotou as tentativas automáticas de verificação do CRECI e aguarda revisão manual.',
    'warning',
    'broker_verification',
    _user_id
  FROM public.user_roles r
  WHERE r.role = 'super_admin';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_admins_verification_exhausted(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notify_admins_verification_exhausted(uuid) TO service_role;
