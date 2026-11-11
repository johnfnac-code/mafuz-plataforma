-- Pending-approval flow: WSI<60 listings become `pending_approval` and are
-- approved either by the White Stone super_admin (cross-agency) or by the agency
-- the listing is routed to. Implements:
--
--  1. is_super_admin()                      — role check helper (cross-agency vision)
--  2. pending_listings routing + RLS        — super admin sees ALL; agency sees its own;
--                                             agency_user_id default NULL (set explicitly by client)
--  3. approve_pending_listing() / reject_…  — SECURITY DEFINER RPCs that publish/reject a
--                                             property the caller may NOT own (fixes the silent
--                                             RLS failure: properties UPDATE is auth.uid()=user_id,
--                                             so an admin/agency could never publish a broker's property)
--  4. property-images storage policy        — any authenticated user can upload (req: "qualquer
--                                             tipo de usuário pode anunciar"; was seller/broker only)
--  5. seed super_admin                       — contato.whitestone@gmail.com + johnfnac@gmail.com
--
-- Depends on 20260602130000_add_super_admin_role.sql having committed the enum value.

-- ============================================================================
-- 1. is_super_admin(uuid)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'super_admin'
  );
$$;

-- ============================================================================
-- 2. pending_listings: routing default + cross-agency / super-admin RLS
-- ============================================================================
-- Was DEFAULT mafuz_main_agency_id() (every submission fell into one inbox).
-- Now the client sets agency_user_id explicitly: the listing broker's agency,
-- or NULL for independent broker / private owner (only super_admin sees NULL).
ALTER TABLE public.pending_listings ALTER COLUMN agency_user_id DROP DEFAULT;

-- Drop both the OLD names (first run) and the NEW names (re-run) so this is idempotent.
DROP POLICY IF EXISTS "Agency can view own pending listings" ON public.pending_listings;
DROP POLICY IF EXISTS "Agency or super admin can view pending listings" ON public.pending_listings;
CREATE POLICY "Agency or super admin can view pending listings"
  ON public.pending_listings
  FOR SELECT
  USING (auth.uid() = agency_user_id OR public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Agency can update own pending listings" ON public.pending_listings;
DROP POLICY IF EXISTS "Agency or super admin can update pending listings" ON public.pending_listings;
CREATE POLICY "Agency or super admin can update pending listings"
  ON public.pending_listings
  FOR UPDATE
  USING (auth.uid() = agency_user_id OR public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Agency can delete own pending listings" ON public.pending_listings;
DROP POLICY IF EXISTS "Agency or super admin can delete pending listings" ON public.pending_listings;
CREATE POLICY "Agency or super admin can delete pending listings"
  ON public.pending_listings
  FOR DELETE
  USING (auth.uid() = agency_user_id OR public.is_super_admin(auth.uid()));

-- ============================================================================
-- 3. approve_pending_listing / reject_pending_listing  (SECURITY DEFINER)
-- ============================================================================
-- The caller is authorized iff they are super_admin OR the agency the pending is
-- routed to. Runs with definer privilege so it can publish a property owned by a
-- different user (the broker), which plain RLS would block.

CREATE OR REPLACE FUNCTION public.approve_pending_listing(p_pending_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller   uuid := auth.uid();
  v_pending  public.pending_listings%ROWTYPE;
  v_property_id uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_pending FROM public.pending_listings WHERE id = p_pending_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pending listing % not found', p_pending_id;
  END IF;

  -- Authorization: super admin (any agency) OR the routed agency.
  IF NOT (public.is_super_admin(v_caller) OR v_caller = v_pending.agency_user_id) THEN
    RAISE EXCEPTION 'not authorized to approve this listing';
  END IF;

  -- Reuse the linked property when present (logged low-WSI case). Otherwise create
  -- one from the pending row, owned by the approver (remote/site_anuncie case).
  IF v_pending.approved_property_id IS NOT NULL THEN
    v_property_id := v_pending.approved_property_id;
  ELSE
    INSERT INTO public.properties (
      user_id, title, address, city, neighborhood, property_type,
      bedrooms, bathrooms, parking_spots, area_total, price, description, amenities, status
    ) VALUES (
      v_caller,
      COALESCE(v_pending.title, v_pending.property_type || ' em ' || COALESCE(v_pending.neighborhood, v_pending.city)),
      v_pending.address,
      COALESCE(v_pending.city, 'Belo Horizonte'),
      COALESCE(v_pending.neighborhood, ''),
      v_pending.property_type,
      COALESCE(v_pending.bedrooms, 0),
      COALESCE(v_pending.bathrooms, 0),
      COALESCE(v_pending.parking_spots, 0),
      v_pending.area_total,
      COALESCE(v_pending.price, 0),
      v_pending.description,
      COALESCE(v_pending.amenities, '{}'),
      'draft'
    )
    RETURNING id INTO v_property_id;
  END IF;

  -- Admin/agency approval = always publish (overrides the WSI gate).
  UPDATE public.properties
     SET status = 'published', published_at = now()
   WHERE id = v_property_id;

  UPDATE public.pending_listings
     SET status = 'approved',
         reviewed_by = v_caller,
         reviewed_at = now(),
         approved_property_id = v_property_id
   WHERE id = p_pending_id;

  RETURN v_property_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_pending_listing(p_pending_id uuid, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller  uuid := auth.uid();
  v_pending public.pending_listings%ROWTYPE;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_pending FROM public.pending_listings WHERE id = p_pending_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pending listing % not found', p_pending_id;
  END IF;

  IF NOT (public.is_super_admin(v_caller) OR v_caller = v_pending.agency_user_id) THEN
    RAISE EXCEPTION 'not authorized to reject this listing';
  END IF;

  UPDATE public.pending_listings
     SET status = 'rejected',
         reviewed_by = v_caller,
         reviewed_at = now(),
         rejection_reason = p_reason
   WHERE id = p_pending_id;

  -- Surface the rejection on the linked property so the broker/owner sees it.
  IF v_pending.approved_property_id IS NOT NULL THEN
    UPDATE public.properties
       SET status = 'rejected'
     WHERE id = v_pending.approved_property_id;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_pending_listing(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_pending_listing(uuid, text) TO authenticated;

-- ============================================================================
-- 4. property-images storage: allow ANY authenticated user to upload
--    (req 2: any user type can list a property; was seller_private/broker only)
-- ============================================================================
DROP POLICY IF EXISTS "Sellers and brokers can upload property images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload property images" ON storage.objects;
CREATE POLICY "Authenticated users can upload property images" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'property-images' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Sellers and brokers can update property images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update property images" ON storage.objects;
CREATE POLICY "Authenticated users can update property images" ON storage.objects
  FOR UPDATE USING (bucket_id = 'property-images' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Sellers and brokers can delete property images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete property images" ON storage.objects;
CREATE POLICY "Authenticated users can delete property images" ON storage.objects
  FOR DELETE USING (bucket_id = 'property-images' AND auth.uid() IS NOT NULL);

-- ============================================================================
-- 5. Seed the White Stone super admins (idempotent; only for users that exist)
--    contato.whitestone@gmail.com is created out-of-band by scripts/create-super-admin.mjs.
--    johnfnac@gmail.com already exists in auth.
-- ============================================================================
INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'super_admin'::public.app_role
FROM auth.users u
WHERE u.email IN ('contato.whitestone@gmail.com', 'johnfnac@gmail.com')
ON CONFLICT (user_id, role) DO NOTHING;
