
-- Fix: audit_events INSERT policy should require authenticated user
DROP POLICY "System can insert events" ON public.audit_events;
CREATE POLICY "Authenticated users can insert events" ON public.audit_events
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = user_id);
