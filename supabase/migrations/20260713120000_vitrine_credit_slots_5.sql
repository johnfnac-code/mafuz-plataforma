-- ============================================================================
-- Vitrine: aumenta as vagas de crédito de 3 → 5 por imóvel
--
-- Layout novo da vitrine (até 8 slots por imóvel):
--   posição 0    = captador  (computado na leitura, sem linha)
--   posição 1..2 = agência   (reservadas por plano)
--   posição 3..7 = crédito   (corretor gasta crédito) — antes era 3..5
--
-- Só o range do loop muda; não há CHECK constraint em position (é smallint),
-- e o unique parcial uq_vitrine_position_active continua garantindo 1 ocupante
-- por posição. Espelhado no client em src/lib/dbCredits.ts (constante 5).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.occupy_vitrine_slot(p_property_id uuid)
RETURNS public.property_vitrine_slots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid       uuid := auth.uid();
  v_approval  text;
  v_price     numeric;
  v_status    text;
  v_cost      integer;
  v_balance   integer;
  v_active    integer;
  v_pos       smallint;
  v_slot      public.property_vitrine_slots;
  MAX_SLOTS   constant integer := 20;   -- teto anti-monopólio (global, configurável)
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'nao_autenticado';
  END IF;

  -- Precisa ser corretor cadastrado E aprovado (a aprovação valida quem pode
  -- se candidatar a aparecer na vitrine).
  SELECT approval_status INTO v_approval
  FROM public.broker_profiles WHERE user_id = v_uid;
  IF v_approval IS NULL THEN
    RAISE EXCEPTION 'nao_corretor';
  END IF;
  IF v_approval IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'nao_aprovado';
  END IF;

  -- Imóvel publicado?
  SELECT price, status INTO v_price, v_status
  FROM public.properties WHERE id = p_property_id;
  IF v_price IS NULL AND v_status IS NULL THEN
    RAISE EXCEPTION 'imovel_inexistente';
  END IF;
  IF v_status IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'imovel_nao_publicado';
  END IF;

  -- Já ocupa vaga ativa nesse imóvel?
  IF EXISTS (
    SELECT 1 FROM public.property_vitrine_slots
    WHERE property_id = p_property_id AND broker_user_id = v_uid AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'ja_ocupa';
  END IF;

  -- Teto anti-monopólio
  SELECT COUNT(*) INTO v_active
  FROM public.property_vitrine_slots
  WHERE broker_user_id = v_uid AND status = 'active' AND slot_type = 'credit';
  IF v_active >= MAX_SLOTS THEN
    RAISE EXCEPTION 'limite_atingido';
  END IF;

  -- Custo e saldo
  v_cost := COALESCE(
    (SELECT vitrine_credit_cost FROM public.properties WHERE id = p_property_id),
    public.vitrine_cost_for(v_price)
  );
  v_balance := public.broker_credit_balance(v_uid);
  IF v_balance < v_cost THEN
    RAISE EXCEPTION 'sem_saldo';
  END IF;

  -- Tenta ocupar a primeira posição livre entre 3..7 (unique parcial resolve corrida).
  FOR v_pos IN 3..7 LOOP
    BEGIN
      INSERT INTO public.property_vitrine_slots
        (property_id, broker_user_id, slot_type, position, credits_spent, status, occupied_at, expires_at)
      VALUES
        (p_property_id, v_uid, 'credit', v_pos, v_cost, 'active', now(), now() + interval '30 days')
      RETURNING * INTO v_slot;

      INSERT INTO public.broker_credit_ledger (broker_user_id, delta, reason, ref_type, ref_id, note)
      VALUES (v_uid, -v_cost, 'spend', 'vitrine_slot', v_slot.id, 'Ocupação de vaga na vitrine');

      RETURN v_slot;
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  RAISE EXCEPTION 'sem_vaga';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.occupy_vitrine_slot(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.occupy_vitrine_slot(uuid) TO authenticated;
