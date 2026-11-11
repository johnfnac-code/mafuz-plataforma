-- ============================================================
-- 1) Triggers de updated_at (16 tabelas)
-- ============================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'agency_brokers','agency_leads','agency_profiles','appointments',
    'broker_distribution_rules','broker_profiles','broker_property_matches',
    'broker_search_requests','buyer_profiles','leads','profiles','properties',
    'property_documents','property_wsi_scores','proposals','seller_profiles'
  ]) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', t);
  END LOOP;
END $$;

-- ============================================================
-- 2) Constante: ID da MAFUZ (ag\u00eancia principal)
-- ============================================================
CREATE OR REPLACE FUNCTION public.mafuz_main_agency_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT '0c26adf0-00b0-47dd-9312-369fe44951cd'::uuid;
$$;
REVOKE EXECUTE ON FUNCTION public.mafuz_main_agency_id() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mafuz_main_agency_id() TO authenticated;

-- ============================================================
-- 3) Trigger: auto-vincular novos corretores \u00e0 MAFUZ
-- ============================================================
CREATE OR REPLACE FUNCTION public.auto_link_broker_to_mafuz()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  mafuz_id uuid := public.mafuz_main_agency_id();
  user_email text;
  user_name text;
  user_phone text;
BEGIN
  IF NEW.role <> 'broker'::app_role THEN RETURN NEW; END IF;

  SELECT email, full_name, phone INTO user_email, user_name, user_phone
  FROM public.profiles WHERE user_id = NEW.user_id;

  IF user_email IS NULL THEN
    SELECT email, COALESCE(raw_user_meta_data->>'full_name', email)
      INTO user_email, user_name
    FROM auth.users WHERE id = NEW.user_id;
  END IF;

  -- J\u00e1 existe v\u00ednculo? n\u00e3o duplica
  IF EXISTS (
    SELECT 1 FROM public.agency_brokers
    WHERE agency_user_id = mafuz_id AND broker_user_id = NEW.user_id
  ) THEN RETURN NEW; END IF;

  -- Existe registro pelo e-mail (ex: corretor j\u00e1 importado)? vincula
  UPDATE public.agency_brokers
     SET broker_user_id = NEW.user_id, status = 'active', joined_at = COALESCE(joined_at, now())
   WHERE agency_user_id = mafuz_id AND broker_user_id IS NULL
     AND lower(broker_email) = lower(COALESCE(user_email, ''));

  IF FOUND THEN RETURN NEW; END IF;

  -- Cria registro novo
  INSERT INTO public.agency_brokers (
    agency_user_id, broker_user_id, broker_email, broker_name,
    broker_phone, status, joined_at
  ) VALUES (
    mafuz_id, NEW.user_id,
    COALESCE(user_email, NEW.user_id::text || '@mafuz.local'),
    COALESCE(user_name, 'Corretor MAFUZ'),
    user_phone, 'active', now()
  );

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'auto_link_broker_to_mafuz falhou: %', SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS auto_link_broker_to_mafuz_trigger ON public.user_roles;
CREATE TRIGGER auto_link_broker_to_mafuz_trigger
  AFTER INSERT ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.auto_link_broker_to_mafuz();

-- ============================================================
-- 4) Round-robin: pr\u00f3ximo corretor eleg\u00edvel
-- ============================================================
CREATE OR REPLACE FUNCTION public.next_broker_round_robin(
  _agency_user_id uuid,
  _property_type text DEFAULT NULL,
  _region text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  chosen uuid;
BEGIN
  SELECT ab.id INTO chosen
  FROM public.agency_brokers ab
  LEFT JOIN public.broker_distribution_rules r
    ON r.broker_id = ab.id AND r.is_active = true
  WHERE ab.agency_user_id = _agency_user_id
    AND ab.status = 'active'
    AND (
      r.id IS NULL
      OR (
        (array_length(r.property_types,1) IS NULL OR _property_type IS NULL OR _property_type = ANY(r.property_types))
        AND (array_length(r.regions,1) IS NULL OR _region IS NULL OR _region = ANY(r.regions))
      )
    )
    AND (
      r.id IS NULL OR (
        SELECT COUNT(*) FROM public.agency_leads al
        WHERE al.assigned_broker_id = ab.id AND al.stage NOT IN ('won','lost')
      ) < COALESCE(r.max_capacity, 20)
    )
  ORDER BY (
    SELECT COUNT(*) FROM public.agency_leads al
    WHERE al.assigned_broker_id = ab.id AND al.stage NOT IN ('won','lost')
  ) ASC, ab.created_at ASC
  LIMIT 1;

  RETURN chosen;
END $$;
REVOKE EXECUTE ON FUNCTION public.next_broker_round_robin(uuid,text,text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_broker_round_robin(uuid,text,text) TO authenticated;

-- ============================================================
-- 5) Trigger: auto-distribui\u00e7\u00e3o round-robin em novos leads
-- ============================================================
CREATE OR REPLACE FUNCTION public.auto_assign_lead_to_broker()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  region_hint text;
  type_hint text;
  chosen uuid;
BEGIN
  IF NEW.assigned_broker_id IS NOT NULL THEN RETURN NEW; END IF;

  -- Tenta extrair regi\u00e3o e tipo de property_interest (texto livre)
  region_hint := NULLIF(NEW.property_interest, '');
  type_hint := CASE
    WHEN NEW.property_interest ILIKE '%apartament%' THEN 'apartment'
    WHEN NEW.property_interest ILIKE '%casa%' THEN 'house'
    WHEN NEW.property_interest ILIKE '%cobert%' THEN 'penthouse'
    WHEN NEW.property_interest ILIKE '%comerc%' THEN 'commercial'
    ELSE NULL
  END;

  chosen := public.next_broker_round_robin(NEW.agency_user_id, type_hint, region_hint);

  IF chosen IS NOT NULL THEN
    NEW.assigned_broker_id := chosen;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS auto_assign_lead_trigger ON public.agency_leads;
CREATE TRIGGER auto_assign_lead_trigger
  BEFORE INSERT ON public.agency_leads
  FOR EACH ROW EXECUTE FUNCTION public.auto_assign_lead_to_broker();

-- ============================================================
-- 6) RPC: distribuir leads existentes sem corretor
-- ============================================================
CREATE OR REPLACE FUNCTION public.redistribute_unassigned_leads(_agency_user_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l RECORD;
  chosen uuid;
  total integer := 0;
BEGIN
  IF auth.uid() <> _agency_user_id THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR l IN
    SELECT id, property_interest FROM public.agency_leads
    WHERE agency_user_id = _agency_user_id AND assigned_broker_id IS NULL
  LOOP
    chosen := public.next_broker_round_robin(_agency_user_id, NULL, l.property_interest);
    IF chosen IS NOT NULL THEN
      UPDATE public.agency_leads SET assigned_broker_id = chosen WHERE id = l.id;
      total := total + 1;
    END IF;
  END LOOP;
  RETURN total;
END $$;
REVOKE EXECUTE ON FUNCTION public.redistribute_unassigned_leads(uuid) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redistribute_unassigned_leads(uuid) TO authenticated;

-- ============================================================
-- 7) \u00cdndices de performance
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_agency_brokers_user ON public.agency_brokers(broker_user_id);
CREATE INDEX IF NOT EXISTS idx_agency_brokers_agency ON public.agency_brokers(agency_user_id);
CREATE INDEX IF NOT EXISTS idx_agency_leads_agency ON public.agency_leads(agency_user_id);
CREATE INDEX IF NOT EXISTS idx_agency_leads_broker ON public.agency_leads(assigned_broker_id);
CREATE INDEX IF NOT EXISTS idx_agency_leads_stage ON public.agency_leads(stage);
CREATE INDEX IF NOT EXISTS idx_properties_user ON public.properties(user_id);
CREATE INDEX IF NOT EXISTS idx_properties_status ON public.properties(status);
CREATE INDEX IF NOT EXISTS idx_property_images_property ON public.property_images(property_id);
CREATE INDEX IF NOT EXISTS idx_appointments_seller ON public.appointments(seller_id);
CREATE INDEX IF NOT EXISTS idx_appointments_broker ON public.appointments(broker_id);
CREATE INDEX IF NOT EXISTS idx_dist_rules_agency ON public.broker_distribution_rules(agency_user_id);
CREATE INDEX IF NOT EXISTS idx_dist_rules_broker ON public.broker_distribution_rules(broker_id);
CREATE INDEX IF NOT EXISTS idx_lead_audit_lead ON public.lead_audit_trail(lead_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, read);

-- ============================================================
-- 8) Pol\u00edticas extras: ag\u00eancia ler regras de seus pr\u00f3prios corretores via JOIN
--    (j\u00e1 existe pol\u00edtica via agency_user_id = auth.uid(), suficiente)
-- ============================================================