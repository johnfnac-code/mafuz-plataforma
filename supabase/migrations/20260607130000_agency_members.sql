-- ============================================================================
-- Multi-admin por agência: vários usuários administram o mesmo tenant
--
-- Problema: agency_user_id acumulava DOIS papéis na mesma coluna:
--   (a) a identidade do tenant — FK em pending_listings, agency_leads,
--       agency_brokers, agency_knowledge_base, pipeline_stages, lead_audit_trail;
--   (b) a uid do ÚNICO admin — toda a RLS é `auth.uid() = agency_user_id`, e o
--       front-end usa user.id direto como id da agência.
-- Enquanto forem a mesma coluna, só pode existir um dono.
--
-- Esta migration desacopla os dois conceitos:
--   * agency_user_id CONTINUA sendo o tenant id IMUTÁVEL (nenhuma FK muda).
--   * quem pode agir por esse tenant passa a ser definido por agency_members.
--
-- Modelo (decisões de produto):
--   * FLAT — todo membro ativo tem os mesmos poderes, inclusive convidar e
--     remover outros admins. Não há tier owner/admin.
--   * Entrada por CONVITE + ACEITE: um admin convida por e-mail; o convidado
--     aceita (accept_agency_invites) e ganha a role 'agency'.
--   * Tabela SEPARADA de agency_brokers (que continua sendo a equipe operacional).
--   * Guarda anti-órfão: não se remove o último membro ativo de uma agência.
--
-- Espelha os padrões já existentes (request_agency_link / approve_agency /
-- pending_listings) em nomenclatura e uso de SECURITY DEFINER.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tabela agency_members
--    member_user_id é NULL enquanto o convite não foi aceito; invited_email
--    casa o aceite (mesmo padrão de agency_brokers.broker_email).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.agency_members (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_user_id uuid NOT NULL,
  member_user_id uuid,
  invited_email  text NOT NULL,
  status         text NOT NULL DEFAULT 'invited',  -- 'invited' | 'active' | 'removed'
  invited_by     uuid,
  invited_at     timestamptz NOT NULL DEFAULT now(),
  joined_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Um usuário aparece no máximo uma vez por agência (quando já vinculado).
CREATE UNIQUE INDEX IF NOT EXISTS uq_agency_members_member
  ON public.agency_members (agency_user_id, member_user_id)
  WHERE member_user_id IS NOT NULL;
-- Um e-mail convidado aparece no máximo uma vez por agência.
CREATE UNIQUE INDEX IF NOT EXISTS uq_agency_members_email
  ON public.agency_members (agency_user_id, lower(invited_email));
CREATE INDEX IF NOT EXISTS idx_agency_members_member ON public.agency_members (member_user_id);
CREATE INDEX IF NOT EXISTS idx_agency_members_agency ON public.agency_members (agency_user_id);

ALTER TABLE public.agency_members ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_agency_members_updated_at ON public.agency_members;
CREATE TRIGGER update_agency_members_updated_at
  BEFORE UPDATE ON public.agency_members
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ----------------------------------------------------------------------------
-- 2. Seed: cada agência existente vira sua própria 1ª admin (founder ativo).
--    Idempotente via NOT EXISTS (índices parciais não servem de arbiter p/ ON CONFLICT).
-- ----------------------------------------------------------------------------
INSERT INTO public.agency_members (agency_user_id, member_user_id, invited_email, status, joined_at)
SELECT ap.user_id,
       ap.user_id,
       COALESCE(p.email, u.email, ap.user_id::text || '@agency.local'),
       'active',
       now()
FROM public.agency_profiles ap
LEFT JOIN public.profiles p ON p.user_id = ap.user_id
LEFT JOIN auth.users   u ON u.id = ap.user_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.agency_members m
  WHERE m.agency_user_id = ap.user_id AND m.member_user_id = ap.user_id
);

-- ----------------------------------------------------------------------------
-- 3. Helpers (SECURITY DEFINER: bypassam a RLS de agency_members e não recursam)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_agency_member(_agency uuid, _user uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.agency_members
    WHERE agency_user_id = _agency
      AND member_user_id = _user
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.my_agency_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT agency_user_id FROM public.agency_members
  WHERE member_user_id = auth.uid() AND status = 'active';
$$;

REVOKE EXECUTE ON FUNCTION public.is_agency_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.my_agency_ids() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_agency_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_agency_ids() TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. RLS de agency_members: membros enxergam a própria agência; o super admin
--    vê tudo. Escrita é exclusivamente via os RPCs SECURITY DEFINER abaixo
--    (sem policies de INSERT/UPDATE/DELETE → negado por padrão).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Members view own agency members" ON public.agency_members;
CREATE POLICY "Members view own agency members"
  ON public.agency_members
  FOR SELECT
  USING (
    public.is_agency_member(agency_user_id)
    OR member_user_id = auth.uid()
    OR public.is_super_admin(auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 5. RPC: convidar admin por e-mail (status 'invited')
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invite_agency_admin(p_agency_user_id uuid, p_email text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller     uuid := auth.uid();
  v_email      text := lower(trim(p_email));
  v_existing   uuid;
  v_member_uid uuid;
  v_new        uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT public.is_agency_member(p_agency_user_id, v_caller) THEN
    RAISE EXCEPTION 'not authorized for this agency';
  END IF;
  IF v_email = '' THEN
    RAISE EXCEPTION 'email required';
  END IF;

  -- Já existe membro/convite com esse e-mail nessa agência?
  SELECT id INTO v_existing
  FROM public.agency_members
  WHERE agency_user_id = p_agency_user_id AND lower(invited_email) = v_email
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    -- Reabre convite que havia sido removido; ativo/pendente fica como está.
    UPDATE public.agency_members
       SET status = 'invited', invited_by = v_caller, invited_at = now()
     WHERE id = v_existing AND status = 'removed';
    RETURN v_existing;
  END IF;

  -- Se o e-mail já é de uma conta existente, pré-vincula a uid (facilita o aceite).
  SELECT user_id INTO v_member_uid FROM public.profiles WHERE lower(email) = v_email LIMIT 1;
  IF v_member_uid IS NULL THEN
    SELECT id INTO v_member_uid FROM auth.users WHERE lower(email) = v_email LIMIT 1;
  END IF;

  INSERT INTO public.agency_members (agency_user_id, member_user_id, invited_email, status, invited_by)
  VALUES (p_agency_user_id, v_member_uid, v_email, 'invited', v_caller)
  RETURNING id INTO v_new;

  RETURN v_new;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC: aceitar convites pendentes (chamado no pós-login). Casa por uid OU
--    e-mail, ativa o vínculo e concede a role 'agency'.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_agency_invites()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_email  text;
  v_count  integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT email INTO v_email FROM public.profiles WHERE user_id = v_caller;
  IF v_email IS NULL THEN
    SELECT email INTO v_email FROM auth.users WHERE id = v_caller;
  END IF;

  UPDATE public.agency_members
     SET member_user_id = v_caller,
         status = 'active',
         joined_at = now()
   WHERE status = 'invited'
     AND (member_user_id = v_caller OR lower(invited_email) = lower(COALESCE(v_email, '')))
     -- evita colidir com o índice único se o usuário já é membro ativo da agência
     AND agency_user_id NOT IN (
       SELECT agency_user_id FROM public.agency_members
       WHERE member_user_id = v_caller AND status = 'active'
     );
  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count > 0 THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_caller, 'agency')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN v_count;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPC: remover admin. Guarda anti-órfão e revoga a role se for o último vínculo.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.remove_agency_admin(p_member_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller       uuid := auth.uid();
  v_row          public.agency_members%ROWTYPE;
  v_active_count integer;
  v_other        integer;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_row FROM public.agency_members WHERE id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'member % not found', p_member_id;
  END IF;
  IF NOT public.is_agency_member(v_row.agency_user_id, v_caller) THEN
    RAISE EXCEPTION 'not authorized for this agency';
  END IF;

  -- Anti-órfão: nunca remover o último admin ativo.
  IF v_row.status = 'active' THEN
    SELECT count(*) INTO v_active_count
    FROM public.agency_members
    WHERE agency_user_id = v_row.agency_user_id AND status = 'active';
    IF v_active_count <= 1 THEN
      RAISE EXCEPTION 'cannot remove the last active admin of the agency';
    END IF;
  END IF;

  UPDATE public.agency_members SET status = 'removed' WHERE id = p_member_id;

  -- Revoga a role 'agency' se o removido não administra nenhuma outra agência.
  IF v_row.member_user_id IS NOT NULL THEN
    SELECT count(*) INTO v_other
    FROM public.agency_members
    WHERE member_user_id = v_row.member_user_id AND status = 'active';
    IF v_other = 0 THEN
      DELETE FROM public.user_roles WHERE user_id = v_row.member_user_id AND role = 'agency';
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invite_agency_admin(uuid, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.accept_agency_invites() FROM anon;
REVOKE EXECUTE ON FUNCTION public.remove_agency_admin(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.invite_agency_admin(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_agency_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_agency_admin(uuid) TO authenticated;

-- ============================================================================
-- 8. Reescrita das policies: `auth.uid() = agency_user_id` → is_agency_member(...)
--    Cada tenant-table ganha acesso por QUALQUER membro ativo, não só o founder.
--    As policies de broker / público / super admin permanecem inalteradas.
-- ============================================================================

-- agency_profiles (chaveada por user_id). INSERT continua sendo o founder.
DROP POLICY IF EXISTS "Users can view own agency profile" ON public.agency_profiles;
CREATE POLICY "Users can view own agency profile"
  ON public.agency_profiles FOR SELECT
  USING (public.is_agency_member(user_id));

DROP POLICY IF EXISTS "Users can update own agency profile" ON public.agency_profiles;
CREATE POLICY "Users can update own agency profile"
  ON public.agency_profiles FOR UPDATE
  USING (public.is_agency_member(user_id));

-- agency_brokers
DROP POLICY IF EXISTS "Agency can view own brokers" ON public.agency_brokers;
CREATE POLICY "Agency can view own brokers"
  ON public.agency_brokers FOR SELECT
  USING (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can insert own brokers" ON public.agency_brokers;
CREATE POLICY "Agency can insert own brokers"
  ON public.agency_brokers FOR INSERT
  WITH CHECK (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can update own brokers" ON public.agency_brokers;
CREATE POLICY "Agency can update own brokers"
  ON public.agency_brokers FOR UPDATE
  USING (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can delete own brokers" ON public.agency_brokers;
CREATE POLICY "Agency can delete own brokers"
  ON public.agency_brokers FOR DELETE
  USING (public.is_agency_member(agency_user_id));

-- agency_leads
DROP POLICY IF EXISTS "Agency can view own leads" ON public.agency_leads;
CREATE POLICY "Agency can view own leads"
  ON public.agency_leads FOR SELECT
  USING (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can insert own leads" ON public.agency_leads;
CREATE POLICY "Agency can insert own leads"
  ON public.agency_leads FOR INSERT
  WITH CHECK (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can update own leads" ON public.agency_leads;
CREATE POLICY "Agency can update own leads"
  ON public.agency_leads FOR UPDATE
  USING (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can delete own leads" ON public.agency_leads;
CREATE POLICY "Agency can delete own leads"
  ON public.agency_leads FOR DELETE
  USING (public.is_agency_member(agency_user_id));

-- lead_audit_trail
DROP POLICY IF EXISTS "Agency can view own audit" ON public.lead_audit_trail;
CREATE POLICY "Agency can view own audit"
  ON public.lead_audit_trail FOR SELECT
  USING (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can insert audit" ON public.lead_audit_trail;
CREATE POLICY "Agency can insert audit"
  ON public.lead_audit_trail FOR INSERT
  WITH CHECK (public.is_agency_member(agency_user_id));

-- agency_knowledge_base (SELECT do dono; insert/update já aceitam role 'agency')
DROP POLICY IF EXISTS "Agency can view own knowledge base" ON public.agency_knowledge_base;
CREATE POLICY "Agency can view own knowledge base"
  ON public.agency_knowledge_base FOR SELECT
  USING (active = true AND public.is_agency_member(agency_user_id));

-- pipeline_stages
DROP POLICY IF EXISTS "Agency manages own stages" ON public.pipeline_stages;
CREATE POLICY "Agency manages own stages"
  ON public.pipeline_stages FOR ALL
  USING (public.is_agency_member(agency_user_id))
  WITH CHECK (public.is_agency_member(agency_user_id));

-- broker_distribution_rules (regras de distribuição de leads por corretor)
DROP POLICY IF EXISTS "Agency can view own rules" ON public.broker_distribution_rules;
CREATE POLICY "Agency can view own rules"
  ON public.broker_distribution_rules FOR SELECT
  USING (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can insert own rules" ON public.broker_distribution_rules;
CREATE POLICY "Agency can insert own rules"
  ON public.broker_distribution_rules FOR INSERT
  WITH CHECK (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can update own rules" ON public.broker_distribution_rules;
CREATE POLICY "Agency can update own rules"
  ON public.broker_distribution_rules FOR UPDATE
  USING (public.is_agency_member(agency_user_id));

DROP POLICY IF EXISTS "Agency can delete own rules" ON public.broker_distribution_rules;
CREATE POLICY "Agency can delete own rules"
  ON public.broker_distribution_rules FOR DELETE
  USING (public.is_agency_member(agency_user_id));

-- mfz_ia_audit (admin da agência vê tudo do time; o ator vê o próprio)
DROP POLICY IF EXISTS "Agency admin views all team audit" ON public.mfz_ia_audit;
CREATE POLICY "Agency admin views all team audit"
  ON public.mfz_ia_audit FOR SELECT
  USING (public.is_agency_member(agency_user_id) OR auth.uid() = user_id);

-- pending_listings (mantém o OR super_admin)
DROP POLICY IF EXISTS "Agency or super admin can view pending listings" ON public.pending_listings;
CREATE POLICY "Agency or super admin can view pending listings"
  ON public.pending_listings FOR SELECT
  USING (public.is_agency_member(agency_user_id) OR public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Agency or super admin can update pending listings" ON public.pending_listings;
CREATE POLICY "Agency or super admin can update pending listings"
  ON public.pending_listings FOR UPDATE
  USING (public.is_agency_member(agency_user_id) OR public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Agency or super admin can delete pending listings" ON public.pending_listings;
CREATE POLICY "Agency or super admin can delete pending listings"
  ON public.pending_listings FOR DELETE
  USING (public.is_agency_member(agency_user_id) OR public.is_super_admin(auth.uid()));

-- ============================================================================
-- 9. RPCs de aprovação de anúncio: autorização passa a aceitar QUALQUER membro
--    da agência roteada (antes: somente v_caller = agency_user_id).
--    CREATE OR REPLACE re-emite as funções idênticas, mudando só a checagem.
-- ============================================================================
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

  -- Authorization: super admin (any agency) OR a member of the routed agency.
  IF NOT (public.is_super_admin(v_caller) OR public.is_agency_member(v_pending.agency_user_id, v_caller)) THEN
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

  IF NOT (public.is_super_admin(v_caller) OR public.is_agency_member(v_pending.agency_user_id, v_caller)) THEN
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
