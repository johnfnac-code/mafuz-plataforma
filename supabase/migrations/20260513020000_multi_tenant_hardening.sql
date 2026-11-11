-- Two changes that move the system from MAFUZ-only-leaky toward proper per-agency
-- isolation, without breaking the existing MAFUZ ecosystem:
--
-- 1. agency_knowledge_base SELECT policy: was visible to ANY user with role
--    agency/broker (any tenant could read MAFUZ's 262 RAG entries). Tighten to
--    own-agency only. Service-role callers (market-ai, mfz-ia-internal) bypass
--    RLS via service_role key, so Gabi/Internal AI still see all entries for
--    the inventory grounding — those functions are MAFUZ-canonical anyway.
--
-- 2. mafuz_main_agency_id() was hardcoded to the ghost user `0c26adf0-…`
--    (`seed-legacy@whitestone.living`) which has no login. Anonymous /anunciar
--    submissions all land there and become orphaned. Repoint to the real MAFUZ
--    admin (yurimagalhaes2004@gmail.com / 199f6250-…) so the inbox is reachable.
--    A future migration can swap this for a settings-table lookup if MAFUZ
--    admin changes again.

DROP POLICY IF EXISTS "Agency team can view knowledge base" ON public.agency_knowledge_base;

CREATE POLICY "Agency can view own knowledge base"
  ON public.agency_knowledge_base
  FOR SELECT
  USING (active = true AND auth.uid() = agency_user_id);

CREATE OR REPLACE FUNCTION public.mafuz_main_agency_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT '199f6250-cb8c-4e83-88d8-1439e0e67d21'::uuid;
$function$;
