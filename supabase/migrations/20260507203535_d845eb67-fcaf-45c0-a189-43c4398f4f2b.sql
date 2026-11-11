-- 1. Corrige RLS de leads para escopar por broker/agency atribuído
DROP POLICY IF EXISTS "Brokers and agencies can view leads" ON public.leads;
DROP POLICY IF EXISTS "Brokers and agencies can update leads" ON public.leads;

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS assigned_to uuid;

CREATE POLICY "Assigned broker/agency view leads" ON public.leads
FOR SELECT USING (
  auth.uid() = assigned_to
  OR (assigned_to IS NULL AND (has_role(auth.uid(), 'broker'::app_role) OR has_role(auth.uid(), 'agency'::app_role)))
);

CREATE POLICY "Assigned broker/agency update leads" ON public.leads
FOR UPDATE USING (
  auth.uid() = assigned_to
  OR (assigned_to IS NULL AND (has_role(auth.uid(), 'broker'::app_role) OR has_role(auth.uid(), 'agency'::app_role)))
);

-- 2. Atualiza comissão padrão para 3%
ALTER TABLE public.properties ALTER COLUMN commission_offered_pct SET DEFAULT 3;

-- 3. Índices de performance
CREATE INDEX IF NOT EXISTS idx_properties_status_city ON public.properties(status, city) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_properties_neighborhood ON public.properties(neighborhood);
CREATE INDEX IF NOT EXISTS idx_properties_user ON public.properties(user_id);
CREATE INDEX IF NOT EXISTS idx_agency_leads_agency_stage ON public.agency_leads(agency_user_id, stage);
CREATE INDEX IF NOT EXISTS idx_agency_leads_assigned ON public.agency_leads(assigned_broker_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, read) WHERE read = false;
CREATE INDEX IF NOT EXISTS idx_broker_matches_broker_status ON public.broker_property_matches(broker_user_id, status);
CREATE INDEX IF NOT EXISTS idx_property_images_property ON public.property_images(property_id);
CREATE INDEX IF NOT EXISTS idx_leads_assigned ON public.leads(assigned_to);