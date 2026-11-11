-- ============================================================
-- Agenda integrada dos corretores
--
-- Marketplace aberto: qualquer corretor APROVADO recebe agendamento de qualquer
-- comprador, sobre qualquer imóvel. A visita nasce vinculada a UM corretor:
--   * link personalizado → corretor resolvido pelo TOKEN (à prova de forja)
--   * vitrine / "ver todos" → corretor escolhido pelo comprador
--
-- Grade FIXA global: Seg–Sex, 09:00–18:00, slots de 1h30
--   (09:00 · 10:30 · 12:00 · 13:30 · 15:00 · 16:30).
-- Slot escolhido é confirmado na hora e some da agenda de todos — o índice único
-- parcial garante isso no banco (à prova de corrida entre dois compradores).
--
-- Os inserts diretos que o ScheduleVisitModal fazia (buyer_id = uuid aleatório,
-- property_id = uuid aleatório) violavam RLS e FK. Toda escrita passa a ser via
-- a RPC SECURITY DEFINER create_appointment().
-- ============================================================

-- 1. AFROUXAR COLUNAS ----------------------------------------------------------
-- A visita pode ser genérica (sem imóvel específico) e o vendedor é derivado do
-- imóvel quando houver. buyer_id continua NOT NULL (a RPC preenche com auth.uid()
-- ou um id sintético para o visitante anônimo).
ALTER TABLE public.appointments ALTER COLUMN property_id DROP NOT NULL;
ALTER TABLE public.appointments ALTER COLUMN seller_id  DROP NOT NULL;

-- 2. ANTI-DOUBLE-BOOKING -------------------------------------------------------
-- Dois compradores não podem ocupar o mesmo slot de um corretor. Só vale para
-- visitas vivas (pending/confirmed) — cancelar libera o horário de novo.
CREATE UNIQUE INDEX IF NOT EXISTS uq_appointment_broker_slot
  ON public.appointments (broker_id, scheduled_date, scheduled_time)
  WHERE status IN ('pending', 'confirmed') AND broker_id IS NOT NULL;

-- 3. RLS: o corretor gerencia as próprias visitas (confirmar/concluir/cancelar) -
-- Leitura por broker_id = auth.uid() já existe (migration base). Faltava o UPDATE.
DROP POLICY IF EXISTS "Brokers can update assigned appointments" ON public.appointments;
CREATE POLICY "Brokers can update assigned appointments" ON public.appointments
  FOR UPDATE USING (auth.uid() = broker_id) WITH CHECK (auth.uid() = broker_id);

-- 4. RPC: horários já ocupados de um corretor (para calcular os livres) ---------
-- Pública: expõe SOMENTE (data, hora) das visitas vivas — nenhuma PII do
-- comprador. O front subtrai isso da grade fixa para montar os slots livres.
CREATE OR REPLACE FUNCTION public.broker_booked_slots(
  p_broker_user_id uuid,
  p_from           date,
  p_to             date
)
RETURNS TABLE (scheduled_date date, scheduled_time text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.scheduled_date, to_char(a.scheduled_time, 'HH24:MI')
    FROM public.appointments a
   WHERE a.broker_id = p_broker_user_id
     AND a.status IN ('pending', 'confirmed')
     AND a.scheduled_date BETWEEN p_from AND p_to;
$$;

GRANT EXECUTE ON FUNCTION public.broker_booked_slots(uuid, date, date) TO anon, authenticated;

-- 5. RPC: criação da visita, com corretor resolvido NO SERVIDOR -----------------
-- Anônimo consegue agendar (SECURITY DEFINER contorna a policy de INSERT). O lead
-- do funil continua sendo criado no front pelas RPCs já testadas
-- (create_vitrine_lead / create_attributed_lead) — aqui cuidamos só do
-- appointment + a notificação para o corretor.
CREATE OR REPLACE FUNCTION public.create_appointment(
  p_broker_user_id uuid DEFAULT NULL,
  p_referral_token text DEFAULT NULL,
  p_property_id    uuid DEFAULT NULL,
  p_date           date DEFAULT NULL,
  p_time           text DEFAULT NULL,
  p_name           text DEFAULT NULL,
  p_phone          text DEFAULT NULL,
  p_email          text DEFAULT NULL,
  p_notes          text DEFAULT NULL
)
RETURNS TABLE (appointment_id uuid, broker_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_broker  uuid;
  v_seller  uuid;
  v_buyer   uuid := coalesce(auth.uid(), gen_random_uuid());
  v_ptitle  text;
  v_bname   text;
  v_appt_id uuid;
  v_dow     int;
  -- grade fixa — espelha SLOT_TIMES em src/lib/agenda.ts. Manter em sync.
  v_slots   text[] := ARRAY['09:00','10:30','12:00','13:30','15:00','16:30'];
BEGIN
  IF coalesce(btrim(p_name), '') = '' OR coalesce(btrim(p_phone), '') = '' THEN
    RAISE EXCEPTION 'dados_incompletos';
  END IF;
  IF p_date IS NULL OR p_time IS NULL THEN
    RAISE EXCEPTION 'slot_invalido';
  END IF;

  -- Corretor: o TOKEN do link vence; na ausência dele, o escolhido pelo comprador.
  IF p_referral_token IS NOT NULL THEN
    SELECT l.broker_user_id INTO v_broker
      FROM public.broker_referral_links l
     WHERE l.token = p_referral_token
       AND l.revoked_at IS NULL
       AND l.expires_at > now()
     LIMIT 1;
  END IF;
  IF v_broker IS NULL THEN
    v_broker := p_broker_user_id;
  END IF;
  IF v_broker IS NULL THEN
    RAISE EXCEPTION 'corretor_obrigatorio';
  END IF;

  -- O corretor precisa estar aprovado (mesmo gate da vitrine e dos links).
  SELECT pr.full_name INTO v_bname
    FROM public.broker_profiles bp
    JOIN public.profiles pr ON pr.user_id = bp.user_id
   WHERE bp.user_id = v_broker AND bp.approval_status = 'approved';
  IF v_bname IS NULL THEN
    RAISE EXCEPTION 'corretor_invalido';
  END IF;

  -- Slot precisa estar na grade, em dia útil (Seg–Sex) e no futuro.
  IF NOT (p_time = ANY(v_slots)) THEN
    RAISE EXCEPTION 'slot_invalido';
  END IF;
  v_dow := extract(dow FROM p_date);   -- 0=Dom .. 6=Sáb
  IF v_dow = 0 OR v_dow = 6 THEN
    RAISE EXCEPTION 'slot_invalido';
  END IF;
  IF p_date < current_date
     OR (p_date = current_date AND p_time::time <= current_time) THEN
    RAISE EXCEPTION 'slot_passado';
  END IF;

  -- Vendedor / título derivados do imóvel, quando houver.
  IF p_property_id IS NOT NULL THEN
    SELECT user_id, title INTO v_seller, v_ptitle
      FROM public.properties WHERE id = p_property_id;
  END IF;

  -- Grava a visita. O índice único parcial barra a corrida por um mesmo slot.
  BEGIN
    INSERT INTO public.appointments (
      property_id, buyer_id, seller_id, broker_id,
      scheduled_date, scheduled_time, duration_minutes, status,
      buyer_name, buyer_email, buyer_phone, notes
    ) VALUES (
      p_property_id, v_buyer, v_seller, v_broker,
      p_date, p_time::time, 90, 'confirmed',
      btrim(p_name), NULLIF(btrim(p_email), ''), btrim(p_phone), NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_appt_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'slot_ocupado';
  END;

  -- Notifica o corretor (sino do dashboard).
  INSERT INTO public.notifications (user_id, title, message, type, related_entity_type, related_entity_id)
  VALUES (
    v_broker,
    'Nova visita agendada',
    btrim(p_name) || ' agendou uma visita para ' || to_char(p_date, 'DD/MM') || ' às ' || p_time
      || coalesce(' — ' || v_ptitle, ''),
    'appointment', 'appointment', v_appt_id
  );

  RETURN QUERY SELECT v_appt_id, v_bname;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_appointment(uuid, text, uuid, date, text, text, text, text, text)
  TO anon, authenticated;
