-- ============================================================================
-- Pool de captação — imóveis de proprietário sem corretor captador
--
-- properties.listing_broker_id já registra o captador (ver 20260707120000). O
-- que faltava era o outro lado: o imóvel anunciado direto pelo PROPRIETÁRIO
-- nasce sem captador nenhum, some no meio do marketplace e nunca vira trabalho
-- de ninguém. O corretor não tinha como descobrir esses imóveis nem se
-- apresentar como captador deles.
--
-- Aqui entram as duas pontas:
--   • list_capture_pool  — o que está publicado, sem captador e cujo dono não é
--     corretor nem imobiliária (ou seja: proprietário particular).
--   • claim_property_capture — o corretor aprovado reivindica a captação.
--     Grava em property_capture_claims (auditoria + teto anti-monopólio) e só
--     então preenche listing_broker_id.
--
-- A tabela de claims existe separada do properties porque listing_broker_id
-- também é preenchido por outros caminhos (o corretor que cadastra o próprio
-- imóvel em /anunciar, a agência via ListingBrokerSelect). Contar o teto pela
-- coluna puniria o corretor por cadastrar imóveis seus.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.property_capture_claims (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id     uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  broker_user_id  uuid NOT NULL,
  claimed_at      timestamptz NOT NULL DEFAULT now(),
  -- Um imóvel tem um captador só. É esta unique que resolve a corrida entre
  -- dois corretores clicando "Captar" no mesmo segundo.
  CONSTRAINT property_capture_claims_property_unique UNIQUE (property_id)
);

CREATE INDEX IF NOT EXISTS idx_capture_claims_broker
  ON public.property_capture_claims(broker_user_id);

ALTER TABLE public.property_capture_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Broker views own capture claims" ON public.property_capture_claims;
CREATE POLICY "Broker views own capture claims" ON public.property_capture_claims
  FOR SELECT USING (auth.uid() = broker_user_id);

DROP POLICY IF EXISTS "Owner views claims on own properties" ON public.property_capture_claims;
CREATE POLICY "Owner views claims on own properties" ON public.property_capture_claims
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = property_capture_claims.property_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Super admin views all capture claims" ON public.property_capture_claims;
CREATE POLICY "Super admin views all capture claims" ON public.property_capture_claims
  FOR SELECT USING (public.has_role(auth.uid(), 'super_admin'));

-- Escrita só pela RPC (SECURITY DEFINER): nenhuma policy de INSERT/UPDATE.

-- ----------------------------------------------------------------------------
-- Listagem do pool
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_capture_pool(
  p_limit  integer DEFAULT 30,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id            uuid,
  title         text,
  neighborhood  text,
  city          text,
  price         numeric,
  bedrooms      integer,
  bathrooms     integer,
  area_total    numeric,
  property_type text,
  listing_type  text,
  created_at    timestamptz,
  total_count   bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH pool AS (
    SELECT p.*
    FROM public.properties p
    WHERE p.status = 'published'
      AND p.listing_broker_id IS NULL
      -- Dono é proprietário particular: nem corretor, nem imobiliária. Imóvel
      -- de agência sem captador definido é assunto interno dela, não pool.
      AND NOT EXISTS (SELECT 1 FROM public.broker_profiles b WHERE b.user_id = p.user_id)
      AND NOT EXISTS (SELECT 1 FROM public.agency_profiles a WHERE a.user_id = p.user_id)
      AND NOT EXISTS (SELECT 1 FROM public.property_capture_claims c WHERE c.property_id = p.id)
  )
  SELECT
    pool.id, pool.title, pool.neighborhood, pool.city, pool.price,
    pool.bedrooms, pool.bathrooms, pool.area_total,
    pool.property_type, pool.listing_type, pool.created_at,
    (SELECT COUNT(*) FROM pool) AS total_count
  FROM pool
  ORDER BY pool.created_at DESC
  LIMIT GREATEST(p_limit, 0) OFFSET GREATEST(p_offset, 0);
$$;

REVOKE ALL ON FUNCTION public.list_capture_pool(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_capture_pool(integer, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- Reivindicar a captação
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_property_capture(p_property_id uuid)
RETURNS public.property_capture_claims
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid        uuid := auth.uid();
  v_approval   text;
  v_status     text;
  v_owner      uuid;
  v_broker_id  uuid;
  v_active     integer;
  v_claim      public.property_capture_claims;
  MAX_CLAIMS   constant integer := 20;  -- mesmo teto anti-monopólio da vitrine
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'nao_autenticado';
  END IF;

  -- Mesma régua de occupy_vitrine_slot: a aprovação é o gate. Captador entra na
  -- posição 0 da vitrine, e a vitrine pública só mostra corretor aprovado —
  -- deixar um pendente captar seria "captou e não aparece".
  SELECT approval_status INTO v_approval
  FROM public.broker_profiles WHERE user_id = v_uid;
  IF v_approval IS NULL THEN
    RAISE EXCEPTION 'nao_corretor';
  END IF;
  IF v_approval IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'nao_aprovado';
  END IF;

  SELECT status, user_id, listing_broker_id
    INTO v_status, v_owner, v_broker_id
  FROM public.properties WHERE id = p_property_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'imovel_inexistente';
  END IF;
  IF v_status IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'imovel_nao_publicado';
  END IF;
  IF v_broker_id IS NOT NULL THEN
    RAISE EXCEPTION 'ja_captado';
  END IF;
  IF v_owner = v_uid THEN
    RAISE EXCEPTION 'imovel_proprio';
  END IF;
  IF EXISTS (SELECT 1 FROM public.broker_profiles b WHERE b.user_id = v_owner)
     OR EXISTS (SELECT 1 FROM public.agency_profiles a WHERE a.user_id = v_owner) THEN
    RAISE EXCEPTION 'fora_do_pool';
  END IF;

  SELECT COUNT(*) INTO v_active
  FROM public.property_capture_claims WHERE broker_user_id = v_uid;
  IF v_active >= MAX_CLAIMS THEN
    RAISE EXCEPTION 'limite_atingido';
  END IF;

  -- A unique em property_id decide quem chegou primeiro.
  BEGIN
    INSERT INTO public.property_capture_claims (property_id, broker_user_id)
    VALUES (p_property_id, v_uid)
    RETURNING * INTO v_claim;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'ja_captado';
  END;

  UPDATE public.properties
  SET listing_broker_id = v_uid
  WHERE id = p_property_id AND listing_broker_id IS NULL;

  INSERT INTO public.audit_events (user_id, event_type, metadata)
  VALUES (v_uid, 'property_capture_claimed', jsonb_build_object('property_id', p_property_id));

  RETURN v_claim;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_property_capture(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_property_capture(uuid) TO authenticated;
