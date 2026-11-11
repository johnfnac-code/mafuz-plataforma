-- ============================================================================
-- Verificação documental da imobiliária — CRECI-J / Cartão CNPJ (OCR)
--
-- Espelha a verificação do corretor (20260730120000), MENOS a biometria:
-- imobiliária é pessoa jurídica, não tem rosto a comparar, e quem confirma a
-- visita presencialmente é sempre o corretor — é lá que a prova de vida importa.
-- Aqui o que vale é confrontar o cartão enviado com o CNPJ / CRECI-J / razão
-- social declarados no cadastro.
--
-- A edge function verify-creci-j faz o OCR (Gemini vision), confere os campos e,
-- passando, aprova agency_profiles automaticamente. Falhando, a linha fica
-- 'pending' com o motivo legível — o super admin ainda aprova pela fila manual
-- de PendingAgenciesManager, que continua existindo como estava.
-- ============================================================================

-- 1. BUCKET PRIVADO ----------------------------------------------------------
-- Cartão CNPJ e CRECI-J são documentos da empresa; ficam fora do alcance público.
INSERT INTO storage.buckets (id, name, public)
VALUES ('agency-verification', 'agency-verification', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Agencies upload own verification files" ON storage.objects;
CREATE POLICY "Agencies upload own verification files" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'agency-verification'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Agencies read own verification files" ON storage.objects;
CREATE POLICY "Agencies read own verification files" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'agency-verification'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Reenvio depois de uma reprovação sobrescreve o arquivo anterior.
DROP POLICY IF EXISTS "Agencies update own verification files" ON storage.objects;
CREATE POLICY "Agencies update own verification files" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'agency-verification'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- 2. ESTADO DA VERIFICAÇÃO (uma linha por imobiliária) -----------------------
CREATE TABLE IF NOT EXISTS public.agency_verifications (
  user_id               uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,

  -- O que a imobiliária declarou no cadastro, para o OCR confrontar.
  declared_company_name text,
  declared_cnpj         text,           -- só dígitos
  declared_creci_j      text,
  declared_creci_uf     text,

  -- Documento enviado (caminho no bucket privado; nunca URL pública).
  doc_path              text,
  doc_type              text CHECK (doc_type IN ('creci_j_card', 'cnpj_card')),
  doc_uploaded_at       timestamptz,

  -- Resultado do OCR.
  ocr_status            text NOT NULL DEFAULT 'pending'
                          CHECK (ocr_status IN ('pending', 'passed', 'failed')),
  ocr_extracted         jsonb,
  ocr_confidence        numeric,        -- 0..1, autoavaliação do extrator
  ocr_reason            text,

  status                text NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'verified', 'rejected')),
  verified_at           timestamptz,
  rejection_reason      text,
  attempts              int NOT NULL DEFAULT 0,
  last_attempt_at       timestamptz,

  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agency_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Agencies view own verification" ON public.agency_verifications;
CREATE POLICY "Agencies view own verification" ON public.agency_verifications
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Super admin views all agency verifications" ON public.agency_verifications;
CREATE POLICY "Super admin views all agency verifications" ON public.agency_verifications
  FOR SELECT USING (public.is_super_admin(auth.uid()));

-- Escrita é exclusiva da edge function (service role): sem policy de
-- INSERT/UPDATE para authenticated, ninguém se marca como verificado.

DROP TRIGGER IF EXISTS update_agency_verifications_updated_at ON public.agency_verifications;
CREATE TRIGGER update_agency_verifications_updated_at
  BEFORE UPDATE ON public.agency_verifications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. GUARDA DE APROVAÇÃO: liberar o service role -----------------------------
-- Mesma mudança que 20260730120000 fez no guard do corretor. Sem isto a edge
-- function grava approval_status='approved' e a trigger devolve o valor antigo
-- em silêncio — a verificação passaria e a imobiliária continuaria pendente.
CREATE OR REPLACE FUNCTION public.enforce_agency_approval_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF public.is_super_admin(auth.uid()) OR public.is_service_role() THEN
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

-- 4. RPC de leitura para o painel da imobiliária -----------------------------
-- Devolve só o que a UI precisa para decidir entre "envie o documento",
-- "reenvie" e "tudo certo". Não expõe caminho de arquivo.
CREATE OR REPLACE FUNCTION public.my_agency_verification()
RETURNS TABLE (
  status           text,
  ocr_status       text,
  ocr_reason       text,
  rejection_reason text,
  attempts         int,
  verified_at      timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.status, v.ocr_status, v.ocr_reason,
         v.rejection_reason, v.attempts, v.verified_at
    FROM public.agency_verifications v
   WHERE v.user_id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION public.my_agency_verification() FROM anon;
GRANT EXECUTE ON FUNCTION public.my_agency_verification() TO authenticated;
