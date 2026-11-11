
-- =============================================
-- WHITE STONE: SISTEMA DE CADASTRO COMPLETO
-- =============================================

-- 1) Enum de roles
CREATE TYPE public.app_role AS ENUM ('buyer_private', 'seller_private', 'broker');

-- 2) Profiles (dados comuns a todos os usuários)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Belo Horizonte',
  origin TEXT DEFAULT 'organic',
  lgpd_consent BOOLEAN NOT NULL DEFAULT false,
  lgpd_consent_at TIMESTAMPTZ,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3) User Roles (separada por segurança)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Security definer function para checar role sem recursão
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE POLICY "Users can view own roles" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own roles" ON public.user_roles
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- 4) Buyer Profiles
CREATE TABLE public.buyer_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  interest TEXT NOT NULL DEFAULT 'buy' CHECK (interest IN ('buy', 'rent')),
  purpose TEXT CHECK (purpose IN ('live', 'invest', 'business')),
  preferred_neighborhoods TEXT[] DEFAULT '{}',
  typology TEXT CHECK (typology IN ('apartment', 'house', 'penthouse', 'commercial', 'land')),
  min_bedrooms INT DEFAULT 1,
  min_parking INT DEFAULT 1,
  price_range_min NUMERIC,
  price_range_max NUMERIC,
  timeline TEXT CHECK (timeline IN ('0-30', '30-90', '90-180', '180+')),
  payment_method TEXT CHECK (payment_method IN ('cash', 'financing', 'mixed', 'need_guidance')),
  score TEXT DEFAULT 'C' CHECK (score IN ('A', 'B', 'C')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.buyer_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own buyer profile" ON public.buyer_profiles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own buyer profile" ON public.buyer_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own buyer profile" ON public.buyer_profiles
  FOR UPDATE USING (auth.uid() = user_id);

CREATE TRIGGER update_buyer_profiles_updated_at
  BEFORE UPDATE ON public.buyer_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5) Seller Profiles
CREATE TABLE public.seller_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  objective TEXT NOT NULL DEFAULT 'sell' CHECK (objective IN ('sell', 'rent')),
  owner_type TEXT DEFAULT 'owner' CHECK (owner_type IN ('owner', 'representative')),
  urgency TEXT CHECK (urgency IN ('0-30', '30-90', '90-180', 'no_rush')),
  expected_price_range TEXT,
  has_exclusivity TEXT CHECK (has_exclusivity IN ('yes', 'no', 'talking')),
  doc_status TEXT[] DEFAULT '{}',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.seller_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own seller profile" ON public.seller_profiles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own seller profile" ON public.seller_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own seller profile" ON public.seller_profiles
  FOR UPDATE USING (auth.uid() = user_id);

CREATE TRIGGER update_seller_profiles_updated_at
  BEFORE UPDATE ON public.seller_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 6) Broker Profiles
CREATE TABLE public.broker_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  creci TEXT NOT NULL,
  creci_uf TEXT NOT NULL DEFAULT 'MG',
  areas_of_operation TEXT[] DEFAULT '{BH}',
  specialty TEXT CHECK (specialty IN ('luxury_residential', 'commercial', 'launches', 'investment')),
  work_type TEXT DEFAULT 'autonomous' CHECK (work_type IN ('autonomous', 'linked')),
  linked_company_name TEXT,
  linked_company_cnpj TEXT,
  years_experience TEXT CHECK (years_experience IN ('0-2', '2-5', '5+')),
  typical_ticket TEXT CHECK (typical_ticket IN ('up_to_2m', '2m_5m', '5m_10m', '10m+')),
  availability TEXT CHECK (availability IN ('weekdays', 'weekends', 'both')),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  documents_verified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.broker_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own broker profile" ON public.broker_profiles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own broker profile" ON public.broker_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own broker profile" ON public.broker_profiles
  FOR UPDATE USING (auth.uid() = user_id);

CREATE TRIGGER update_broker_profiles_updated_at
  BEFORE UPDATE ON public.broker_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 7) Documents
CREATE TABLE public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  file_url TEXT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own documents" ON public.documents
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own documents" ON public.documents
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- 8) Audit/Events log
CREATE TABLE public.audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own events" ON public.audit_events
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "System can insert events" ON public.audit_events
  FOR INSERT WITH CHECK (true);

-- 9) Storage bucket for documents
INSERT INTO storage.buckets (id, name, public) VALUES ('user-documents', 'user-documents', false);

CREATE POLICY "Users can upload own docs" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'user-documents' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can view own docs" ON storage.objects
  FOR SELECT USING (bucket_id = 'user-documents' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 10) Function to get user roles (for frontend)
CREATE OR REPLACE FUNCTION public.get_user_roles(_user_id UUID)
RETURNS app_role[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(role), '{}') FROM public.user_roles WHERE user_id = _user_id
$$;
