-- MAFUZ 2.11 · Corretor do Imoview no lead e aviso para a administração
--
-- 1. Todo lead do Imoview entra no painel já com o corretor certo:
--      e-mail do corretor no Imoview → nome cadastrado no painel → apelido que a
--      administração vinculou (aba Integrações › Corretores do Imoview) → nome
--      e sobrenome parecidos (só quando não há dúvida).
--    Sem corretor no Imoview, um lead aberto e recente entra no rodízio da equipe
--    (quem tem menos leads abertos nas últimas 24 h recebe primeiro), por unidade.
--    Leads nunca ficam sem dono.
-- 2. Troca de corretor no Imoview reatribui no painel, a não ser que a
--    administração tenha atribuído à mão (assignment_origin = 'manual').
-- 3. Lead novo (de qualquer origem) avisa a administração no sino do painel, e o
--    corretor responsável recebe o aviso dele. A varredura do histórico não gera
--    aviso (só leads com entrada nos últimos 2 dias).
--
-- Funciona com qualquer sincronizador: função imoview-leads-sync, Gabi na Railway
-- ou webhook do Imoview. Idempotente.

-- ------------------------------------------------------------------ colunas --
ALTER TABLE public.agency_leads
  ADD COLUMN IF NOT EXISTS external_broker_name  text,
  ADD COLUMN IF NOT EXISTS external_broker_email text,
  ADD COLUMN IF NOT EXISTS external_unit         text,
  ADD COLUMN IF NOT EXISTS assignment_origin     text,
  ADD COLUMN IF NOT EXISTS assigned_at           timestamptz,
  ADD COLUMN IF NOT EXISTS interest              text;

COMMENT ON COLUMN public.agency_leads.external_broker_name IS 'Corretor responsável como aparece no Imoview';
COMMENT ON COLUMN public.agency_leads.assignment_origin IS 'imoview | rodizio | gabi | manual | vitrine | direto';

CREATE INDEX IF NOT EXISTS idx_agency_leads_ext_broker
  ON public.agency_leads (agency_user_id, external_broker_name)
  WHERE external_broker_name IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_agency_leads_assigned_at
  ON public.agency_leads (assigned_broker_id, assigned_at);

-- ------------------------------------------------------------- utilitários --
-- "Thaís  Freire" → "thais freire"
CREATE OR REPLACE FUNCTION public.mafuz_norm_nome(_t text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT nullif(btrim(regexp_replace(lower(translate(coalesce(_t, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '[^a-z0-9]+', ' ', 'g')), '');
$$;

-- Administração da MAFUZ: a conta dona da carteira e os membros ativos com papel
-- de administração. Nunca inclui administradores de outras imobiliárias.
CREATE OR REPLACE FUNCTION public.mafuz_admins()
RETURNS TABLE (uid uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.mafuz_main_agency_id() WHERE public.mafuz_main_agency_id() IS NOT NULL
  UNION
  SELECT m.member_user_id
    FROM public.agency_members m
   WHERE m.agency_user_id = public.mafuz_main_agency_id()
     AND m.status = 'active'
     AND m.member_user_id IS NOT NULL
     AND public.mafuz_eh_admin(m.member_user_id);
$$;
REVOKE ALL ON FUNCTION public.mafuz_admins() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mafuz_pode_administrar()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  -- session_user (e não current_user): dentro de SECURITY DEFINER o current_user é
  -- o dono da função. Pelo site o session_user é "authenticator"; no SQL Editor e
  -- nos scripts de publicação, "postgres".
  SELECT coalesce(auth.role(), '') = 'service_role'
      OR session_user IN ('postgres', 'supabase_admin')
      OR (auth.uid() IS NOT NULL AND auth.uid() IN (SELECT uid FROM public.mafuz_admins()));
$$;
REVOKE ALL ON FUNCTION public.mafuz_pode_administrar() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_pode_administrar() TO authenticated;

-- ------------------------------------------- apelidos do Imoview (vínculos) --
CREATE TABLE IF NOT EXISTS public.mafuz_corretor_imoview (
  nome_norm     text PRIMARY KEY,
  nome_imoview  text NOT NULL,
  broker_id     uuid REFERENCES public.agency_brokers(id) ON DELETE CASCADE,
  -- "ignorar": nome genérico no Imoview (ex.: "Recepção"): o lead vai para o rodízio.
  ignorar       boolean NOT NULL DEFAULT false,
  criado_por    uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (ignorar OR broker_id IS NOT NULL)
);
ALTER TABLE public.mafuz_corretor_imoview ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Administração lê os vínculos do Imoview" ON public.mafuz_corretor_imoview;
CREATE POLICY "Administração lê os vínculos do Imoview" ON public.mafuz_corretor_imoview
  FOR SELECT TO authenticated USING (public.mafuz_pode_administrar());
-- Escrita só pela função mafuz_vincular_corretor_imoview.

-- ------------------------------------------------------- quem é o corretor --
CREATE OR REPLACE FUNCTION public.mafuz_resolver_corretor(_nome text, _email text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag    uuid := public.mafuz_main_agency_id();
  v_n     text := public.mafuz_norm_nome(_nome);
  v_e     text := lower(btrim(coalesce(_email, '')));
  v_id    uuid;
  v_ign   boolean;
  v_tok   text[];
  v_qtd   int;
BEGIN
  IF v_ag IS NULL THEN RETURN NULL; END IF;

  -- 1. e-mail
  IF v_e <> '' THEN
    SELECT b.id INTO v_id FROM public.agency_brokers b
     WHERE b.agency_user_id = v_ag AND b.status = 'active' AND lower(b.broker_email) = v_e
     ORDER BY (b.broker_user_id IS NOT NULL) DESC LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END IF;
  IF v_n IS NULL THEN RETURN NULL; END IF;

  -- 2. vínculo feito pela administração
  SELECT c.broker_id, c.ignorar INTO v_id, v_ign FROM public.mafuz_corretor_imoview c WHERE c.nome_norm = v_n;
  IF FOUND THEN
    IF v_ign THEN RETURN NULL; END IF;
    IF EXISTS (SELECT 1 FROM public.agency_brokers b WHERE b.id = v_id AND b.status = 'active') THEN RETURN v_id; END IF;
  END IF;

  -- 3. nome igual
  SELECT b.id INTO v_id FROM public.agency_brokers b
   WHERE b.agency_user_id = v_ag AND b.status = 'active' AND public.mafuz_norm_nome(b.broker_name) = v_n
   ORDER BY (b.broker_user_id IS NOT NULL) DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  -- 4. primeiro nome igual e (se houver) último sobrenome presente, com um único candidato
  v_tok := string_to_array(v_n, ' ');
  SELECT count(*), min(b.id::text)::uuid INTO v_qtd, v_id FROM public.agency_brokers b
   WHERE b.agency_user_id = v_ag AND b.status = 'active'
     AND split_part(public.mafuz_norm_nome(b.broker_name), ' ', 1) = v_tok[1]
     AND (array_length(v_tok, 1) = 1
          OR (' ' || public.mafuz_norm_nome(b.broker_name) || ' ') LIKE ('% ' || v_tok[array_length(v_tok, 1)] || ' %'));
  IF v_qtd = 1 THEN RETURN v_id; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_resolver_corretor(text, text) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------ rodízio --
-- Equipe do rodízio em app_settings.mafuz_rodizio_leads (JSON). Cada entrada é
-- nome ou e-mail. Chaves além de "padrao" valem para a unidade cujo nome contém
-- a chave (ex.: "alphaville", "lagoa santa").
INSERT INTO public.app_settings (key, value)
VALUES ('mafuz_rodizio_leads', '{"padrao":["Marcella","Raina","Thais","Ana Flávia"]}')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.mafuz_proximo_do_rodizio(_unidade text)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag    uuid := public.mafuz_main_agency_id();
  v_cfg   jsonb;
  v_lista jsonb;
  v_un    text := public.mafuz_norm_nome(_unidade);
  v_chave text;
  v_itens text[];
  v_id    uuid;
BEGIN
  IF v_ag IS NULL THEN RETURN NULL; END IF;
  BEGIN
    SELECT value::jsonb INTO v_cfg FROM public.app_settings WHERE key = 'mafuz_rodizio_leads';
  EXCEPTION WHEN others THEN v_cfg := NULL;
  END;
  IF v_cfg IS NULL OR jsonb_typeof(v_cfg) <> 'object' THEN RETURN NULL; END IF;

  IF v_un IS NOT NULL THEN
    FOR v_chave IN SELECT k FROM jsonb_object_keys(v_cfg) AS k WHERE k <> 'padrao' LOOP
      IF position(public.mafuz_norm_nome(v_chave) IN v_un) > 0 THEN v_lista := v_cfg -> v_chave; EXIT; END IF;
    END LOOP;
  END IF;
  v_lista := coalesce(v_lista, v_cfg -> 'padrao');
  IF v_lista IS NULL OR jsonb_typeof(v_lista) <> 'array' THEN RETURN NULL; END IF;
  -- e-mail como está (só minúsculo); nome normalizado
  SELECT array_agg(CASE WHEN position('@' IN x) > 0 THEN lower(btrim(x)) ELSE public.mafuz_norm_nome(x) END)
    INTO v_itens FROM jsonb_array_elements_text(v_lista) AS x;

  -- Evita que duas gravações simultâneas escolham a mesma pessoa.
  PERFORM pg_advisory_xact_lock(hashtext('mafuz_rodizio_leads'));

  SELECT b.id INTO v_id
    FROM public.agency_brokers b
   WHERE b.agency_user_id = v_ag AND b.status = 'active'
     AND EXISTS (
       SELECT 1 FROM unnest(v_itens) AS i
        WHERE i = lower(b.broker_email)
           OR i = public.mafuz_norm_nome(b.broker_name)
           OR (position(' ' IN i) = 0 AND split_part(public.mafuz_norm_nome(b.broker_name), ' ', 1) = i)
           OR (position(' ' IN i) > 0 AND public.mafuz_norm_nome(b.broker_name) LIKE i || '%'))
   ORDER BY
     (SELECT count(*) FROM public.agency_leads l
       WHERE l.assigned_broker_id = b.id AND l.assigned_at > now() - interval '24 hours'
         AND l.stage NOT IN ('won', 'lost')) ASC,
     (SELECT max(l.assigned_at) FROM public.agency_leads l WHERE l.assigned_broker_id = b.id) ASC NULLS FIRST,
     b.broker_name
   LIMIT 1;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_proximo_do_rodizio(text) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------ atribuição (BEFORE) --
CREATE OR REPLACE FUNCTION public.mafuz_lead_atribuir()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag uuid := public.mafuz_main_agency_id();
  v_id uuid;
BEGIN
  IF v_ag IS NULL OR NEW.agency_user_id IS DISTINCT FROM v_ag THEN RETURN NEW; END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.assigned_broker_id IS DISTINCT FROM OLD.assigned_broker_id THEN
      NEW.assigned_at := now();
      -- Mudou o corretor sem dizer por quê: foi alguém no painel.
      IF NEW.assignment_origin IS NOT DISTINCT FROM OLD.assignment_origin THEN
        NEW.assignment_origin := CASE WHEN NEW.assigned_broker_id IS NULL THEN NULL ELSE 'manual' END;
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.external_broker_name IS NOT DISTINCT FROM OLD.external_broker_name
       AND NEW.external_broker_email IS NOT DISTINCT FROM OLD.external_broker_email THEN
      RETURN NEW;
    END IF;
    IF coalesce(NEW.assignment_origin, '') IN ('manual', 'gabi', 'vitrine', 'direto') AND NEW.assigned_broker_id IS NOT NULL THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.assigned_broker_id IS NOT NULL THEN
    NEW.assignment_origin := coalesce(NEW.assignment_origin, CASE WHEN NEW.source = 'vitrine' THEN 'vitrine' ELSE 'direto' END);
    NEW.assigned_at := coalesce(NEW.assigned_at, now());
    RETURN NEW;
  END IF;

  -- Corretor do Imoview
  IF NEW.external_broker_name IS NOT NULL OR NEW.external_broker_email IS NOT NULL THEN
    v_id := public.mafuz_resolver_corretor(NEW.external_broker_name, NEW.external_broker_email);
    IF v_id IS NOT NULL THEN
      IF v_id IS DISTINCT FROM NEW.assigned_broker_id THEN
        NEW.assigned_broker_id := v_id;
        NEW.assigned_at := now();
      END IF;
      NEW.assignment_origin := 'imoview';
      RETURN NEW;
    END IF;
  END IF;

  -- Rodízio: só lead do Imoview (os outros canais a Gabi distribui), aberto e recente.
  IF TG_OP = 'INSERT'
     AND coalesce(NEW.external_source, NEW.source) = 'imoview'
     AND NEW.assigned_broker_id IS NULL
     AND coalesce(NEW.stage, 'new') NOT IN ('won', 'lost')
     AND coalesce(NEW.created_at, now()) > now() - interval '30 days' THEN
    v_id := public.mafuz_proximo_do_rodizio(NEW.external_unit);
    IF v_id IS NOT NULL THEN
      NEW.assigned_broker_id := v_id;
      NEW.assignment_origin := 'rodizio';
      NEW.assigned_at := now();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mafuz_lead_atribuir ON public.agency_leads;
CREATE TRIGGER mafuz_lead_atribuir
  BEFORE INSERT OR UPDATE OF assigned_broker_id, external_broker_name, external_broker_email, assignment_origin
  ON public.agency_leads
  FOR EACH ROW EXECUTE FUNCTION public.mafuz_lead_atribuir();

-- ----------------------------------------------------------- avisos (AFTER) --
CREATE OR REPLACE FUNCTION public.mafuz_lead_avisar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag      uuid := public.mafuz_main_agency_id();
  v_nome    text;
  v_uid     uuid;
  v_origem  text;
  v_msg     text;
  v_linha   text;
BEGIN
  IF v_ag IS NULL OR NEW.agency_user_id IS DISTINCT FROM v_ag THEN RETURN NULL; END IF;
  IF current_setting('mafuz.silencio', true) = 'on' THEN RETURN NULL; END IF;
  IF (SELECT value FROM public.app_settings WHERE key = 'mafuz_alertas_leads') = 'off' THEN RETURN NULL; END IF;
  IF coalesce(NEW.stage, 'new') IN ('won', 'lost') THEN RETURN NULL; END IF;

  IF TG_OP = 'INSERT' THEN
    -- Varredura do histórico do Imoview: lead antigo não vira aviso.
    IF coalesce(NEW.created_at, now()) < now() - interval '2 days' THEN RETURN NULL; END IF;
  ELSE
    IF NEW.assigned_broker_id IS NOT DISTINCT FROM OLD.assigned_broker_id OR NEW.assigned_broker_id IS NULL THEN RETURN NULL; END IF;
    IF coalesce(NEW.created_at, now()) < now() - interval '7 days' THEN RETURN NULL; END IF;
  END IF;

  IF NEW.assigned_broker_id IS NOT NULL THEN
    SELECT b.broker_name, b.broker_user_id INTO v_nome, v_uid FROM public.agency_brokers b WHERE b.id = NEW.assigned_broker_id;
  END IF;

  v_origem := CASE lower(coalesce(NEW.source, ''))
    WHEN 'imoview' THEN 'Imoview' WHEN 'site' THEN 'Site' WHEN 'vitrine' THEN 'Site'
    WHEN 'whatsapp' THEN 'WhatsApp · Gabi' WHEN 'gabi' THEN 'WhatsApp · Gabi'
    WHEN 'meta' THEN 'Meta Ads' WHEN 'meta_ads' THEN 'Meta Ads' WHEN 'facebook' THEN 'Meta Ads' WHEN 'instagram' THEN 'Instagram'
    WHEN 'manual' THEN 'Cadastro manual' WHEN '' THEN 'Painel'
    ELSE initcap(NEW.source) END;

  v_linha := concat_ws(' · ',
    nullif(btrim(NEW.name), ''),
    nullif(left(btrim(coalesce(NEW.property_interest, NEW.interest, '')), 120), ''),
    nullif(NEW.budget_range, ''));

  IF TG_OP = 'INSERT' THEN
    v_msg := concat_ws(' · ', v_linha,
      CASE
        WHEN NEW.assigned_broker_id IS NULL THEN 'Sem corretor: atribua no painel'
        WHEN NEW.assignment_origin = 'rodizio' THEN 'Corretor (rodízio): ' || v_nome
        ELSE 'Corretor: ' || v_nome END);
    INSERT INTO public.notifications (user_id, title, message, type, related_entity_type, related_entity_id)
    SELECT a.uid, 'Novo lead · ' || v_origem, v_msg, 'lead', 'agency_lead', NEW.id
      FROM public.mafuz_admins() a
     WHERE a.uid IS NOT NULL;
  END IF;

  -- Corretor responsável (se já tem conta e não acabou de ser avisado como administração)
  IF v_uid IS NOT NULL AND NOT (TG_OP = 'INSERT' AND v_uid IN (SELECT uid FROM public.mafuz_admins())) THEN
    INSERT INTO public.notifications (user_id, title, message, type, related_entity_type, related_entity_id)
    VALUES (v_uid, 'Lead para você · ' || v_origem, coalesce(nullif(v_linha, ''), 'Novo lead') || ' · Faça o primeiro contato', 'lead', 'agency_lead', NEW.id);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS mafuz_lead_avisar ON public.agency_leads;
CREATE TRIGGER mafuz_lead_avisar
  AFTER INSERT OR UPDATE OF assigned_broker_id
  ON public.agency_leads
  FOR EACH ROW EXECUTE FUNCTION public.mafuz_lead_avisar();

-- ----------------------------------------------------- funções do painel --
-- Nomes de corretor que aparecem no Imoview e com quem estão ligados.
CREATE OR REPLACE FUNCTION public.mafuz_corretores_imoview()
RETURNS TABLE (
  nome_imoview text,
  leads        bigint,
  abertos      bigint,
  sem_corretor bigint,
  broker_id    uuid,
  broker_name  text,
  vinculo      text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  RETURN QUERY
  WITH nomes AS (
    SELECT public.mafuz_norm_nome(l.external_broker_name) AS n,
           min(l.external_broker_name) AS nome,
           max(l.external_broker_email) AS email,
           count(*) AS total,
           count(*) FILTER (WHERE l.stage NOT IN ('won', 'lost')) AS abertos,
           count(*) FILTER (WHERE l.assigned_broker_id IS NULL AND l.stage NOT IN ('won', 'lost')) AS sem
      FROM public.agency_leads l
     WHERE l.agency_user_id = public.mafuz_main_agency_id()
       AND l.external_broker_name IS NOT NULL
     GROUP BY 1
  )
  SELECT x.nome, x.total, x.abertos, x.sem,
         r.id, b.broker_name,
         CASE
           WHEN c.ignorar THEN 'ignorado'
           WHEN c.nome_norm IS NOT NULL THEN 'vinculado'
           WHEN r.id IS NOT NULL THEN 'automatico'
           ELSE 'sem_vinculo' END
    FROM nomes x
    LEFT JOIN public.mafuz_corretor_imoview c ON c.nome_norm = x.n
    LEFT JOIN LATERAL (SELECT public.mafuz_resolver_corretor(x.nome, x.email) AS id) r ON true
    LEFT JOIN public.agency_brokers b ON b.id = r.id
   ORDER BY (r.id IS NULL AND NOT coalesce(c.ignorar, false)) DESC, x.abertos DESC, x.nome;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_corretores_imoview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_corretores_imoview() TO authenticated;

-- Liga um nome do Imoview a um corretor da equipe (ou marca para ignorar) e
-- reatribui os leads abertos com esse nome. Não sobrescreve atribuição manual.
CREATE OR REPLACE FUNCTION public.mafuz_vincular_corretor_imoview(_nome_imoview text, _broker_id uuid, _ignorar boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_n   text := public.mafuz_norm_nome(_nome_imoview);
  v_ag  uuid := public.mafuz_main_agency_id();
  v_qtd integer := 0;
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  IF v_n IS NULL THEN RAISE EXCEPTION 'nome_vazio'; END IF;
  IF _broker_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.agency_brokers b WHERE b.id = _broker_id AND b.agency_user_id = v_ag) THEN
    RAISE EXCEPTION 'corretor_invalido';
  END IF;

  IF _broker_id IS NULL AND NOT coalesce(_ignorar, false) THEN
    DELETE FROM public.mafuz_corretor_imoview WHERE nome_norm = v_n;
    RETURN 0;
  END IF;

  INSERT INTO public.mafuz_corretor_imoview (nome_norm, nome_imoview, broker_id, ignorar, criado_por, atualizado_em)
  VALUES (v_n, btrim(_nome_imoview), CASE WHEN _ignorar THEN NULL ELSE _broker_id END, coalesce(_ignorar, false), auth.uid(), now())
  ON CONFLICT (nome_norm) DO UPDATE
    SET broker_id = EXCLUDED.broker_id, ignorar = EXCLUDED.ignorar, nome_imoview = EXCLUDED.nome_imoview,
        criado_por = EXCLUDED.criado_por, atualizado_em = now();

  IF _ignorar THEN RETURN 0; END IF;

  -- Reatribuição em massa sem encher o sino: um aviso só para o corretor.
  PERFORM set_config('mafuz.silencio', 'on', true);
  UPDATE public.agency_leads l
     SET assigned_broker_id = _broker_id, assignment_origin = 'imoview'
   WHERE l.agency_user_id = v_ag
     AND public.mafuz_norm_nome(l.external_broker_name) = v_n
     AND l.stage NOT IN ('won', 'lost')
     AND (l.assigned_broker_id IS NULL OR coalesce(l.assignment_origin, '') IN ('imoview', 'rodizio', ''))
     AND l.assigned_broker_id IS DISTINCT FROM _broker_id;
  GET DIAGNOSTICS v_qtd = ROW_COUNT;
  PERFORM set_config('mafuz.silencio', 'off', true);

  IF v_qtd > 0 THEN
    INSERT INTO public.notifications (user_id, title, message, type, related_entity_type)
    SELECT b.broker_user_id, 'Leads do Imoview para você',
           v_qtd || CASE WHEN v_qtd = 1 THEN ' lead aberto do Imoview foi ligado a você.' ELSE ' leads abertos do Imoview foram ligados a você.' END,
           'lead', 'agency_lead'
      FROM public.agency_brokers b WHERE b.id = _broker_id AND b.broker_user_id IS NOT NULL;
  END IF;
  RETURN v_qtd;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_vincular_corretor_imoview(text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_vincular_corretor_imoview(text, uuid, boolean) TO authenticated;

-- Refaz a atribuição dos leads abertos sem corretor (depois de cadastrar a equipe
-- ou de mudar o rodízio). Sem avisos em massa.
CREATE OR REPLACE FUNCTION public.mafuz_reprocessar_atribuicao(_rodizio boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag   uuid := public.mafuz_main_agency_id();
  v_l    record;
  v_id   uuid;
  v_imo  integer := 0;
  v_rod  integer := 0;
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  PERFORM set_config('mafuz.silencio', 'on', true);
  FOR v_l IN
    SELECT l.id, l.external_broker_name, l.external_broker_email, l.external_unit, l.created_at, l.external_source, l.source
      FROM public.agency_leads l
     WHERE l.agency_user_id = v_ag AND l.assigned_broker_id IS NULL AND l.stage NOT IN ('won', 'lost')
     ORDER BY l.created_at
  LOOP
    v_id := public.mafuz_resolver_corretor(v_l.external_broker_name, v_l.external_broker_email);
    IF v_id IS NOT NULL THEN
      UPDATE public.agency_leads SET assigned_broker_id = v_id, assignment_origin = 'imoview' WHERE id = v_l.id;
      v_imo := v_imo + 1;
    ELSIF _rodizio AND coalesce(v_l.external_source, v_l.source) = 'imoview' AND v_l.created_at > now() - interval '30 days' THEN
      v_id := public.mafuz_proximo_do_rodizio(v_l.external_unit);
      IF v_id IS NOT NULL THEN
        UPDATE public.agency_leads SET assigned_broker_id = v_id, assignment_origin = 'rodizio' WHERE id = v_l.id;
        v_rod := v_rod + 1;
      END IF;
    END IF;
  END LOOP;
  PERFORM set_config('mafuz.silencio', 'off', true);
  RETURN jsonb_build_object('pelo_imoview', v_imo, 'pelo_rodizio', v_rod);
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_reprocessar_atribuicao(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_reprocessar_atribuicao(boolean) TO authenticated;

-- Rodízio e avisos editáveis pelo painel (só administração da MAFUZ).
CREATE OR REPLACE FUNCTION public.mafuz_config_leads(_rodizio jsonb DEFAULT NULL, _alertas boolean DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  IF _rodizio IS NOT NULL THEN
    IF jsonb_typeof(_rodizio) <> 'object' OR jsonb_typeof(_rodizio -> 'padrao') <> 'array' THEN
      RAISE EXCEPTION 'rodizio_invalido';
    END IF;
    INSERT INTO public.app_settings (key, value, updated_at) VALUES ('mafuz_rodizio_leads', _rodizio::text, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  END IF;
  IF _alertas IS NOT NULL THEN
    INSERT INTO public.app_settings (key, value, updated_at) VALUES ('mafuz_alertas_leads', CASE WHEN _alertas THEN 'on' ELSE 'off' END, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  END IF;
  RETURN jsonb_build_object(
    'rodizio', (SELECT value::jsonb FROM public.app_settings WHERE key = 'mafuz_rodizio_leads'),
    'alertas', coalesce((SELECT value FROM public.app_settings WHERE key = 'mafuz_alertas_leads'), 'on') <> 'off');
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_config_leads(jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_config_leads(jsonb, boolean) TO authenticated;

-- Leads do Imoview que já estão no banco: a nota "Corretor: X" vira o campo novo
-- (e o gatilho liga ao corretor). Sem avisos: é histórico.
SELECT set_config('mafuz.silencio', 'on', false);
UPDATE public.agency_leads l
   SET external_broker_name = btrim(substring(l.notes FROM 'Corretor: ([^·]+)'))
 WHERE l.external_source = 'imoview'
   AND l.external_broker_name IS NULL
   AND l.notes LIKE '%Corretor: %';
SELECT set_config('mafuz.silencio', 'off', false);
