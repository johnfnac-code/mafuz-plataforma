-- =============================================================================
-- Vitrine de Corretores + Créditos — FASE 1 (funções e RPCs)
-- Ver docs/vitrine-corretores-spec.md
-- =============================================================================

-- 1. CUSTO DO CRÉDITO por faixa de preço (fallback quando properties.vitrine_credit_cost é null)
CREATE OR REPLACE FUNCTION public.vitrine_cost_for(p_price numeric)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_price IS NULL       THEN 20
    WHEN p_price < 500000      THEN 10
    WHEN p_price < 1000000     THEN 20
    WHEN p_price < 3000000     THEN 40
    ELSE 80
  END;
$$;

-- 2. SALDO do corretor (helper interno)
CREATE OR REPLACE FUNCTION public.broker_credit_balance(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(delta), 0)::integer
  FROM public.broker_credit_ledger
  WHERE broker_user_id = p_user;
$$;

-- 3. OCUPAR VAGA-CRÉDITO — atômico, SECURITY DEFINER
--    Usa auth.uid() como corretor (nunca confia em parâmetro de identidade).
CREATE OR REPLACE FUNCTION public.occupy_vitrine_slot(p_property_id uuid)
RETURNS public.property_vitrine_slots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid       uuid := auth.uid();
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

  -- Precisa ser corretor cadastrado (modelo liberal: sem gate de aprovação/rating)
  IF NOT EXISTS (SELECT 1 FROM public.broker_profiles WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'nao_corretor';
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

  -- Tenta ocupar a primeira posição livre entre 3..5. A unique parcial
  -- (property_id, position) resolve a corrida: se dois pegam a mesma posição,
  -- um falha com unique_violation e tentamos a próxima.
  FOR v_pos IN 3..5 LOOP
    BEGIN
      INSERT INTO public.property_vitrine_slots
        (property_id, broker_user_id, slot_type, position, credits_spent, status, occupied_at, expires_at)
      VALUES
        (p_property_id, v_uid, 'credit', v_pos, v_cost, 'active', now(), now() + interval '30 days')
      RETURNING * INTO v_slot;

      -- Débito no ledger (mesma transação)
      INSERT INTO public.broker_credit_ledger (broker_user_id, delta, reason, ref_type, ref_id, note)
      VALUES (v_uid, -v_cost, 'spend', 'vitrine_slot', v_slot.id, 'Ocupação de vaga na vitrine');

      RETURN v_slot;
    EXCEPTION WHEN unique_violation THEN
      -- posição tomada nesse meio-tempo (ou o broker já ocupa) — tenta próxima
      CONTINUE;
    END;
  END LOOP;

  -- Nenhuma das 3 vagas-crédito livre
  RAISE EXCEPTION 'sem_vaga';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.occupy_vitrine_slot(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.occupy_vitrine_slot(uuid) TO authenticated;

-- 4. LIBERAR VAGA — sem reembolso (política MVP)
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
     AND broker_user_id = auth.uid()
     AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'vaga_nao_encontrada';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_vitrine_slot(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.release_vitrine_slot(uuid) TO authenticated;

-- 5. EXPIRAÇÃO — chamada por job agendado (pg_cron ou edge function).
--    Marca vagas-crédito vencidas como expiradas, liberando a posição. Sem reembolso.
CREATE OR REPLACE FUNCTION public.expire_vitrine_slots()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  WITH expired AS (
    UPDATE public.property_vitrine_slots
       SET status = 'expired'
     WHERE status = 'active' AND slot_type = 'credit' AND expires_at < now()
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_count FROM expired;
  RETURN v_count;
END;
$$;

-- 6. TRIGGER: imóvel sai de 'published' → libera vagas ativas (sem reembolso)
CREATE OR REPLACE FUNCTION public.release_slots_on_unpublish()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM 'published' AND OLD.status = 'published' THEN
    UPDATE public.property_vitrine_slots
       SET status = 'released'
     WHERE property_id = NEW.id AND status = 'active';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_release_slots_on_unpublish
  AFTER UPDATE OF status ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.release_slots_on_unpublish();
