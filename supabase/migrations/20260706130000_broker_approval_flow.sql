-- ============================================================================
-- Aprovação de CORRETOR pelo super admin (White Stone)
--
-- Espelha o fluxo de agências (20260602160000_agency_approval_flow):
-- broker_profiles.approval_status já existe (default 'pending'). Aqui
-- adicionamos os campos de revisão, a trigger-guarda, a leitura de super admin
-- e os RPCs approve_broker / reject_broker.
--
-- Contexto da vitrine (docs/vitrine-corretores-spec.md): a view
-- broker_vitrine_cards e a leitura pública de broker_profiles só expõem
-- corretores APROVADOS. Sem este fluxo não havia como o super admin aprovar —
-- corretores ficavam presos em 'pending' e nunca apareciam na vitrine.
-- ============================================================================

-- 1. Campos de revisão ---------------------------------------------------------
ALTER TABLE public.broker_profiles
  ADD COLUMN IF NOT EXISTS reviewed_by      uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at      timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

-- 2. Trigger-guarda: usuário comum não controla os campos de aprovação ---------
--    (super admin e RPCs SECURITY DEFINER passam livres). Idêntico ao de agência.
CREATE OR REPLACE FUNCTION public.enforce_broker_approval_guard()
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

DROP TRIGGER IF EXISTS enforce_broker_approval_guard_trigger ON public.broker_profiles;
CREATE TRIGGER enforce_broker_approval_guard_trigger
  BEFORE INSERT OR UPDATE ON public.broker_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_broker_approval_guard();

-- 3. RLS: super admin enxerga TODOS os corretores e perfis (p/ listar pendentes)
--    O nome do corretor mora em profiles; o painel de pendentes precisa lê-lo.
DROP POLICY IF EXISTS "Super admin can view all broker profiles" ON public.broker_profiles;
CREATE POLICY "Super admin can view all broker profiles"
  ON public.broker_profiles
  FOR SELECT
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can view all profiles" ON public.profiles;
CREATE POLICY "Super admin can view all profiles"
  ON public.profiles
  FOR SELECT
  USING (public.is_super_admin(auth.uid()));

-- 4. approve_broker / reject_broker — somente super admin -----------------------
--    Aprovar só muda a visibilidade/elegibilidade (a role 'broker' já é atribuída
--    no onboarding). Rejeitar registra o motivo. Não mexemos em user_roles para
--    não trancar o corretor fora do próprio painel.
CREATE OR REPLACE FUNCTION public.approve_broker(p_user_id uuid)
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

  IF NOT EXISTS (SELECT 1 FROM public.broker_profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'corretor % não encontrado', p_user_id;
  END IF;

  UPDATE public.broker_profiles
     SET approval_status  = 'approved',
         reviewed_by      = v_caller,
         reviewed_at      = now(),
         rejection_reason = NULL
   WHERE user_id = p_user_id;
END $$;

CREATE OR REPLACE FUNCTION public.reject_broker(p_user_id uuid, p_reason text DEFAULT NULL)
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

  UPDATE public.broker_profiles
     SET approval_status  = 'rejected',
         reviewed_by      = v_caller,
         reviewed_at      = now(),
         rejection_reason = p_reason
   WHERE user_id = p_user_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.approve_broker(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.reject_broker(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.approve_broker(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_broker(uuid, text) TO authenticated;
