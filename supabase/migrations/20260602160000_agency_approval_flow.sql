-- ============================================================================
-- Criação de imobiliária passa a exigir aprovação do super admin (White Stone)
--
-- Antes: no onboarding, qualquer usuário inseria em agency_profiles e a edge
-- function assign-role atribuía a role 'agency' na hora → conta de agência ativa
-- por self-service, sem curadoria.
--
-- Agora: o onboarding cria a solicitação em agency_profiles com
-- approval_status = 'pending' e NÃO atribui role. Só o super admin aprova
-- (via approve_agency), o que atribui a role 'agency'. (A remoção de 'agency'
-- da edge function assign-role é parte complementar desta mudança.)
--
-- Espelha o padrão de pending_listings / request_agency_link já existentes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colunas de aprovação em agency_profiles
-- ----------------------------------------------------------------------------
ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS approval_status  text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_by      uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at      timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

-- Grandfathering: agências que já existiam (e já operam, com role 'agency')
-- entram como aprovadas. Roda ANTES da trigger-guarda existir.
UPDATE public.agency_profiles SET approval_status = 'approved'
 WHERE approval_status <> 'approved';

-- ----------------------------------------------------------------------------
-- 2. Trigger-guarda: usuário comum não controla os campos de aprovação
--    No INSERT força 'pending' e limpa os campos de revisão; no UPDATE congela
--    esses campos no valor antigo. O super admin (e os RPCs SECURITY DEFINER,
--    que rodam com auth.uid() do super admin) passam livres.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_agency_approval_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF public.is_super_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.approval_status  := 'pending';
    NEW.reviewed_by      := NULL;
    NEW.reviewed_at      := NULL;
    NEW.rejection_reason := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.approval_status  := OLD.approval_status;
    NEW.reviewed_by      := OLD.reviewed_by;
    NEW.reviewed_at      := OLD.reviewed_at;
    NEW.rejection_reason := OLD.rejection_reason;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_agency_approval_guard_trigger ON public.agency_profiles;
CREATE TRIGGER enforce_agency_approval_guard_trigger
  BEFORE INSERT OR UPDATE ON public.agency_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_agency_approval_guard();

-- ----------------------------------------------------------------------------
-- 3. RLS: super admin enxerga TODAS as agências (para listar pendentes)
--    As policies de dono (view/insert/update own) já existem e permanecem.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Super admin can view all agency profiles" ON public.agency_profiles;
CREATE POLICY "Super admin can view all agency profiles"
  ON public.agency_profiles
  FOR SELECT
  USING (public.is_super_admin(auth.uid()));

-- ----------------------------------------------------------------------------
-- 4. approve_agency / reject_agency — somente super admin
--    SECURITY DEFINER: passam pela RLS e pela trigger-guarda (auth.uid() = super
--    admin). approve atribui a role 'agency'; reject registra o motivo.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_agency(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF NOT public.is_super_admin(v_caller) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.agency_profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'agência % não encontrada', p_user_id;
  END IF;

  UPDATE public.agency_profiles
     SET approval_status  = 'approved',
         reviewed_by      = v_caller,
         reviewed_at      = now(),
         rejection_reason = NULL
   WHERE user_id = p_user_id;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (p_user_id, 'agency')
  ON CONFLICT (user_id, role) DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION public.reject_agency(p_user_id uuid, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF NOT public.is_super_admin(v_caller) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  UPDATE public.agency_profiles
     SET approval_status  = 'rejected',
         reviewed_by      = v_caller,
         reviewed_at      = now(),
         rejection_reason = p_reason
   WHERE user_id = p_user_id;

  -- Revoga a role caso a agência tivesse sido aprovada antes.
  DELETE FROM public.user_roles WHERE user_id = p_user_id AND role = 'agency';
END $$;

REVOKE EXECUTE ON FUNCTION public.approve_agency(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.reject_agency(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.approve_agency(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_agency(uuid, text) TO authenticated;
