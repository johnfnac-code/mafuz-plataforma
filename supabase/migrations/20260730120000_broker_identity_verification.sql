-- ============================================================================
-- Verificação de identidade do corretor — CRECI (OCR) + biometria facial
--
-- Duas etapas, uma no cadastro e outra na operação:
--
--   1. ONBOARDING — o corretor envia o cartão CRECI e tira uma selfie.
--      A edge function verify-creci faz OCR do cartão (Gemini vision), confere
--      número/UF/nome/CPF contra o que ele digitou e compara a foto do cartão
--      com a selfie (AWS Rekognition CompareFaces). Passando nos dois, a selfie
--      vira o TEMPLATE biométrico de referência e o corretor é aprovado.
--
--   2. CONFIRMAÇÃO DE VISITA — a visita passa a nascer 'pending'. Para confirmar,
--      o corretor faz um desafio de vivacidade na câmera e a selfie do momento é
--      comparada com o template. Só a edge function verify-broker-face (service
--      role, depois do match) consegue mover 'pending' → 'confirmed'.
--
-- Por que o template é a selfie do cadastro e não a foto do cartão: a foto do
-- CRECI é pequena, plastificada e com reflexo — serve para o match único de
-- enrollment, mas derruba a taxa de acerto se usada em toda confirmação.
-- ============================================================================

-- 1. BUCKET PRIVADO ----------------------------------------------------------
-- Documento do CRECI e selfies de referência. Nunca público: são dados pessoais
-- e a selfie é dado biométrico (LGPD art. 5º, II — dado pessoal sensível).
INSERT INTO storage.buckets (id, name, public)
VALUES ('broker-verification', 'broker-verification', false)
ON CONFLICT (id) DO NOTHING;

-- Cada corretor escreve e lê SOMENTE na própria pasta ({user_id}/...).
-- O service role (edge functions) ignora RLS e lê tudo para rodar OCR/match.
DROP POLICY IF EXISTS "Brokers upload own verification files" ON storage.objects;
CREATE POLICY "Brokers upload own verification files" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'broker-verification'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Brokers read own verification files" ON storage.objects;
CREATE POLICY "Brokers read own verification files" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'broker-verification'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Reenvio depois de uma reprovação sobrescreve o arquivo anterior.
DROP POLICY IF EXISTS "Brokers update own verification files" ON storage.objects;
CREATE POLICY "Brokers update own verification files" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'broker-verification'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- 2. HELPER: a chamada veio do service role? ---------------------------------
-- Usado pelas triggers-guarda para liberar SOMENTE as edge functions que já
-- rodaram a verificação. current_user não serve: dentro de uma função SECURITY
-- DEFINER ele vira o dono da função. As claims do JWT que o PostgREST publica
-- em request.jwt.claims não sofrem esse efeito.
CREATE OR REPLACE FUNCTION public.is_service_role()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  ) = 'service_role';
$$;

GRANT EXECUTE ON FUNCTION public.is_service_role() TO anon, authenticated;

-- 3. ESTADO DA VERIFICAÇÃO (uma linha por corretor) --------------------------
CREATE TABLE IF NOT EXISTS public.broker_verifications (
  user_id            uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Dados declarados no cadastro, normalizados para o match do OCR.
  declared_name      text,
  declared_cpf       text,            -- só dígitos
  declared_creci     text,
  declared_creci_uf  text,

  -- Documento enviado (caminho no bucket privado; nunca URL pública).
  doc_path           text,
  doc_uploaded_at    timestamptz,

  -- Resultado do OCR do cartão CRECI.
  ocr_status         text NOT NULL DEFAULT 'pending'
                       CHECK (ocr_status IN ('pending', 'passed', 'failed')),
  ocr_extracted      jsonb,           -- o que o OCR leu do cartão
  ocr_confidence     numeric,         -- 0..1, autoavaliação do extrator
  ocr_reason         text,            -- motivo legível quando falha

  -- Template biométrico de referência (selfie aprovada no enrollment).
  selfie_path        text,
  face_enrolled_at   timestamptz,
  enrollment_similarity numeric,      -- 0..100, selfie x foto do cartão

  -- Consolidado das duas etapas.
  status             text NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'verified', 'rejected')),
  verified_at        timestamptz,
  rejection_reason   text,
  attempts           int NOT NULL DEFAULT 0,
  last_attempt_at    timestamptz,

  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.broker_verifications ENABLE ROW LEVEL SECURITY;

-- O corretor lê o próprio status (o painel mostra pendências e motivo da recusa).
DROP POLICY IF EXISTS "Brokers view own verification" ON public.broker_verifications;
CREATE POLICY "Brokers view own verification" ON public.broker_verifications
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Super admin views all verifications" ON public.broker_verifications;
CREATE POLICY "Super admin views all verifications" ON public.broker_verifications
  FOR SELECT USING (public.is_super_admin(auth.uid()));

-- Escrita é exclusiva das edge functions (service role). Sem policy de
-- INSERT/UPDATE para authenticated, ninguém marca a si mesmo como verificado.

DROP TRIGGER IF EXISTS update_broker_verifications_updated_at ON public.broker_verifications;
CREATE TRIGGER update_broker_verifications_updated_at
  BEFORE UPDATE ON public.broker_verifications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. TRILHA DE AUDITORIA DAS CHECAGENS FACIAIS -------------------------------
-- Toda tentativa entra aqui — aprovada ou não. É a prova de quem confirmou cada
-- visita, e a base para detectar tentativa repetida de burlar o match.
CREATE TABLE IF NOT EXISTS public.broker_face_checks (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  purpose        text NOT NULL CHECK (purpose IN ('enrollment', 'appointment_confirm')),
  passed         boolean NOT NULL,
  similarity     numeric,          -- 0..100 devolvido pelo CompareFaces
  liveness_ok    boolean,
  failure_reason text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_face_checks_user       ON public.broker_face_checks (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_face_checks_appointment ON public.broker_face_checks (appointment_id);

ALTER TABLE public.broker_face_checks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Brokers view own face checks" ON public.broker_face_checks;
CREATE POLICY "Brokers view own face checks" ON public.broker_face_checks
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Super admin views all face checks" ON public.broker_face_checks;
CREATE POLICY "Super admin views all face checks" ON public.broker_face_checks
  FOR SELECT USING (public.is_super_admin(auth.uid()));

-- 5. DESAFIOS DE VIVACIDADE ---------------------------------------------------
-- O desafio ("olhe para a câmera", "vire o rosto", "feche os olhos") é sorteado
-- NO SERVIDOR e gravado aqui antes de chegar ao cliente. Na hora de validar, a
-- linha é consumida (consumed_at) — o mesmo desafio não vale duas vezes, o que
-- impede reenviar um conjunto de fotos que já passou uma vez.
--
-- Limite honesto do que isto entrega: derruba foto estática, print e captura de
-- tela. NÃO é vivacidade certificada — um vídeo gravado sob medida ainda pode
-- passar. O caminho de reforço é o AWS Face Liveness (sessão + FaceLivenessDetector),
-- que exige o SDK do Amplify no front e sessão dedicada por verificação.
CREATE TABLE IF NOT EXISTS public.broker_liveness_challenges (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose        text NOT NULL CHECK (purpose IN ('enrollment', 'appointment_confirm')),
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE CASCADE,
  steps          text[] NOT NULL,
  expires_at     timestamptz NOT NULL,
  consumed_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_liveness_challenges_user
  ON public.broker_liveness_challenges (user_id, created_at DESC);

ALTER TABLE public.broker_liveness_challenges ENABLE ROW LEVEL SECURITY;
-- Sem policies: a tabela é manipulada exclusivamente pelas edge functions
-- (service role). O cliente recebe id + passos pela resposta da função.

-- 6. GUARDA DE APROVAÇÃO: liberar o service role -----------------------------
-- enforce_broker_approval_guard (20260706130000) zera approval_status para todo
-- mundo que não seja super admin. Com a aprovação automática pós-OCR, a edge
-- function precisa passar — ela roda como service role, com auth.uid() nulo.
CREATE OR REPLACE FUNCTION public.enforce_broker_approval_guard()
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

-- 7. STATE MACHINE DE appointments.status ------------------------------------
-- Sem isto a biometria seria decorativa: a policy "Brokers can update assigned
-- appointments" deixa o corretor gravar status='confirmed' direto pelo client,
-- pulando a checagem facial. A trigger fecha essa porta — 'pending' → 'confirmed'
-- só passa vindo do service role, isto é, da edge function que já rodou o match.
--
-- Transições permitidas ao corretor:
--   pending   → cancelled
--   confirmed → completed | cancelled
-- Bloqueadas: qualquer coisa → pending, pending → confirmed/completed,
--             e sair de um estado terminal (cancelled/completed).
CREATE OR REPLACE FUNCTION public.enforce_appointment_status_flow()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Visita sem corretor é o fluxo antigo do AppointmentBooking, em que o próprio
  -- vendedor confirma a visita no seu imóvel. Não há biometria a cobrar de
  -- ninguém ali — a regra vale só para visita atribuída a um corretor.
  IF OLD.broker_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Edge function pós-biometria e super admin (suporte) passam livres.
  IF public.is_service_role() OR public.is_super_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'pending' THEN
    RAISE EXCEPTION 'transicao_invalida';
  END IF;

  IF OLD.status IN ('cancelled', 'completed') THEN
    RAISE EXCEPTION 'transicao_invalida';
  END IF;

  IF OLD.status = 'pending' AND NEW.status IN ('confirmed', 'completed') THEN
    RAISE EXCEPTION 'confirmacao_exige_biometria';
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_appointment_status_flow_trigger ON public.appointments;
CREATE TRIGGER enforce_appointment_status_flow_trigger
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_appointment_status_flow();

-- 8. create_appointment: a visita passa a NASCER pendente ---------------------
-- Mesma assinatura e mesmas validações de 20260718120000; muda o status inicial
-- ('pending' em vez de 'confirmed') e o texto da notificação, que agora avisa o
-- corretor de que falta confirmar com verificação facial.
-- broker_booked_slots e o índice único já contam 'pending', então o slot segue
-- bloqueado para outros compradores enquanto a confirmação não sai.
CREATE OR REPLACE FUNCTION public.create_appointment(
  p_broker_user_id uuid DEFAULT NULL,
  p_referral_token text DEFAULT NULL,
  p_property_id    uuid DEFAULT NULL,
  p_date           date DEFAULT NULL,
  p_time           text DEFAULT NULL,
  p_name           text DEFAULT NULL,
  p_phone          text DEFAULT NULL,
  p_email          text DEFAULT NULL,
  p_notes          text DEFAULT NULL
)
RETURNS TABLE (appointment_id uuid, broker_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_broker  uuid;
  v_seller  uuid;
  v_buyer   uuid := coalesce(auth.uid(), gen_random_uuid());
  v_ptitle  text;
  v_bname   text;
  v_appt_id uuid;
  v_dow     int;
  -- grade fixa — espelha SLOT_TIMES em src/lib/agenda.ts. Manter em sync.
  v_slots   text[] := ARRAY['09:00','10:30','12:00','13:30','15:00','16:30'];
BEGIN
  IF coalesce(btrim(p_name), '') = '' OR coalesce(btrim(p_phone), '') = '' THEN
    RAISE EXCEPTION 'dados_incompletos';
  END IF;
  IF p_date IS NULL OR p_time IS NULL THEN
    RAISE EXCEPTION 'slot_invalido';
  END IF;

  -- Corretor: o TOKEN do link vence; na ausência dele, o escolhido pelo comprador.
  IF p_referral_token IS NOT NULL THEN
    SELECT l.broker_user_id INTO v_broker
      FROM public.broker_referral_links l
     WHERE l.token = p_referral_token
       AND l.revoked_at IS NULL
       AND l.expires_at > now()
     LIMIT 1;
  END IF;
  IF v_broker IS NULL THEN
    v_broker := p_broker_user_id;
  END IF;
  IF v_broker IS NULL THEN
    RAISE EXCEPTION 'corretor_obrigatorio';
  END IF;

  -- O corretor precisa estar aprovado (mesmo gate da vitrine e dos links).
  SELECT pr.full_name INTO v_bname
    FROM public.broker_profiles bp
    JOIN public.profiles pr ON pr.user_id = bp.user_id
   WHERE bp.user_id = v_broker AND bp.approval_status = 'approved';
  IF v_bname IS NULL THEN
    RAISE EXCEPTION 'corretor_invalido';
  END IF;

  -- Slot precisa estar na grade, em dia útil (Seg–Sex) e no futuro.
  IF NOT (p_time = ANY(v_slots)) THEN
    RAISE EXCEPTION 'slot_invalido';
  END IF;
  v_dow := extract(dow FROM p_date);   -- 0=Dom .. 6=Sáb
  IF v_dow = 0 OR v_dow = 6 THEN
    RAISE EXCEPTION 'slot_invalido';
  END IF;
  IF p_date < current_date
     OR (p_date = current_date AND p_time::time <= current_time) THEN
    RAISE EXCEPTION 'slot_passado';
  END IF;

  -- Vendedor / título derivados do imóvel, quando houver.
  IF p_property_id IS NOT NULL THEN
    SELECT user_id, title INTO v_seller, v_ptitle
      FROM public.properties WHERE id = p_property_id;
  END IF;

  -- Grava a visita. O índice único parcial barra a corrida por um mesmo slot.
  BEGIN
    INSERT INTO public.appointments (
      property_id, buyer_id, seller_id, broker_id,
      scheduled_date, scheduled_time, duration_minutes, status,
      buyer_name, buyer_email, buyer_phone, notes
    ) VALUES (
      p_property_id, v_buyer, v_seller, v_broker,
      p_date, p_time::time, 90, 'pending',
      btrim(p_name), NULLIF(btrim(p_email), ''), btrim(p_phone), NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_appt_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'slot_ocupado';
  END;

  -- Notifica o corretor (sino do dashboard).
  INSERT INTO public.notifications (user_id, title, message, type, related_entity_type, related_entity_id)
  VALUES (
    v_broker,
    'Nova visita para confirmar',
    btrim(p_name) || ' agendou uma visita para ' || to_char(p_date, 'DD/MM') || ' às ' || p_time
      || coalesce(' — ' || v_ptitle, '')
      || '. Confirme na sua agenda com a verificação facial.',
    'appointment', 'appointment', v_appt_id
  );

  RETURN QUERY SELECT v_appt_id, v_bname;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_appointment(uuid, text, uuid, date, text, text, text, text, text)
  TO anon, authenticated;

-- 9. RPC de leitura para o painel do corretor --------------------------------
-- Devolve só o que a UI precisa para decidir entre "faça a verificação",
-- "reenvie o documento" e "tudo certo". Não expõe caminhos de arquivo.
CREATE OR REPLACE FUNCTION public.my_broker_verification()
RETURNS TABLE (
  status            text,
  ocr_status        text,
  ocr_reason        text,
  face_enrolled     boolean,
  rejection_reason  text,
  attempts          int,
  verified_at       timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.status, v.ocr_status, v.ocr_reason,
         v.selfie_path IS NOT NULL AND v.face_enrolled_at IS NOT NULL,
         v.rejection_reason, v.attempts, v.verified_at
    FROM public.broker_verifications v
   WHERE v.user_id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION public.my_broker_verification() FROM anon;
GRANT EXECUTE ON FUNCTION public.my_broker_verification() TO authenticated;
