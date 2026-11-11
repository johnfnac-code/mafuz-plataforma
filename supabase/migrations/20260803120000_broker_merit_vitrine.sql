-- Ranking mensal de mérito do corretor e vagas adicionais de vitrine.
-- O WSI de imóveis continua independente: esta trilha mede performance comercial.

CREATE TABLE public.broker_merit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN (
    'sale_confirmed', 'appointment_confirmed', 'property_published',
    'broker_referral_converted', 'broker_onboarding_completed',
    'property_completed', 'property_images_completed', 'furniture_linked', 'admin_adjustment'
  )),
  points integer NOT NULL,
  ref_type text NOT NULL,
  ref_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (broker_user_id, action, ref_type, ref_id)
);
CREATE INDEX idx_broker_merit_events_ranking
  ON public.broker_merit_events (occurred_at, broker_user_id);

CREATE TABLE public.broker_merit_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_on date NOT NULL UNIQUE,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  closed_at timestamptz,
  closed_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);

CREATE TABLE public.broker_merit_rankings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES public.broker_merit_cycles(id) ON DELETE CASCADE,
  broker_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rank_position integer NOT NULL,
  score integer NOT NULL,
  sales_count integer NOT NULL DEFAULT 0,
  appointments_count integer NOT NULL DEFAULT 0,
  published_properties_count integer NOT NULL DEFAULT 0,
  eligible_for_grant boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, broker_user_id),
  UNIQUE (cycle_id, rank_position)
);

CREATE TABLE public.broker_merit_credit_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cycle_id uuid NOT NULL REFERENCES public.broker_merit_cycles(id) ON DELETE CASCADE,
  credits_granted integer NOT NULL DEFAULT 400 CHECK (credits_granted > 0),
  credits_spent integer NOT NULL DEFAULT 0 CHECK (credits_spent >= 0),
  expires_at timestamptz NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (broker_user_id, cycle_id),
  CHECK (credits_spent <= credits_granted)
);
CREATE INDEX idx_merit_credit_grants_available
  ON public.broker_merit_credit_grants (broker_user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE public.broker_merit_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE RESTRICT,
  lead_id uuid REFERENCES public.agency_leads(id) ON DELETE SET NULL,
  amount numeric,
  sold_at date NOT NULL DEFAULT current_date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'reversed')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  review_note text
);
CREATE INDEX idx_merit_sales_review ON public.broker_merit_sales (status, submitted_at DESC);

ALTER TABLE public.broker_merit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_merit_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_merit_rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_merit_credit_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_merit_sales ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Brokers read own merit events" ON public.broker_merit_events
  FOR SELECT USING (auth.uid() = broker_user_id);
CREATE POLICY "Brokers read own merit rankings" ON public.broker_merit_rankings
  FOR SELECT USING (auth.uid() = broker_user_id);
CREATE POLICY "Brokers read own merit grants" ON public.broker_merit_credit_grants
  FOR SELECT USING (auth.uid() = broker_user_id);
CREATE POLICY "Super admin reads merit events" ON public.broker_merit_events
  FOR SELECT USING (public.is_super_admin(auth.uid()));
CREATE POLICY "Super admin reads merit cycles" ON public.broker_merit_cycles
  FOR SELECT USING (public.is_super_admin(auth.uid()));
CREATE POLICY "Super admin reads merit rankings" ON public.broker_merit_rankings
  FOR SELECT USING (public.is_super_admin(auth.uid()));
CREATE POLICY "Super admin reads merit grants" ON public.broker_merit_credit_grants
  FOR SELECT USING (public.is_super_admin(auth.uid()));
CREATE POLICY "Brokers read own merit sales" ON public.broker_merit_sales
  FOR SELECT USING (auth.uid() = broker_user_id);
CREATE POLICY "Brokers submit own merit sales" ON public.broker_merit_sales
  FOR INSERT WITH CHECK (auth.uid() = broker_user_id AND status = 'pending');
CREATE POLICY "Super admin reads merit sales" ON public.broker_merit_sales
  FOR SELECT USING (public.is_super_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.broker_merit_points(p_action text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_action
    WHEN 'sale_confirmed' THEN 1000
    WHEN 'appointment_confirmed' THEN 150
    WHEN 'property_published' THEN 100
    WHEN 'broker_referral_converted' THEN 75
    WHEN 'broker_onboarding_completed' THEN 50
    WHEN 'property_completed' THEN 40
    WHEN 'property_images_completed' THEN 25
    WHEN 'furniture_linked' THEN 10
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.award_broker_merit(
  p_broker_user_id uuid,
  p_action text,
  p_ref_type text,
  p_ref_id uuid DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT now(),
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_points integer := public.broker_merit_points(p_action);
BEGIN
  IF p_broker_user_id IS NULL OR v_points <= 0 THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.broker_merit_events
    (broker_user_id, action, points, ref_type, ref_id, occurred_at, metadata)
  VALUES
    (p_broker_user_id, p_action, v_points, p_ref_type, p_ref_id, p_occurred_at, p_metadata)
  ON CONFLICT (broker_user_id, action, ref_type, ref_id) DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.broker_merit_credit_balance(p_broker_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(credits_granted - credits_spent), 0)::integer
  FROM public.broker_merit_credit_grants
  WHERE broker_user_id = p_broker_user_id
    AND revoked_at IS NULL
    AND expires_at > now();
$$;

CREATE OR REPLACE FUNCTION public.close_broker_merit_cycle(p_starts_on date DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start date := COALESCE(p_starts_on, (date_trunc('month', now()) - interval '1 month')::date);
  v_end date := (date_trunc('month', v_start) + interval '1 month - 1 day')::date;
  v_cycle_id uuid;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) AND NOT public.is_service_role() THEN
    RAISE EXCEPTION 'nao_autorizado';
  END IF;

  INSERT INTO public.broker_merit_cycles (starts_on, ends_on, status, closed_at, closed_by)
  VALUES (v_start, v_end, 'closed', now(), auth.uid())
  ON CONFLICT (starts_on) DO UPDATE SET starts_on = EXCLUDED.starts_on
  RETURNING id INTO v_cycle_id;

  IF EXISTS (SELECT 1 FROM public.broker_merit_rankings WHERE cycle_id = v_cycle_id) THEN
    RETURN v_cycle_id;
  END IF;

  INSERT INTO public.broker_merit_rankings
    (cycle_id, broker_user_id, rank_position, score, sales_count, appointments_count, published_properties_count, eligible_for_grant)
  SELECT
    v_cycle_id,
    ranked.broker_user_id,
    ranked.rank_position,
    ranked.score,
    ranked.sales_count,
    ranked.appointments_count,
    ranked.published_properties_count,
    ranked.rank_position <= 50
  FROM (
    SELECT
      e.broker_user_id,
      row_number() OVER (
        ORDER BY SUM(e.points) DESC,
          COUNT(*) FILTER (WHERE e.action = 'sale_confirmed') DESC,
          COUNT(*) FILTER (WHERE e.action = 'appointment_confirmed') DESC,
          COUNT(*) FILTER (WHERE e.action = 'property_published') DESC,
          e.broker_user_id
      )::integer AS rank_position,
      SUM(e.points)::integer AS score,
      COUNT(*) FILTER (WHERE e.action = 'sale_confirmed')::integer AS sales_count,
      COUNT(*) FILTER (WHERE e.action = 'appointment_confirmed')::integer AS appointments_count,
      COUNT(*) FILTER (WHERE e.action = 'property_published')::integer AS published_properties_count
    FROM public.broker_merit_events e
    JOIN public.broker_profiles bp ON bp.user_id = e.broker_user_id
    WHERE e.occurred_at >= v_start
      AND e.occurred_at < (v_end + 1)
      AND bp.approval_status = 'approved'
    GROUP BY e.broker_user_id
  ) ranked;

  INSERT INTO public.broker_merit_credit_grants (broker_user_id, cycle_id, expires_at)
  SELECT broker_user_id, v_cycle_id, now() + interval '30 days'
  FROM public.broker_merit_rankings
  WHERE cycle_id = v_cycle_id AND eligible_for_grant
  ON CONFLICT (broker_user_id, cycle_id) DO NOTHING;

  RETURN v_cycle_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_broker_merit_sale(p_sale_id uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_sale public.broker_merit_sales;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN RAISE EXCEPTION 'nao_autorizado'; END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'reversed') THEN RAISE EXCEPTION 'decisao_invalida'; END IF;
  SELECT * INTO v_sale FROM public.broker_merit_sales WHERE id = p_sale_id FOR UPDATE;
  IF v_sale.id IS NULL THEN RAISE EXCEPTION 'venda_nao_encontrada'; END IF;
  IF p_decision = 'approved' AND v_sale.status <> 'pending' THEN RAISE EXCEPTION 'venda_ja_revisada'; END IF;
  IF p_decision = 'reversed' AND v_sale.status <> 'approved' THEN RAISE EXCEPTION 'venda_nao_aprovada'; END IF;

  UPDATE public.broker_merit_sales
  SET status = p_decision, reviewed_at = now(), reviewed_by = auth.uid(), review_note = p_note
  WHERE id = p_sale_id;

  IF p_decision = 'approved' THEN
    PERFORM public.award_broker_merit(v_sale.broker_user_id, 'sale_confirmed', 'merit_sale', v_sale.id, now(), jsonb_build_object('property_id', v_sale.property_id, 'amount', v_sale.amount));
  ELSIF p_decision = 'reversed' THEN
    INSERT INTO public.broker_merit_events (broker_user_id, action, points, ref_type, ref_id, metadata)
    VALUES (v_sale.broker_user_id, 'admin_adjustment', -1000, 'merit_sale_reversal', v_sale.id, jsonb_build_object('reason', p_note))
    ON CONFLICT (broker_user_id, action, ref_type, ref_id) DO NOTHING;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.occupy_merit_vitrine_slot(p_property_id uuid)
RETURNS public.property_vitrine_slots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cost integer;
  v_remaining integer;
  v_grant record;
  v_slot public.property_vitrine_slots;
  v_pos smallint;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.broker_profiles WHERE user_id = v_uid AND approval_status = 'approved'
  ) THEN RAISE EXCEPTION 'nao_corretor'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.properties WHERE id = p_property_id AND status = 'published') THEN
    RAISE EXCEPTION 'imovel_nao_publicado';
  END IF;
  IF EXISTS (SELECT 1 FROM public.property_vitrine_slots WHERE property_id = p_property_id AND broker_user_id = v_uid AND status = 'active') THEN
    RAISE EXCEPTION 'ja_ocupa';
  END IF;

  SELECT COALESCE(vitrine_credit_cost, public.vitrine_cost_for(price)) INTO v_cost
  FROM public.properties WHERE id = p_property_id;
  IF public.broker_merit_credit_balance(v_uid) < v_cost THEN RAISE EXCEPTION 'sem_credito_merito'; END IF;

  FOR v_pos IN 6..7 LOOP
    BEGIN
      INSERT INTO public.property_vitrine_slots
        (property_id, broker_user_id, slot_type, position, credits_spent, status, occupied_at, expires_at)
      VALUES (p_property_id, v_uid, 'merit', v_pos, v_cost, 'active', now(), now() + interval '30 days')
      RETURNING * INTO v_slot;
      EXIT;
    EXCEPTION WHEN unique_violation THEN CONTINUE;
    END;
  END LOOP;
  IF v_slot.id IS NULL THEN RAISE EXCEPTION 'sem_vaga_merito'; END IF;

  v_remaining := v_cost;
  FOR v_grant IN
    SELECT id, credits_granted - credits_spent AS available
    FROM public.broker_merit_credit_grants
    WHERE broker_user_id = v_uid AND revoked_at IS NULL AND expires_at > now() AND credits_spent < credits_granted
    ORDER BY expires_at, granted_at
    FOR UPDATE
  LOOP
    UPDATE public.broker_merit_credit_grants
    SET credits_spent = credits_spent + LEAST(v_remaining, v_grant.available)
    WHERE id = v_grant.id;
    v_remaining := v_remaining - LEAST(v_remaining, v_grant.available);
    EXIT WHEN v_remaining = 0;
  END LOOP;
  RETURN v_slot;
END;
$$;

CREATE OR REPLACE FUNCTION public.merit_on_appointment_confirmed()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed' AND NEW.broker_id IS NOT NULL THEN
    PERFORM public.award_broker_merit(NEW.broker_id, 'appointment_confirmed', 'appointment', NEW.id, now());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER merit_on_appointment_confirmed
  AFTER UPDATE OF status ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.merit_on_appointment_confirmed();

CREATE OR REPLACE FUNCTION public.merit_on_property_published()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_broker uuid;
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    v_broker := COALESCE(NEW.listing_broker_id, CASE WHEN EXISTS (SELECT 1 FROM public.broker_profiles WHERE user_id = NEW.user_id) THEN NEW.user_id END);
    PERFORM public.award_broker_merit(v_broker, 'property_published', 'property', NEW.id, now());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER merit_on_property_published
  AFTER INSERT OR UPDATE OF status ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.merit_on_property_published();

CREATE OR REPLACE FUNCTION public.merit_on_furniture_linked()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.property_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.property_id IS NULL) THEN
    PERFORM public.award_broker_merit(NEW.user_id, 'furniture_linked', 'furniture', NEW.id, now());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER merit_on_furniture_linked
  AFTER INSERT OR UPDATE OF property_id ON public.furniture
  FOR EACH ROW EXECUTE FUNCTION public.merit_on_furniture_linked();

CREATE OR REPLACE FUNCTION public.merit_on_broker_verified()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'verified' AND OLD.status IS DISTINCT FROM 'verified' THEN
    PERFORM public.award_broker_merit(NEW.user_id, 'broker_onboarding_completed', 'broker_verification', NEW.user_id, now());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER merit_on_broker_verified
  AFTER UPDATE OF status ON public.broker_verifications
  FOR EACH ROW EXECUTE FUNCTION public.merit_on_broker_verified();

CREATE OR REPLACE FUNCTION public.evaluate_property_merit(p_property_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_property record;
  v_broker uuid;
  v_images integer;
BEGIN
  SELECT id, user_id, listing_broker_id, status, title, description, address, city,
         neighborhood, price, property_type, bedrooms, bathrooms, area_total
    INTO v_property
    FROM public.properties
   WHERE id = p_property_id;
  IF v_property.id IS NULL THEN RETURN; END IF;

  v_broker := COALESCE(v_property.listing_broker_id, CASE WHEN EXISTS (
    SELECT 1 FROM public.broker_profiles WHERE user_id = v_property.user_id
  ) THEN v_property.user_id END);
  IF v_broker IS NULL THEN RETURN; END IF;

  SELECT COUNT(*) INTO v_images FROM public.property_images WHERE property_id = p_property_id;
  IF v_images >= 8 THEN
    PERFORM public.award_broker_merit(v_broker, 'property_images_completed', 'property', p_property_id, now(), jsonb_build_object('images', v_images));
  END IF;
  IF v_images >= 8
    AND v_property.status = 'published'
    AND NULLIF(trim(v_property.title), '') IS NOT NULL
    AND NULLIF(trim(v_property.description), '') IS NOT NULL
    AND NULLIF(trim(v_property.address), '') IS NOT NULL
    AND NULLIF(trim(v_property.city), '') IS NOT NULL
    AND NULLIF(trim(v_property.neighborhood), '') IS NOT NULL
    AND v_property.price IS NOT NULL
    AND v_property.property_type IS NOT NULL
    AND v_property.bedrooms IS NOT NULL
    AND v_property.bathrooms IS NOT NULL
    AND v_property.area_total IS NOT NULL THEN
    PERFORM public.award_broker_merit(v_broker, 'property_completed', 'property', p_property_id, now(), jsonb_build_object('images', v_images));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.merit_on_property_changed()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM public.evaluate_property_merit(NEW.id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER merit_on_property_changed
  AFTER INSERT OR UPDATE OF status, title, description, address, city, neighborhood, price, property_type, bedrooms, bathrooms, area_total, listing_broker_id
  ON public.properties FOR EACH ROW EXECUTE FUNCTION public.merit_on_property_changed();

CREATE OR REPLACE FUNCTION public.merit_on_property_image_added()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM public.evaluate_property_merit(NEW.property_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER merit_on_property_image_added
  AFTER INSERT ON public.property_images
  FOR EACH ROW EXECUTE FUNCTION public.merit_on_property_image_added();

CREATE OR REPLACE FUNCTION public.merit_on_referral_converted()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'converted' AND OLD.status IS DISTINCT FROM 'converted'
    AND EXISTS (SELECT 1 FROM public.broker_profiles WHERE user_id = NEW.referrer_user_id) THEN
    PERFORM public.award_broker_merit(NEW.referrer_user_id, 'broker_referral_converted', 'referral', NEW.id, now());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER merit_on_referral_converted
  AFTER UPDATE OF status ON public.referrals
  FOR EACH ROW EXECUTE FUNCTION public.merit_on_referral_converted();

REVOKE EXECUTE ON FUNCTION public.close_broker_merit_cycle(date) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.occupy_merit_vitrine_slot(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_broker_merit_cycle(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.occupy_merit_vitrine_slot(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_broker_merit_sale(uuid, text, text) TO authenticated;
