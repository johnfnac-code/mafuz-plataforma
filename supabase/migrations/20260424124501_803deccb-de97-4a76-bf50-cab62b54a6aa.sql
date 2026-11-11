-- Trilha de auditoria da MFZ IA Interna
CREATE TABLE public.mfz_ia_audit (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  agency_user_id UUID NOT NULL,
  user_name TEXT,
  user_role TEXT,
  subject TEXT NOT NULL,
  question TEXT NOT NULL,
  answer_preview TEXT,
  tools_used TEXT[] DEFAULT '{}',
  data_sources TEXT[] DEFAULT '{}',
  tokens_in INTEGER DEFAULT 0,
  tokens_out INTEGER DEFAULT 0,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_mfz_ia_audit_agency_created ON public.mfz_ia_audit(agency_user_id, created_at DESC);
CREATE INDEX idx_mfz_ia_audit_user ON public.mfz_ia_audit(user_id);

ALTER TABLE public.mfz_ia_audit ENABLE ROW LEVEL SECURITY;

-- Admin (agency) vê tudo da sua imobiliária; corretor vê apenas o próprio
CREATE POLICY "Agency admin views all team audit"
ON public.mfz_ia_audit FOR SELECT
USING (auth.uid() = agency_user_id OR auth.uid() = user_id);

CREATE POLICY "Members can insert own audit"
ON public.mfz_ia_audit FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- RPC consolidada para alimentar contexto da MFZ IA Interna
CREATE OR REPLACE FUNCTION public.mfz_ia_internal_context(_agency_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
BEGIN
  -- Apenas o próprio admin/agency ou um corretor vinculado pode pedir contexto
  IF auth.uid() <> _agency_user_id AND NOT EXISTS (
    SELECT 1 FROM public.agency_brokers
    WHERE agency_user_id = _agency_user_id AND broker_user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT jsonb_build_object(
    'pipeline', (
      SELECT jsonb_build_object(
        'total', COUNT(*),
        'by_stage', COALESCE(jsonb_object_agg(stage, cnt) FILTER (WHERE stage IS NOT NULL), '{}'::jsonb)
      ) FROM (
        SELECT stage, COUNT(*) AS cnt FROM public.agency_leads
        WHERE agency_user_id = _agency_user_id GROUP BY stage
      ) s
    ),
    'hot_leads', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'stage', stage, 'priority', priority,
        'budget', budget_range, 'last_contact', last_contact_at
      ) ORDER BY updated_at DESC), '[]'::jsonb)
      FROM (
        SELECT * FROM public.agency_leads
        WHERE agency_user_id = _agency_user_id AND priority = 'high'
        ORDER BY updated_at DESC LIMIT 10
      ) h
    ),
    'brokers', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'name', broker_name, 'status', status,
        'leads', leads_assigned, 'deals', deals_closed, 'score', performance_score
      )), '[]'::jsonb)
      FROM public.agency_brokers WHERE agency_user_id = _agency_user_id
    ),
    'properties', (
      SELECT jsonb_build_object(
        'total', COUNT(*),
        'published', COUNT(*) FILTER (WHERE status = 'published'),
        'avg_price', COALESCE(ROUND(AVG(price))::TEXT, '0'),
        'total_vgv', COALESCE(SUM(price)::TEXT, '0'),
        'by_type', COALESCE(jsonb_object_agg(property_type, type_count) FILTER (WHERE property_type IS NOT NULL), '{}'::jsonb)
      ) FROM (
        SELECT status, price, property_type, COUNT(*) OVER (PARTITION BY property_type) AS type_count
        FROM public.properties WHERE user_id = _agency_user_id
      ) p
    ),
    'appointments_next_7d', (
      SELECT COUNT(*) FROM public.appointments
      WHERE seller_id = _agency_user_id
        AND scheduled_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7
    ),
    'open_proposals', (
      SELECT COUNT(*) FROM public.proposals
      WHERE seller_id = _agency_user_id AND status = 'pending'
    ),
    'generated_at', now()
  ) INTO result;

  RETURN result;
END;
$$;