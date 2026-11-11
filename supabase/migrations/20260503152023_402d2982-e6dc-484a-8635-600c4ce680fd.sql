
-- =============================
-- FASE 1: Marketplace Owner <-> Brokers
-- =============================

-- 1) Properties: abertura para marketplace de corretores
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS open_to_brokers boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_broker_rating numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allowed_regions text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS commission_offered_pct numeric DEFAULT 0.5,
  ADD COLUMN IF NOT EXISTS marketplace_notes text;

CREATE INDEX IF NOT EXISTS idx_properties_open_to_brokers
  ON public.properties(open_to_brokers) WHERE open_to_brokers = true;

-- 2) broker_property_matches: novos campos do fluxo
ALTER TABLE public.broker_property_matches
  ADD COLUMN IF NOT EXISTS broker_message text,
  ADD COLUMN IF NOT EXISTS owner_response text,
  ADD COLUMN IF NOT EXISTS applied_at timestamptz,
  ADD COLUMN IF NOT EXISTS responded_at timestamptz;

-- Garantir unicidade broker+property
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'broker_property_matches_unique'
  ) THEN
    ALTER TABLE public.broker_property_matches
      ADD CONSTRAINT broker_property_matches_unique UNIQUE (broker_user_id, property_id);
  END IF;
END $$;

-- 3) Policies: corretores podem se candidatar a imóveis abertos
DROP POLICY IF EXISTS "Brokers can apply to open properties" ON public.broker_property_matches;
CREATE POLICY "Brokers can apply to open properties"
ON public.broker_property_matches
FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = broker_user_id
  AND has_role(auth.uid(), 'broker'::app_role)
  AND EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.open_to_brokers = true
  )
);

-- Proprietários podem ver candidaturas nos seus imóveis
DROP POLICY IF EXISTS "Owners can view matches on own properties" ON public.broker_property_matches;
CREATE POLICY "Owners can view matches on own properties"
ON public.broker_property_matches
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.user_id = auth.uid()
  )
);

-- Proprietários podem atualizar (aceitar/rejeitar) candidaturas nos seus imóveis
DROP POLICY IF EXISTS "Owners can respond to matches" ON public.broker_property_matches;
CREATE POLICY "Owners can respond to matches"
ON public.broker_property_matches
FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.user_id = auth.uid()
  )
);

-- 4) Trigger: notifica proprietário ao receber candidatura
CREATE OR REPLACE FUNCTION public.notify_owner_on_broker_application()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_title text;
  v_broker_name text;
BEGIN
  IF NEW.status <> 'applied' THEN RETURN NEW; END IF;

  SELECT user_id, title INTO v_owner, v_title
  FROM public.properties WHERE id = NEW.property_id;

  SELECT COALESCE(full_name, 'Corretor') INTO v_broker_name
  FROM public.profiles WHERE user_id = NEW.broker_user_id;

  IF v_owner IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, related_entity_type, related_entity_id)
    VALUES (
      v_owner, 'info',
      'Nova candidatura de corretor',
      v_broker_name || ' se candidatou para ' || COALESCE(v_title, 'seu imóvel'),
      'broker_property_match', NEW.id
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_notify_owner_application ON public.broker_property_matches;
CREATE TRIGGER trg_notify_owner_application
AFTER INSERT ON public.broker_property_matches
FOR EACH ROW EXECUTE FUNCTION public.notify_owner_on_broker_application();

-- 5) Trigger: notifica corretor quando proprietário responde
CREATE OR REPLACE FUNCTION public.notify_broker_on_owner_response()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
BEGIN
  IF NEW.status NOT IN ('accepted','rejected','confirmed') THEN RETURN NEW; END IF;
  IF OLD.status = NEW.status THEN RETURN NEW; END IF;

  SELECT title INTO v_title FROM public.properties WHERE id = NEW.property_id;

  INSERT INTO public.notifications (user_id, type, title, message, related_entity_type, related_entity_id)
  VALUES (
    NEW.broker_user_id,
    CASE WHEN NEW.status = 'rejected' THEN 'warning' ELSE 'success' END,
    CASE WHEN NEW.status = 'rejected' THEN 'Candidatura recusada'
         ELSE 'Candidatura aceita' END,
    'O proprietário ' ||
      CASE WHEN NEW.status = 'rejected' THEN 'recusou' ELSE 'aceitou' END
      || ' sua candidatura para ' || COALESCE(v_title, 'o imóvel'),
    'broker_property_match', NEW.id
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_notify_broker_response ON public.broker_property_matches;
CREATE TRIGGER trg_notify_broker_response
AFTER UPDATE ON public.broker_property_matches
FOR EACH ROW EXECUTE FUNCTION public.notify_broker_on_owner_response();
