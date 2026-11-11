-- =============================================================================
-- Item 85 — Match de Imóveis para a IMOBILIÁRIA, pago com créditos da conta dela
--
-- Decisão de produto (11/09/2026): a imobiliária assina um plano e recebe
-- créditos. Com eles, ela coloca corretores DA EQUIPE na vitrine dos imóveis DA
-- CARTEIRA — a regra "respeitar a carteira/afiliação" do item.
--
-- Nada de tabela nova para o saldo: `broker_credit_ledger` já é chaveado por um
-- uuid de conta (`broker_user_id`), e a conta da imobiliária é um uuid como
-- outro qualquer. O nome ficou "broker_" por história; a partir daqui ele é o
-- livro de créditos de QUALQUER conta. O mesmo vale para `broker_subscriptions`,
-- que o webhook já preenche por `metadata.user_id`.
--
-- O que muda:
--   1. `property_vitrine_slots.paid_by_user_id` — quem pagou a vaga. Sem isso a
--      imobiliária não teria como listar nem liberar as vagas que comprou para
--      a equipe (o slot é do corretor).
--   2. `agency_team_ids()` — a imobiliária + corretores com vínculo ativo.
--   3. RPC `occupy_vitrine_slot_as_agency(imóvel, corretor)` — atômica,
--      SECURITY DEFINER, mesma escada de validações de `occupy_vitrine_slot`.
--   4. `release_vitrine_slot` aceita quem pagou, não só o corretor.
--   5. RLS: admins da imobiliária leem o livro, a assinatura e as vagas pagas.
-- =============================================================================

-- 1. QUEM PAGOU A VAGA ---------------------------------------------------------
ALTER TABLE public.property_vitrine_slots
  ADD COLUMN IF NOT EXISTS paid_by_user_id uuid;

COMMENT ON COLUMN public.property_vitrine_slots.paid_by_user_id IS
  'Conta que pagou a vaga quando não foi o próprio corretor (imobiliária que ocupou para a equipe). NULL = o corretor pagou.';

CREATE INDEX IF NOT EXISTS idx_vitrine_paid_by
  ON public.property_vitrine_slots(paid_by_user_id)
  WHERE paid_by_user_id IS NOT NULL;

-- 2. EQUIPE DE UMA IMOBILIÁRIA ---------------------------------------------------
-- A própria conta + corretores com vínculo ATIVO. É a definição de carteira:
-- imóvel anunciado ou captado por alguém daqui.
CREATE OR REPLACE FUNCTION public.agency_team_ids(p_agency uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_agency
  UNION
  SELECT ab.broker_user_id
    FROM public.agency_brokers ab
   WHERE ab.agency_user_id = p_agency
     AND ab.status = 'active'
     AND ab.broker_user_id IS NOT NULL;
$$;

REVOKE EXECUTE ON FUNCTION public.agency_team_ids(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agency_team_ids(uuid) TO authenticated;

-- 3. OCUPAR VAGA COMO IMOBILIÁRIA ------------------------------------------------
-- A identidade da imobiliária vem de `my_agency_ids()` (auth.uid()), nunca de
-- parâmetro: quem chama não escolhe de qual conta sai o crédito.
CREATE OR REPLACE FUNCTION public.occupy_vitrine_slot_as_agency(
  p_property_id    uuid,
  p_broker_user_id uuid
)
RETURNS public.property_vitrine_slots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid             uuid := auth.uid();
  v_agency          uuid;
  v_approval        text;
  v_broker_approval text;
  v_price           numeric;
  v_status          text;
  v_owner           uuid;
  v_listing_broker  uuid;
  v_cost            integer;
  v_balance         integer;
  v_active          integer;
  v_pos             smallint;
  v_slot            public.property_vitrine_slots;
  MAX_SLOTS         constant integer := 20;   -- mesmo teto anti-monopólio do corretor
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'nao_autenticado';
  END IF;

  SELECT t.id INTO v_agency FROM public.my_agency_ids() AS t(id) LIMIT 1;
  IF v_agency IS NULL THEN
    RAISE EXCEPTION 'nao_imobiliaria';
  END IF;

  SELECT approval_status INTO v_approval
    FROM public.agency_profiles WHERE user_id = v_agency;
  IF v_approval IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'imobiliaria_nao_aprovada';
  END IF;

  -- O corretor precisa ser da equipe (vínculo ativo) e estar aprovado.
  IF NOT EXISTS (
    SELECT 1 FROM public.agency_brokers ab
     WHERE ab.agency_user_id = v_agency
       AND ab.broker_user_id = p_broker_user_id
       AND ab.status = 'active'
  ) THEN
    RAISE EXCEPTION 'corretor_fora_da_equipe';
  END IF;

  SELECT approval_status INTO v_broker_approval
    FROM public.broker_profiles WHERE user_id = p_broker_user_id;
  IF v_broker_approval IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'corretor_nao_aprovado';
  END IF;

  -- Imóvel publicado E da carteira.
  SELECT price, status, user_id, listing_broker_id
    INTO v_price, v_status, v_owner, v_listing_broker
    FROM public.properties WHERE id = p_property_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'imovel_inexistente';
  END IF;
  IF v_status IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'imovel_nao_publicado';
  END IF;
  -- EXISTS e não `IN`: com listing_broker_id NULL, um `x IN (...) OR NULL`
  -- vira NULL, o NOT de NULL é NULL, e o IF deixaria passar imóvel de fora.
  IF NOT EXISTS (
    SELECT 1 FROM public.agency_team_ids(v_agency) AS t(id)
     WHERE t.id = v_owner OR t.id = v_listing_broker
  ) THEN
    RAISE EXCEPTION 'fora_da_carteira';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.property_vitrine_slots
     WHERE property_id = p_property_id
       AND broker_user_id = p_broker_user_id
       AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'ja_ocupa';
  END IF;

  SELECT COUNT(*) INTO v_active
    FROM public.property_vitrine_slots
   WHERE broker_user_id = p_broker_user_id AND status = 'active' AND slot_type = 'credit';
  IF v_active >= MAX_SLOTS THEN
    RAISE EXCEPTION 'limite_atingido';
  END IF;

  v_cost := COALESCE(
    (SELECT vitrine_credit_cost FROM public.properties WHERE id = p_property_id),
    public.vitrine_cost_for(v_price)
  );

  -- Trava a conta durante a transação: dois admins ocupando ao mesmo tempo não
  -- podem gastar o mesmo saldo duas vezes.
  PERFORM pg_advisory_xact_lock(hashtext('credit_account:' || v_agency::text));
  v_balance := public.broker_credit_balance(v_agency);
  IF v_balance < v_cost THEN
    RAISE EXCEPTION 'sem_saldo';
  END IF;

  FOR v_pos IN 3..7 LOOP
    BEGIN
      INSERT INTO public.property_vitrine_slots
        (property_id, broker_user_id, slot_type, position, credits_spent, status,
         occupied_at, expires_at, paid_by_user_id)
      VALUES
        (p_property_id, p_broker_user_id, 'credit', v_pos, v_cost, 'active',
         now(), now() + interval '30 days', v_agency)
      RETURNING * INTO v_slot;

      INSERT INTO public.broker_credit_ledger
        (broker_user_id, delta, reason, ref_type, ref_id, note)
      VALUES
        (v_agency, -v_cost, 'spend', 'vitrine_slot', v_slot.id,
         'Vaga na vitrine para corretor da equipe');

      RETURN v_slot;
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  RAISE EXCEPTION 'sem_vaga';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.occupy_vitrine_slot_as_agency(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.occupy_vitrine_slot_as_agency(uuid, uuid) TO authenticated;

-- 4. LIBERAR — o corretor da vaga OU a conta que pagou --------------------------
CREATE OR REPLACE FUNCTION public.release_vitrine_slot(p_slot_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.property_vitrine_slots
     SET status = 'released'
   WHERE id = p_slot_id
     AND status = 'active'
     AND (
       broker_user_id = auth.uid()
       OR paid_by_user_id IN (SELECT public.my_agency_ids())
     );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'vaga_nao_encontrada';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_vitrine_slot(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.release_vitrine_slot(uuid) TO authenticated;

-- 5. RLS: admins da imobiliária enxergam o que é da conta ---------------------
DROP POLICY IF EXISTS "Agency admins read agency ledger" ON public.broker_credit_ledger;
CREATE POLICY "Agency admins read agency ledger" ON public.broker_credit_ledger
  FOR SELECT USING (broker_user_id IN (SELECT public.my_agency_ids()));

DROP POLICY IF EXISTS "Agency admins read agency subscription" ON public.broker_subscriptions;
CREATE POLICY "Agency admins read agency subscription" ON public.broker_subscriptions
  FOR SELECT USING (broker_user_id IN (SELECT public.my_agency_ids()));

DROP POLICY IF EXISTS "Agencies read slots they paid" ON public.property_vitrine_slots;
CREATE POLICY "Agencies read slots they paid" ON public.property_vitrine_slots
  FOR SELECT USING (paid_by_user_id IN (SELECT public.my_agency_ids()));
