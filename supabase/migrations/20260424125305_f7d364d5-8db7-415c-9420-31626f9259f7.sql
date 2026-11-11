-- Track neighborhood-level conversion analytics
CREATE TABLE IF NOT EXISTS public.neighborhood_metrics (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('view','gallery_click','property_click','lead','schedule_visit')),
  user_id UUID NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_nbhd_metrics_slug ON public.neighborhood_metrics(slug);
CREATE INDEX IF NOT EXISTS idx_nbhd_metrics_event ON public.neighborhood_metrics(event_type);
CREATE INDEX IF NOT EXISTS idx_nbhd_metrics_created ON public.neighborhood_metrics(created_at DESC);

ALTER TABLE public.neighborhood_metrics ENABLE ROW LEVEL SECURITY;

-- Anyone (even anonymous) can log an event
CREATE POLICY "Anyone can insert neighborhood metrics"
  ON public.neighborhood_metrics FOR INSERT
  WITH CHECK (true);

-- Only admins (agency role) can read aggregated metrics
CREATE POLICY "Admins can view neighborhood metrics"
  ON public.neighborhood_metrics FOR SELECT
  USING (public.has_role(auth.uid(), 'agency'));
