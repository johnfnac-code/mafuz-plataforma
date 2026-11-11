
-- Broker distribution rules table
CREATE TABLE public.broker_distribution_rules (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agency_user_id UUID NOT NULL,
  broker_id UUID NOT NULL REFERENCES public.agency_brokers(id) ON DELETE CASCADE,
  regions TEXT[] DEFAULT '{}',
  property_types TEXT[] DEFAULT '{}',
  max_capacity INTEGER DEFAULT 20,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.broker_distribution_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Agency can view own rules" ON public.broker_distribution_rules FOR SELECT USING (auth.uid() = agency_user_id);
CREATE POLICY "Agency can insert own rules" ON public.broker_distribution_rules FOR INSERT WITH CHECK (auth.uid() = agency_user_id);
CREATE POLICY "Agency can update own rules" ON public.broker_distribution_rules FOR UPDATE USING (auth.uid() = agency_user_id);
CREATE POLICY "Agency can delete own rules" ON public.broker_distribution_rules FOR DELETE USING (auth.uid() = agency_user_id);

CREATE TRIGGER update_broker_distribution_rules_updated_at
  BEFORE UPDATE ON public.broker_distribution_rules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Lead audit trail table
CREATE TABLE public.lead_audit_trail (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agency_user_id UUID NOT NULL,
  lead_id UUID NOT NULL REFERENCES public.agency_leads(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  performed_by UUID,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.lead_audit_trail ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Agency can view own audit" ON public.lead_audit_trail FOR SELECT USING (auth.uid() = agency_user_id);
CREATE POLICY "Agency can insert audit" ON public.lead_audit_trail FOR INSERT WITH CHECK (auth.uid() = agency_user_id);
