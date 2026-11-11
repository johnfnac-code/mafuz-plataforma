-- ============================================================================
-- Endurecimento de segurança · curadoria de 21/10/2026
--
-- Onde aplicar: no projeto Supabase PRÓPRIO da MAFUZ (ver supabase/LEIA-ANTES.md).
-- No projeto compartilhado gdkzyhvqyqucnbwtsryg, aplique só com o OK da White
-- Stone: as tabelas são as mesmas e as regras valem para as duas marcas.
--
-- Tudo aqui é idempotente e não apaga dados.
--
-- O que muda
--   1. Corretor só vê lead "sem dono" se estiver APROVADO ou vinculado a uma
--      imobiliária. Antes bastava ter o papel 'broker', que qualquer conta
--      conseguia se dar pelo assign-role.
--   2. approve_broker passa a garantir o papel 'broker' (o assign-role deixa
--      de entregar esse papel).
--   3. Fotos e documentos de imóvel: só quem administra o imóvel envia, troca
--      ou apaga arquivos na pasta dele. Antes qualquer conta logada podia
--      sobrescrever arquivos de qualquer imóvel.
--   4. Visitante sem login não lê mais e-mail e telefone dos corretores
--      vinculados (agency_brokers).
--   5. Anúncio enviado pelo site entra sempre como "pendente", na MAFUZ, sem
--      campos de revisão preenchidos por quem envia.
--   6. Funções internas e de rotina deixam de ser chamáveis por visitantes.
--   7. etl_watermarks com RLS; splat_url só aceita https.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Funções de apoio
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_trusted_broker(_user uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.broker_profiles
             WHERE user_id = _user AND approval_status = 'approved')
    -- vínculo ativo com imobiliária APROVADA (qualquer conta consegue criar
    -- uma linha em agency_brokers apontando para si mesma)
    OR EXISTS (SELECT 1 FROM public.agency_brokers b
                 JOIN public.agency_profiles a ON a.user_id = b.agency_user_id
                WHERE b.broker_user_id = _user
                  AND b.status = 'active'
                  AND b.agency_user_id <> _user
                  AND a.approval_status = 'approved')
  );
$$;

REVOKE ALL ON FUNCTION public.is_trusted_broker(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trusted_broker(uuid) TO authenticated, service_role;

-- Quem administra o imóvel: dono, super admin, membro ativo da imobiliária dona
-- ou corretor ativo vinculado à imobiliária dona.
CREATE OR REPLACE FUNCTION public.can_manage_property(_property uuid, _user uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user IS NOT NULL AND _property IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.properties p
     WHERE p.id = _property
       AND (
         p.user_id = _user
         OR public.is_super_admin(_user)
         OR EXISTS (SELECT 1 FROM public.agency_members m
                     WHERE m.agency_user_id = p.user_id
                       AND m.member_user_id = _user
                       AND m.status = 'active')
         OR EXISTS (SELECT 1 FROM public.agency_brokers b
                     WHERE b.agency_user_id = p.user_id
                       AND b.broker_user_id = _user
                       AND b.status = 'active')
       )
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_property(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_property(uuid, uuid) TO authenticated, service_role;

-- Converte com segurança o nome da pasta em uuid (pasta inválida = NULL).
CREATE OR REPLACE FUNCTION public.storage_property_id(_name text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $$
DECLARE
  v_parts text[] := string_to_array(_name, '/');
  v_seg   text;
BEGIN
  -- "<imovel>/arquivo" ou "studio/<imovel>/arquivo"
  v_seg := CASE WHEN v_parts[1] = 'studio' THEN v_parts[2] ELSE v_parts[1] END;
  RETURN v_seg::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Leads sem dono: só corretor aprovado/vinculado ou imobiliária
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Assigned broker/agency view leads" ON public.leads;
CREATE POLICY "Assigned broker/agency view leads" ON public.leads
FOR SELECT USING (
  auth.uid() = assigned_to
  OR public.is_super_admin(auth.uid())
  OR (assigned_to IS NULL AND (
        public.has_role(auth.uid(), 'agency'::app_role)
        OR (public.has_role(auth.uid(), 'broker'::app_role) AND public.is_trusted_broker(auth.uid()))
  ))
);

DROP POLICY IF EXISTS "Assigned broker/agency update leads" ON public.leads;
CREATE POLICY "Assigned broker/agency update leads" ON public.leads
FOR UPDATE USING (
  auth.uid() = assigned_to
  OR public.is_super_admin(auth.uid())
  OR (assigned_to IS NULL AND (
        public.has_role(auth.uid(), 'agency'::app_role)
        OR (public.has_role(auth.uid(), 'broker'::app_role) AND public.is_trusted_broker(auth.uid()))
  ))
);

-- ---------------------------------------------------------------------------
-- 2. approve_broker garante o papel 'broker'
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_broker(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF NOT public.is_super_admin(v_caller) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.broker_profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'corretor % não encontrado', p_user_id;
  END IF;

  UPDATE public.broker_profiles
     SET approval_status  = 'approved',
         reviewed_by      = v_caller,
         reviewed_at      = now(),
         rejection_reason = NULL
   WHERE user_id = p_user_id;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (p_user_id, 'broker')
  ON CONFLICT (user_id, role) DO NOTHING;
END $$;

REVOKE ALL ON FUNCTION public.approve_broker(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_broker(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Storage: fotos (property-images) e documentos (documents)
--    A leitura continua pública pelo link (os buckets são públicos e o site
--    usa getPublicUrl). O que fecha aqui é a escrita.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users can upload property images" ON storage.objects;
CREATE POLICY "Authenticated users can upload property images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'property-images'
              AND public.can_manage_property(public.storage_property_id(name)));

DROP POLICY IF EXISTS "Authenticated users can update property images" ON storage.objects;
CREATE POLICY "Authenticated users can update property images" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'property-images'
         AND public.can_manage_property(public.storage_property_id(name)));

DROP POLICY IF EXISTS "Authenticated users can delete property images" ON storage.objects;
CREATE POLICY "Authenticated users can delete property images" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'property-images'
         AND public.can_manage_property(public.storage_property_id(name)));

DROP POLICY IF EXISTS "Authenticated users can upload documents" ON storage.objects;
CREATE POLICY "Authenticated users can upload documents" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents'
              AND public.can_manage_property(public.storage_property_id(name)));

DROP POLICY IF EXISTS "Authenticated users can update documents" ON storage.objects;
CREATE POLICY "Authenticated users can update documents" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'documents'
         AND public.can_manage_property(public.storage_property_id(name)));

DROP POLICY IF EXISTS "Authenticated users can delete documents" ON storage.objects;
CREATE POLICY "Authenticated users can delete documents" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'documents'
         AND public.can_manage_property(public.storage_property_id(name)));

-- ---------------------------------------------------------------------------
-- 4. agency_brokers: visitante sem login não lê e-mail nem telefone
-- ---------------------------------------------------------------------------
REVOKE SELECT ON public.agency_brokers FROM anon;
GRANT SELECT (id, agency_user_id, broker_user_id, broker_name, creci, status, joined_at, created_at)
  ON public.agency_brokers TO anon;

-- ---------------------------------------------------------------------------
-- 5. Anúncio enviado pelo site entra sempre pendente, na MAFUZ
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_pending_listing_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF public.is_super_admin(auth.uid()) OR auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  NEW.agency_user_id       := public.mafuz_main_agency_id();
  NEW.status               := 'pending';
  NEW.reviewed_by          := NULL;
  NEW.reviewed_at          := NULL;
  NEW.approved_property_id := NULL;
  NEW.rejection_reason     := NULL;
  NEW.contacted_at         := NULL;
  NEW.notes                := NULL;
  IF NEW.photos IS NOT NULL AND jsonb_typeof(NEW.photos) = 'array' AND jsonb_array_length(NEW.photos) > 40 THEN
    RAISE EXCEPTION 'fotos_demais';
  END IF;
  IF length(coalesce(NEW.description, '')) > 8000 THEN
    NEW.description := left(NEW.description, 8000);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_pending_listing_insert ON public.pending_listings;
CREATE TRIGGER trg_guard_pending_listing_insert
  BEFORE INSERT ON public.pending_listings
  FOR EACH ROW EXECUTE FUNCTION public.guard_pending_listing_insert();

-- ---------------------------------------------------------------------------
-- 6. Funções internas: fora do alcance de visitantes
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  -- Só rotina/servidor (service_role)
  so_servidor text[] := ARRAY[
    'refresh_access_rollups', 'reconcile_access_rollups', 'redistribute_unassigned_leads',
    'expire_vitrine_slots', 'mafuz_chamar_funcao', 'mafuz_rotinas_atrasadas',
    'mfz_ia_internal_context', 'next_broker_round_robin', 'award_broker_merit',
    'evaluate_property_merit', 'broker_merit_points'
  ];
  -- Exigem login (cada função já confere permissão por dentro)
  so_logado text[] := ARRAY[
    'approve_agency', 'reject_agency', 'reject_broker', 'approve_pending_listing',
    'reject_pending_listing', 'invite_agency_admin', 'remove_agency_admin',
    'admin_broker_verifications', 'my_broker_verification', 'my_agency_verification',
    'claim_property_capture', 'claim_property_searches', 'list_capture_pool',
    'occupy_vitrine_slot', 'occupy_vitrine_slot_as_agency', 'occupy_merit_vitrine_slot',
    'release_vitrine_slot', 'review_broker_merit_sale', 'close_broker_merit_cycle',
    'notify_admins_verification_exhausted', 'create_broker_referral_link',
    'accept_agency_invites', 'accept_broker_invite', 'request_agency_link',
    'broker_merit_credit_balance', 'broker_credit_balance', 'get_user_roles'
  ];
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig, p.proname
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND (p.proname = ANY (so_servidor) OR p.proname = ANY (so_logado))
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    IF r.proname = ANY (so_servidor) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', r.sig);
    ELSE
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
    END IF;
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 7. Pequenos ajustes
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.etl_watermarks') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.etl_watermarks ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON public.etl_watermarks FROM anon, authenticated';
  END IF;

  IF to_regclass('public.walkthrough_ambientes') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'walkthrough_splat_https') THEN
    EXECUTE $c$ALTER TABLE public.walkthrough_ambientes
      ADD CONSTRAINT walkthrough_splat_https
      CHECK (splat_url ~ '^https://'
             AND (colisor_url IS NULL OR colisor_url ~ '^https://')
             AND (capa_url IS NULL OR capa_url ~ '^https://')) NOT VALID$c$;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 8. Segredo das rotinas agendadas
--    As funções imoview-sync e imoview-leads-sync deixam de aceitar só a chave
--    pública. O banco passa a mandar x-cron-secret, lido de uma tabela sem
--    acesso público (app_settings é legível por qualquer visitante).
--    O valor é gravado por supabase/mafuz-proprio/configurar.mjs.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mafuz_segredos (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mafuz_segredos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mafuz_segredos FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mafuz_segredos TO service_role;

CREATE OR REPLACE FUNCTION public.mafuz_chamar_funcao(p_funcao text, p_corpo jsonb DEFAULT '{}'::jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_url    text;
  v_key    text;
  v_cron   text;
  v_header jsonb;
BEGIN
  SELECT value INTO v_url  FROM public.app_settings   WHERE key = 'supabase_url';
  SELECT value INTO v_key  FROM public.app_settings   WHERE key = 'supabase_anon_key';
  SELECT value INTO v_cron FROM public.mafuz_segredos WHERE key = 'cron_secret';
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE NOTICE 'mafuz_chamar_funcao: supabase_url/supabase_anon_key ausentes em app_settings; nada chamado.';
    RETURN NULL;
  END IF;
  IF v_cron IS NULL THEN
    RAISE NOTICE 'mafuz_chamar_funcao: cron_secret ausente em mafuz_segredos; a função vai recusar a chamada.';
  END IF;
  v_header := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key);
  IF v_cron IS NOT NULL THEN
    v_header := v_header || jsonb_build_object('x-cron-secret', v_cron);
  END IF;
  RETURN net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/' || p_funcao,
    headers := v_header,
    body := p_corpo
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.mafuz_chamar_funcao(text, jsonb) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Conferência depois de aplicar (rode à mão no SQL Editor):
--   Contas com papel 'broker' que NÃO estão aprovadas nem vinculadas. Antes da
--   correção do assign-role qualquer conta podia ter se dado esse papel.
--
--   SELECT r.user_id, u.email, u.created_at
--     FROM public.user_roles r JOIN auth.users u ON u.id = r.user_id
--    WHERE r.role = 'broker' AND NOT public.is_trusted_broker(r.user_id)
--    ORDER BY u.created_at DESC;
--
--   Para retirar o papel de quem não deveria ter:
--   DELETE FROM public.user_roles WHERE role = 'broker' AND user_id = '<id>';
-- ---------------------------------------------------------------------------
