
-- =============================================
-- PHASE 1: COMPLETE BACKEND FOR DASHBOARD
-- =============================================

-- 1. PROPERTIES TABLE
CREATE TABLE public.properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  description text,
  property_type text NOT NULL DEFAULT 'apartment',
  neighborhood text NOT NULL,
  city text NOT NULL DEFAULT 'Belo Horizonte',
  address text,
  price numeric NOT NULL,
  area_total numeric,
  area_built numeric,
  bedrooms integer DEFAULT 0,
  suites integer DEFAULT 0,
  bathrooms integer DEFAULT 0,
  parking_spots integer DEFAULT 0,
  year_built integer,
  condominium_fee numeric,
  iptu numeric,
  amenities text[] DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft',
  boost_plan text DEFAULT 'none',
  featured boolean DEFAULT false,
  views_count integer DEFAULT 0,
  shares_count integer DEFAULT 0,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view published properties" ON public.properties
  FOR SELECT USING (status = 'published' OR auth.uid() = user_id);

CREATE POLICY "Users can insert own properties" ON public.properties
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own properties" ON public.properties
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own properties" ON public.properties
  FOR DELETE USING (auth.uid() = user_id);

CREATE TRIGGER update_properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. PROPERTY IMAGES TABLE
CREATE TABLE public.property_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  file_url text NOT NULL,
  label text,
  sort_order integer DEFAULT 0,
  is_cover boolean DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.property_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view property images" ON public.property_images
  FOR SELECT USING (true);

CREATE POLICY "Users can insert own property images" ON public.property_images
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own property images" ON public.property_images
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own property images" ON public.property_images
  FOR DELETE USING (auth.uid() = user_id);

-- 3. APPOINTMENTS TABLE (Calendar)
CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  broker_id uuid,
  scheduled_date date NOT NULL,
  scheduled_time time NOT NULL,
  duration_minutes integer DEFAULT 60,
  status text NOT NULL DEFAULT 'pending',
  notes text,
  buyer_name text,
  buyer_email text,
  buyer_phone text,
  confirmation_sent boolean DEFAULT false,
  reminder_sent boolean DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Buyers can view own appointments" ON public.appointments
  FOR SELECT USING (auth.uid() = buyer_id);

CREATE POLICY "Sellers can view appointments on their properties" ON public.appointments
  FOR SELECT USING (auth.uid() = seller_id);

CREATE POLICY "Brokers can view assigned appointments" ON public.appointments
  FOR SELECT USING (auth.uid() = broker_id);

CREATE POLICY "Authenticated users can create appointments" ON public.appointments
  FOR INSERT WITH CHECK (auth.uid() = buyer_id);

CREATE POLICY "Sellers can update appointments on their properties" ON public.appointments
  FOR UPDATE USING (auth.uid() = seller_id);

CREATE POLICY "Buyers can update own appointments" ON public.appointments
  FOR UPDATE USING (auth.uid() = buyer_id);

CREATE TRIGGER update_appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. PROPOSALS TABLE
CREATE TABLE public.proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  proposed_value numeric NOT NULL,
  payment_method text,
  conditions text,
  status text NOT NULL DEFAULT 'pending',
  seller_response text,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Buyers can view own proposals" ON public.proposals
  FOR SELECT USING (auth.uid() = buyer_id);

CREATE POLICY "Sellers can view proposals on their properties" ON public.proposals
  FOR SELECT USING (auth.uid() = seller_id);

CREATE POLICY "Buyers can create proposals" ON public.proposals
  FOR INSERT WITH CHECK (auth.uid() = buyer_id);

CREATE POLICY "Sellers can update proposals on their properties" ON public.proposals
  FOR UPDATE USING (auth.uid() = seller_id);

CREATE TRIGGER update_proposals_updated_at
  BEFORE UPDATE ON public.proposals
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5. PROPERTY DOCUMENTS TABLE (Checklist)
CREATE TABLE public.property_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  doc_type text NOT NULL,
  doc_label text NOT NULL,
  file_url text,
  status text NOT NULL DEFAULT 'pending',
  notes text,
  uploaded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.property_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own property documents" ON public.property_documents
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own property documents" ON public.property_documents
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own property documents" ON public.property_documents
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own property documents" ON public.property_documents
  FOR DELETE USING (auth.uid() = user_id);

CREATE TRIGGER update_property_documents_updated_at
  BEFORE UPDATE ON public.property_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 6. WHITE STONE INDEX (WSI) SCORES
CREATE TABLE public.property_wsi_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  overall_score numeric NOT NULL DEFAULT 0,
  documentation_score numeric DEFAULT 0,
  photos_score numeric DEFAULT 0,
  location_score numeric DEFAULT 0,
  structure_score numeric DEFAULT 0,
  amenities_score numeric DEFAULT 0,
  price_competitiveness_score numeric DEFAULT 0,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  details jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(property_id)
);

ALTER TABLE public.property_wsi_scores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view WSI scores" ON public.property_wsi_scores
  FOR SELECT USING (true);

CREATE POLICY "System can manage WSI scores" ON public.property_wsi_scores
  FOR ALL USING (auth.uid() = (SELECT user_id FROM public.properties WHERE id = property_id));

CREATE TRIGGER update_wsi_scores_updated_at
  BEFORE UPDATE ON public.property_wsi_scores
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 7. NOTIFICATIONS TABLE
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info',
  related_entity_type text,
  related_entity_id uuid,
  read boolean DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own notifications" ON public.notifications
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can update own notifications" ON public.notifications
  FOR UPDATE USING (auth.uid() = user_id);

-- Allow service role / edge functions to insert notifications
CREATE POLICY "System can insert notifications" ON public.notifications
  FOR INSERT WITH CHECK (true);

-- 8. FAVORITES TABLE
CREATE TABLE public.favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, property_id)
);

ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own favorites" ON public.favorites
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own favorites" ON public.favorites
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own favorites" ON public.favorites
  FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- SECURITY FIXES (from previous scan)
-- =============================================

-- Fix 1: Restrict leads to brokers only
DROP POLICY IF EXISTS "Authenticated users can view leads" ON public.leads;
CREATE POLICY "Only brokers can view leads" ON public.leads
  FOR SELECT USING (public.has_role(auth.uid(), 'broker'));

-- Fix 2: Restrict property-images uploads to sellers/brokers
CREATE POLICY "Sellers and brokers can upload property images" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'property-images' 
    AND auth.uid() IS NOT NULL
    AND (public.has_role(auth.uid(), 'seller_private') OR public.has_role(auth.uid(), 'broker'))
  );

CREATE POLICY "Sellers and brokers can update property images" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'property-images'
    AND auth.uid() IS NOT NULL
    AND (public.has_role(auth.uid(), 'seller_private') OR public.has_role(auth.uid(), 'broker'))
  );

CREATE POLICY "Sellers and brokers can delete property images" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'property-images'
    AND auth.uid() IS NOT NULL
    AND (public.has_role(auth.uid(), 'seller_private') OR public.has_role(auth.uid(), 'broker'))
  );

-- Fix 3: Restrict role assignment (remove client-side insertion)
DROP POLICY IF EXISTS "Users can insert own roles" ON public.user_roles;

-- Create function for secure role assignment via edge functions
CREATE OR REPLACE FUNCTION public.assign_user_role(_user_id uuid, _role app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  VALUES (_user_id, _role)
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;

-- Enable realtime for appointments and notifications
ALTER PUBLICATION supabase_realtime ADD TABLE public.appointments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
