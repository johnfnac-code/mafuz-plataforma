
-- Add 'agency' to the app_role enum
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'agency';

-- Agency profiles table
CREATE TABLE public.agency_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  company_name text NOT NULL,
  cnpj text,
  creci_j text,
  creci_uf text NOT NULL DEFAULT 'MG',
  address text,
  city text NOT NULL DEFAULT 'Belo Horizonte',
  phone text,
  website text,
  logo_url text,
  plan text NOT NULL DEFAULT 'starter',
  max_brokers integer NOT NULL DEFAULT 5,
  max_listings integer NOT NULL DEFAULT 20,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agency_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own agency profile" ON public.agency_profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own agency profile" ON public.agency_profiles FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own agency profile" ON public.agency_profiles FOR UPDATE USING (auth.uid() = user_id);

-- Agency brokers (link brokers to agencies)
CREATE TABLE public.agency_brokers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_user_id uuid NOT NULL,
  broker_user_id uuid,
  broker_name text NOT NULL,
  broker_email text NOT NULL,
  broker_phone text,
  creci text,
  status text NOT NULL DEFAULT 'active',
  invited_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz,
  performance_score numeric DEFAULT 0,
  deals_closed integer DEFAULT 0,
  leads_assigned integer DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agency_brokers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Agency can view own brokers" ON public.agency_brokers FOR SELECT USING (auth.uid() = agency_user_id);
CREATE POLICY "Agency can insert own brokers" ON public.agency_brokers FOR INSERT WITH CHECK (auth.uid() = agency_user_id);
CREATE POLICY "Agency can update own brokers" ON public.agency_brokers FOR UPDATE USING (auth.uid() = agency_user_id);
CREATE POLICY "Agency can delete own brokers" ON public.agency_brokers FOR DELETE USING (auth.uid() = agency_user_id);

-- Agency leads pipeline (kanban)
CREATE TABLE public.agency_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_user_id uuid NOT NULL,
  assigned_broker_id uuid REFERENCES public.agency_brokers(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text,
  phone text NOT NULL,
  source text DEFAULT 'manual',
  property_interest text,
  budget_range text,
  stage text NOT NULL DEFAULT 'new',
  priority text DEFAULT 'medium',
  notes text,
  last_contact_at timestamptz,
  next_follow_up_at timestamptz,
  lost_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agency_leads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Agency can view own leads" ON public.agency_leads FOR SELECT USING (auth.uid() = agency_user_id);
CREATE POLICY "Agency can insert own leads" ON public.agency_leads FOR INSERT WITH CHECK (auth.uid() = agency_user_id);
CREATE POLICY "Agency can update own leads" ON public.agency_leads FOR UPDATE USING (auth.uid() = agency_user_id);
CREATE POLICY "Agency can delete own leads" ON public.agency_leads FOR DELETE USING (auth.uid() = agency_user_id);

-- Triggers for updated_at
CREATE TRIGGER update_agency_profiles_updated_at BEFORE UPDATE ON public.agency_profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_agency_brokers_updated_at BEFORE UPDATE ON public.agency_brokers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_agency_leads_updated_at BEFORE UPDATE ON public.agency_leads FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
