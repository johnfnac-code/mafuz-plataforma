-- =============================================================================
-- Vitrine de Corretores — FASE 2 (vitrine pública + roteamento de lead)
-- Ver docs/vitrine-corretores-spec.md §6, §7.1
--
-- Depende da FASE 1 (20260704130000/130100). Entrega:
--   1. broker_vitrine_cards  — view pública-segura (nome/avatar + stats) dos
--      corretores APROVADOS, sem expor PII de profiles (phone/email/lgpd).
--   2. agency_leads.property_id / vitrine_broker_user_id — atribuição do lead
--      da vitrine ao imóvel e ao corretor contatado (semente da Fase 4).
--   3. create_vitrine_lead(...) — RPC SECURITY DEFINER que cria o lead
--      atribuído ao corretor do card, pulando o round-robin. Chamável por anon.
--   4. Agenda expire_vitrine_slots() via pg_cron (fecha o gap da Fase 1 §4.4).
-- =============================================================================

-- 1. VIEW PÚBLICA-SEGURA DOS CARDS DE CORRETOR ---------------------------------
-- profiles guarda phone/email/lgpd_consent (PII) e NÃO é legível publicamente.
-- Uma view SECURITY DEFINER (security_invoker = false) roda com o privilégio do
-- owner e expõe SOMENTE as colunas seguras dos corretores já aprovados — que já
-- são públicos na vitrine e na página "Anunciado por".
CREATE OR REPLACE VIEW public.broker_vitrine_cards
WITH (security_invoker = false) AS
  SELECT
    bp.user_id,
    p.full_name,
    p.avatar_url,
    bp.creci,
    bp.creci_uf,
    bp.specialty,
    bp.areas_of_operation,
    bp.years_experience,
    bp.bio,
    COALESCE(bp.avg_rating, 0)   AS avg_rating,
    COALESCE(bp.review_count, 0) AS review_count,
    COALESCE(bp.total_visits, 0) AS total_visits
  FROM public.broker_profiles bp
  JOIN public.profiles p ON p.user_id = bp.user_id
  WHERE bp.approval_status = 'approved';

GRANT SELECT ON public.broker_vitrine_cards TO anon, authenticated;

-- 2. ATRIBUIÇÃO DO LEAD DA VITRINE ---------------------------------------------
ALTER TABLE public.agency_leads
  ADD COLUMN IF NOT EXISTS property_id uuid,               -- imóvel de origem do lead
  ADD COLUMN IF NOT EXISTS vitrine_broker_user_id uuid;    -- corretor contatado na vitrine
COMMENT ON COLUMN public.agency_leads.vitrine_broker_user_id IS
  'Corretor escolhido pelo comprador na vitrine do imóvel (independe de vínculo com a agência). Semente da atribuição de venda (Fase 4).';

CREATE INDEX IF NOT EXISTS idx_agency_leads_vitrine_broker
  ON public.agency_leads(vitrine_broker_user_id) WHERE vitrine_broker_user_id IS NOT NULL;

-- 3. RPC: cria o lead da vitrine atribuído ao corretor do card ------------------
-- SECURITY DEFINER: contorna com segurança a ausência de INSERT anônimo em
-- agency_leads, aceitando somente a forma controlada abaixo. Resolve o
-- assigned_broker_id (agency_brokers.id) quando o corretor é membro da agência
-- principal — assim o trigger auto_assign_lead respeita a escolha (pula o
-- round-robin). Sempre grava vitrine_broker_user_id p/ atribuição.
CREATE OR REPLACE FUNCTION public.create_vitrine_lead(
  p_property_id     uuid,
  p_broker_user_id  uuid,
  p_name            text,
  p_email           text,
  p_phone           text,
  p_notes           text DEFAULT NULL,
  p_interest        text DEFAULT 'buy'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agency      uuid := public.mafuz_main_agency_id();
  v_assigned    uuid;
  v_ptitle      text;
  v_pneigh      text;
  v_interest    text;
  v_lead_id     uuid;
BEGIN
  IF coalesce(btrim(p_name), '') = '' OR coalesce(btrim(p_phone), '') = '' THEN
    RAISE EXCEPTION 'dados_incompletos';
  END IF;

  -- Contexto do imóvel (texto livre exibido no painel)
  SELECT title, neighborhood INTO v_ptitle, v_pneigh
  FROM public.properties WHERE id = p_property_id;

  -- Corretor é membro ativo da agência principal? Então atribui direto a ele.
  SELECT id INTO v_assigned
  FROM public.agency_brokers
  WHERE broker_user_id = p_broker_user_id
    AND agency_user_id = v_agency
    AND status = 'active'
  LIMIT 1;

  v_interest := COALESCE(NULLIF(btrim(p_interest), ''), 'buy');

  INSERT INTO public.agency_leads (
    agency_user_id, assigned_broker_id, vitrine_broker_user_id, property_id,
    name, email, phone, source, interest, property_interest, notes, stage, priority
  ) VALUES (
    v_agency, v_assigned, p_broker_user_id, p_property_id,
    btrim(p_name), NULLIF(btrim(p_email), ''), btrim(p_phone),
    'vitrine', v_interest,
    NULLIF(concat_ws(' — ', v_ptitle, v_pneigh), ''),
    NULLIF(btrim(p_notes), ''),
    'new', 'medium'
  )
  RETURNING id INTO v_lead_id;

  RETURN v_lead_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_vitrine_lead(uuid, uuid, text, text, text, text, text)
  TO anon, authenticated;

-- 4. JOB DE EXPIRAÇÃO (fecha o gap da Fase 1 §4.4) -----------------------------
-- expire_vitrine_slots() já existe (20260704130100); aqui só agendamos a cada
-- hora. Marca vagas-crédito vencidas como 'expired', liberando a posição.
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-vitrine-slots-hourly') THEN
    PERFORM cron.unschedule('expire-vitrine-slots-hourly');
  END IF;
END $$;

SELECT cron.schedule(
  'expire-vitrine-slots-hourly',
  '10 * * * *',                       -- toda hora cheia + 10min
  $$ SELECT public.expire_vitrine_slots(); $$
);
