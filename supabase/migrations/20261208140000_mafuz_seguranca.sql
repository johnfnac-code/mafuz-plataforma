-- ============================================================================
-- Camada de segurança trazida da Windoor, adaptada à MAFUZ (08/12/2026).
--
-- 1. Limite de taxa nas funções abertas. Oito funções respondem só com a
--    chave pública (que está no código do site) e chamam APIs pagas: Gemini,
--    OpenAI, SMS, Replicate, Slack. Sem teto, um único endereço consegue gerar
--    custo e derrubar a função para todo mundo. O contador vive no Postgres
--    porque é o único estado compartilhado entre as instâncias das funções.
--    Janela fixa: admite o dobro na virada, aceito (o alvo é abuso em ordem
--    de grandeza, não precisão).
--
-- 2. audit_events deixa de aceitar INSERT direto do navegador. Antes, qualquer
--    conta gravava o evento que quisesse em nome próprio, inclusive
--    `deal_closed` ou `boost_purchased`. Agora o site registra só eventos de
--    navegação por `mafuz_registrar_evento`, que recusa os de negócio; esses
--    só o servidor grava (service_role e funções SECURITY DEFINER).
--
-- 3. Aceite versionado dos Termos de Uso e da Política de Privacidade: versão
--    e SHA-256 do texto lido, conferidos contra `termos_versoes`. Contas que
--    ainda não aceitaram a versão vigente veem o aviso ao entrar.
-- ============================================================================

-- 1. Limite de taxa ----------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.rate_limit_hits (
  bucket       text        NOT NULL,
  window_start timestamptz NOT NULL,
  hits         integer     NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_expurgo ON public.rate_limit_hits (window_start);
ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;
-- Sem policy: ninguém lê nem grava pela API. Só a função abaixo.
REVOKE ALL ON public.rate_limit_hits FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer DEFAULT 60)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_inicio timestamptz;
  v_hits   integer;
BEGIN
  IF p_bucket IS NULL OR p_bucket = '' THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'bucket_ausente');
  END IF;
  v_inicio := to_timestamp(floor(extract(epoch FROM clock_timestamp()) / p_window_seconds) * p_window_seconds);

  INSERT INTO public.rate_limit_hits (bucket, window_start, hits) VALUES (p_bucket, v_inicio, 1)
  ON CONFLICT (bucket, window_start) DO UPDATE SET hits = public.rate_limit_hits.hits + 1
  RETURNING hits INTO v_hits;

  IF random() < 0.001 THEN
    DELETE FROM public.rate_limit_hits WHERE window_start < now() - interval '1 hour';
  END IF;

  IF v_hits > p_limit THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'limite_de_taxa', 'hits', v_hits, 'limit', p_limit,
      'retry_after', GREATEST(1, CEIL(EXTRACT(epoch FROM (v_inicio + make_interval(secs => p_window_seconds)) - clock_timestamp()))::int));
  END IF;
  RETURN jsonb_build_object('allowed', true, 'hits', v_hits, 'limit', p_limit);
END;
$$;
REVOKE ALL ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO service_role;

-- 2. audit_events só do servidor ---------------------------------------------

DROP POLICY IF EXISTS "Authenticated users can insert events" ON public.audit_events;
DROP POLICY IF EXISTS "System can insert events" ON public.audit_events;
REVOKE INSERT, UPDATE, DELETE ON public.audit_events FROM authenticated, anon;

-- O que o site ainda pode registrar: navegação e marcos do próprio cadastro.
-- Fatos de negócio (lead, visita, proposta, negócio, compra) têm registro
-- próprio nas tabelas e só o servidor os grava aqui.
CREATE OR REPLACE FUNCTION public.mafuz_registrar_evento(_tipo text, _metadata jsonb DEFAULT '{}'::jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN false; END IF;
  IF _tipo NOT IN ('page_view', 'signup_completed', 'onboarding_completed', 'onboarding_broker_complete') THEN
    RAISE EXCEPTION 'evento_do_servidor' USING ERRCODE = '42501';
  END IF;
  -- Teto simples por conta: 120 eventos por minuto.
  IF (SELECT count(*) FROM public.audit_events WHERE user_id = v_uid AND created_at > now() - interval '1 minute') >= 120 THEN
    RETURN false;
  END IF;
  INSERT INTO public.audit_events (user_id, event_type, metadata)
  VALUES (v_uid, _tipo, CASE WHEN octet_length(coalesce(_metadata, '{}'::jsonb)::text) > 4000 THEN '{}'::jsonb ELSE coalesce(_metadata, '{}'::jsonb) END);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_registrar_evento(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_registrar_evento(text, jsonb) TO authenticated;

-- 3. Aceite versionado -------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.termos_versoes (
  documento    text        NOT NULL CHECK (documento IN ('termos', 'privacidade')),
  versao       text        NOT NULL,
  sha256       text        NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  publicado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (documento, versao)
);
COMMENT ON TABLE public.termos_versoes IS
  'Versões publicadas dos Termos de Uso e da Política de Privacidade, com SHA-256 do texto (src/data/institutional.versoes.ts).';
ALTER TABLE public.termos_versoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Versões são públicas" ON public.termos_versoes;
CREATE POLICY "Versões são públicas" ON public.termos_versoes FOR SELECT USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.termos_versoes FROM anon, authenticated;

INSERT INTO public.termos_versoes (documento, versao, sha256) VALUES
  ('termos',      '2026-12-08', 'c6cb541efc94407daae20ec3600b44e8771157d96e7821bad8bab131125c9d87'),
  ('privacidade', '2026-12-08', 'ed37a5e51cd26800cd1f52fe974b360f7ced0c9474ace5f96549de94c6c32853')
ON CONFLICT (documento, versao) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.consentimentos (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  documento text        NOT NULL,
  versao    text        NOT NULL,
  sha256    text        NOT NULL,
  tela      text,
  aceito_em timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (documento, versao) REFERENCES public.termos_versoes (documento, versao),
  UNIQUE (user_id, documento, versao)
);
COMMENT ON TABLE public.consentimentos IS 'Aceite por conta, documento e versão. Somente inclusão, pela função registrar_consentimento.';
ALTER TABLE public.consentimentos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Titular lê os próprios aceites" ON public.consentimentos;
CREATE POLICY "Titular lê os próprios aceites" ON public.consentimentos FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Administração lê os aceites" ON public.consentimentos;
CREATE POLICY "Administração lê os aceites" ON public.consentimentos FOR SELECT USING (public.mafuz_pode_administrar());
REVOKE INSERT, UPDATE, DELETE ON public.consentimentos FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_consentimento(p_documento text, p_versao text, p_sha256 text, p_tela text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_oficial text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'consentimento exige conta autenticada' USING ERRCODE = '42501';
  END IF;
  SELECT sha256 INTO v_oficial FROM public.termos_versoes WHERE documento = p_documento AND versao = p_versao;
  -- Versão desconhecida ou hash diferente: o que a pessoa leu não é o que
  -- está publicado. Gravar isso seria prova falsa.
  IF v_oficial IS NULL THEN
    RAISE EXCEPTION 'versao de % desconhecida: %', p_documento, p_versao USING ERRCODE = '22023';
  END IF;
  IF v_oficial <> lower(p_sha256) THEN
    RAISE EXCEPTION 'hash de % % nao confere com o publicado', p_documento, p_versao USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.consentimentos (user_id, documento, versao, sha256, tela)
  VALUES (v_uid, p_documento, p_versao, v_oficial, left(p_tela, 60))
  ON CONFLICT (user_id, documento, versao) DO NOTHING;
  -- Mantém o campo antigo do perfil coerente com a prova nova.
  IF p_documento = 'privacidade' THEN
    UPDATE public.profiles SET lgpd_consent = true, lgpd_consent_at = coalesce(lgpd_consent_at, now()) WHERE user_id = v_uid;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_consentimento(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_consentimento(text, text, text, text) TO authenticated;

-- O que falta esta conta aceitar: a versão vigente de cada documento.
CREATE OR REPLACE FUNCTION public.mafuz_aceites_pendentes()
RETURNS TABLE (documento text, versao text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH vigente AS (
    SELECT DISTINCT ON (t.documento) t.documento, t.versao FROM public.termos_versoes t ORDER BY t.documento, t.publicado_em DESC
  )
  SELECT v.documento, v.versao
    FROM vigente v
   WHERE auth.uid() IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.consentimentos c WHERE c.user_id = auth.uid() AND c.documento = v.documento AND c.versao = v.versao);
$$;
REVOKE ALL ON FUNCTION public.mafuz_aceites_pendentes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_aceites_pendentes() TO authenticated;

-- Painel: quantas contas ainda não aceitaram a versão vigente da privacidade.
CREATE OR REPLACE FUNCTION public.mafuz_contas_sem_aceite()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_versao text;
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN
    RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
  END IF;
  SELECT t.versao INTO v_versao FROM public.termos_versoes t WHERE t.documento = 'privacidade' ORDER BY t.publicado_em DESC LIMIT 1;
  RETURN jsonb_build_object(
    'versao_vigente', v_versao,
    'contas', (SELECT count(*) FROM auth.users),
    'sem_aceite', (SELECT count(*) FROM auth.users u
                    WHERE NOT EXISTS (SELECT 1 FROM public.consentimentos c
                                       WHERE c.user_id = u.id AND c.documento = 'privacidade' AND c.versao = v_versao))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_contas_sem_aceite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_contas_sem_aceite() TO authenticated;
