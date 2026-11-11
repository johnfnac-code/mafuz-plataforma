-- ============================================================================
-- Vínculo corretor × imobiliária: explícito e sob aprovação da agência
--
-- Contexto do que estava errado:
--   * auto_link_broker_to_mafuz_trigger (migration 20260430154557) vinculava
--     TODO novo corretor à MAFUZ no INSERT de user_roles, ignorando a escolha
--     "autônomo" vs "vinculado" e qual imobiliária o corretor selecionou.
--   * O onboarding gravava só um texto livre (broker_profiles.linked_company_name),
--     sem vincular a uma agência real.
--   * Não havia como o corretor listar agências (RLS de agency_profiles só
--     deixa o dono ler o próprio perfil) nem criar o vínculo (RLS de
--     agency_brokers só deixa a própria agência inserir).
--
-- Esta migration:
--   1. Remove o trigger e a função de auto-vínculo à MAFUZ.
--   2. list_agencies()        — lista pública (id/nome/cidade) para o dropdown.
--   3. request_agency_link()  — corretor cria o vínculo com status 'pending';
--                               a agência aprova/recusa pelo painel.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Remover o auto-vínculo à MAFUZ por completo
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS auto_link_broker_to_mafuz_trigger ON public.user_roles;
DROP FUNCTION IF EXISTS public.auto_link_broker_to_mafuz();

-- ----------------------------------------------------------------------------
-- 2. list_agencies(): dropdown de imobiliárias para o corretor escolher
--    SECURITY DEFINER expõe apenas id/nome/cidade — não vaza cnpj/plano/limites,
--    e evita afrouxar a RLS de agency_profiles.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_agencies()
RETURNS TABLE (user_id uuid, company_name text, city text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT user_id, company_name, city
  FROM public.agency_profiles
  ORDER BY company_name ASC;
$$;

REVOKE EXECUTE ON FUNCTION public.list_agencies() FROM anon;
GRANT EXECUTE ON FUNCTION public.list_agencies() TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. request_agency_link(): corretor solicita vínculo (status 'pending')
--    SECURITY DEFINER porque a RLS de INSERT em agency_brokers só permite a
--    própria agência inserir. Aqui o broker insere uma solicitação para si
--    mesmo, e a agência decide (UPDATE status → 'active' / 'rejected').
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_agency_link(p_agency_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_broker     uuid := auth.uid();
  v_email      text;
  v_name       text;
  v_phone      text;
  v_existing   uuid;
  v_new_id     uuid;
BEGIN
  IF v_broker IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  -- A agência precisa existir.
  IF NOT EXISTS (SELECT 1 FROM public.agency_profiles WHERE user_id = p_agency_user_id) THEN
    RAISE EXCEPTION 'agência % não encontrada', p_agency_user_id;
  END IF;

  -- Dados do corretor (profiles → fallback auth.users).
  SELECT email, full_name, phone INTO v_email, v_name, v_phone
  FROM public.profiles WHERE user_id = v_broker;

  IF v_email IS NULL THEN
    SELECT email, COALESCE(raw_user_meta_data->>'full_name', email)
      INTO v_email, v_name
    FROM auth.users WHERE id = v_broker;
  END IF;

  -- Já existe vínculo com essa agência? não duplica. Se foi recusado antes,
  -- reabre como 'pending'; se já está ativo/pendente, mantém como está.
  SELECT id INTO v_existing
  FROM public.agency_brokers
  WHERE agency_user_id = p_agency_user_id AND broker_user_id = v_broker
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    UPDATE public.agency_brokers
       SET status = 'pending'
     WHERE id = v_existing AND status = 'rejected';
    RETURN v_existing;
  END IF;

  -- Existe registro pré-importado pela agência via e-mail? assume esse.
  UPDATE public.agency_brokers
     SET broker_user_id = v_broker,
         status = 'pending'
   WHERE agency_user_id = p_agency_user_id
     AND broker_user_id IS NULL
     AND lower(broker_email) = lower(COALESCE(v_email, ''))
  RETURNING id INTO v_existing;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- Cria a solicitação pendente.
  INSERT INTO public.agency_brokers (
    agency_user_id, broker_user_id, broker_email, broker_name, broker_phone, status
  ) VALUES (
    p_agency_user_id, v_broker,
    COALESCE(v_email, v_broker::text || '@broker.local'),
    COALESCE(v_name, 'Corretor'),
    v_phone, 'pending'
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_agency_link(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.request_agency_link(uuid) TO authenticated;
