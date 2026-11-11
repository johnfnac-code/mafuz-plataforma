
-- Broker-Property Matches (auto-match + manual confirmation)
CREATE TABLE public.broker_property_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_user_id uuid NOT NULL,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  match_score numeric DEFAULT 0,
  match_reason text,
  status text NOT NULL DEFAULT 'suggested',
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(broker_user_id, property_id)
);

ALTER TABLE public.broker_property_matches ENABLE ROW LEVEL SECURITY;

-- Broker can see their own matches
CREATE POLICY "Brokers can view own matches" ON public.broker_property_matches
  FOR SELECT TO authenticated USING (auth.uid() = broker_user_id);

-- Broker can update own matches (confirm/reject)
CREATE POLICY "Brokers can update own matches" ON public.broker_property_matches
  FOR UPDATE TO authenticated USING (auth.uid() = broker_user_id);

-- System/property owner can insert matches
CREATE POLICY "Authenticated can insert matches" ON public.broker_property_matches
  FOR INSERT TO authenticated WITH CHECK (true);

-- Anyone can view confirmed matches (for property detail page)
CREATE POLICY "Anyone can view confirmed matches" ON public.broker_property_matches
  FOR SELECT USING (status = 'confirmed');

-- Broker Reviews
CREATE TABLE public.broker_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_user_id uuid NOT NULL,
  reviewer_user_id uuid NOT NULL,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(reviewer_user_id, appointment_id)
);

ALTER TABLE public.broker_reviews ENABLE ROW LEVEL SECURITY;

-- Anyone can view broker reviews
CREATE POLICY "Anyone can view broker reviews" ON public.broker_reviews
  FOR SELECT USING (true);

-- Authenticated users can insert reviews
CREATE POLICY "Users can insert own reviews" ON public.broker_reviews
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = reviewer_user_id);

-- Broker Search Requests (24h guarantee)
CREATE TABLE public.broker_search_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
  buyer_preferences jsonb DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  assigned_brokers uuid[] DEFAULT '{}',
  responses jsonb DEFAULT '[]'::jsonb,
  deadline_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.broker_search_requests ENABLE ROW LEVEL SECURITY;

-- Brokers can view search requests
CREATE POLICY "Brokers can view search requests" ON public.broker_search_requests
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'broker'::app_role));

-- Brokers can update search requests (respond)
CREATE POLICY "Brokers can update search requests" ON public.broker_search_requests
  FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'broker'::app_role));

-- System can insert search requests
CREATE POLICY "Anyone can insert search requests" ON public.broker_search_requests
  FOR INSERT WITH CHECK (true);

-- Add bio to broker_profiles
ALTER TABLE public.broker_profiles ADD COLUMN IF NOT EXISTS bio text;
ALTER TABLE public.broker_profiles ADD COLUMN IF NOT EXISTS total_visits integer DEFAULT 0;
ALTER TABLE public.broker_profiles ADD COLUMN IF NOT EXISTS avg_rating numeric DEFAULT 0;
ALTER TABLE public.broker_profiles ADD COLUMN IF NOT EXISTS review_count integer DEFAULT 0;
