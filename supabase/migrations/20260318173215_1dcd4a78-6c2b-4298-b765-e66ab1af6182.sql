
-- Fix overly permissive INSERT on broker_property_matches
DROP POLICY "Authenticated can insert matches" ON public.broker_property_matches;
CREATE POLICY "Property owners can create matches" ON public.broker_property_matches
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM public.properties WHERE id = property_id AND user_id = auth.uid())
    OR has_role(auth.uid(), 'broker'::app_role)
  );

-- Fix overly permissive INSERT on broker_search_requests
DROP POLICY "Anyone can insert search requests" ON public.broker_search_requests;
CREATE POLICY "Authenticated can insert search requests" ON public.broker_search_requests
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- Fix overly permissive INSERT on broker_reviews (already scoped, but let's verify)
-- broker_reviews INSERT is already scoped to reviewer_user_id = auth.uid(), so it's fine
