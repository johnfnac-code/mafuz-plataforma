-- MAFUZ 2.9 · Pessoas e acessos
--
-- 1. Pré-cadastro: a administração cadastra nome, e-mail e tipo de acesso.
--    Quando essa pessoa entra (login, cadastro ou Google), o acesso é aplicado
--    sozinho: sem código, sem CPF, CRECI opcional.
-- 2. Administração muda o tipo de acesso de qualquer pessoa: corretor,
--    administrador ou os dois. Nunca deixa a MAFUZ sem administrador.
-- 3. Pedido de acesso de corretor sem CPF e sem CRECI obrigatório.
--
-- Tipos de acesso → papéis:
--   admin          → agency + super_admin
--   corretor       → broker
--   admin+corretor → agency + super_admin + broker

CREATE TABLE IF NOT EXISTS public.mafuz_pre_cadastro (
  email          text PRIMARY KEY CHECK (email = lower(btrim(email)) AND position('@' in email) > 1),
  nome           text NOT NULL,
  telefone       text,
  creci          text,
  papel          text NOT NULL CHECK (papel IN ('admin', 'corretor', 'admin+corretor')),
  convidado_por  uuid,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  usado_em       timestamptz
);
ALTER TABLE public.mafuz_pre_cadastro ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.mafuz_eh_admin(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _uid IS NOT NULL AND (public.has_role(_uid, 'agency'::app_role) OR public.has_role(_uid, 'super_admin'::app_role));
$$;

DROP POLICY IF EXISTS "Administração lê o pré-cadastro" ON public.mafuz_pre_cadastro;
CREATE POLICY "Administração lê o pré-cadastro" ON public.mafuz_pre_cadastro
  FOR SELECT TO authenticated USING (public.mafuz_eh_admin(auth.uid()));
-- Escrita só pelas funções abaixo.

-- ------------------------------------------------------------------ núcleo --
-- Aplica um tipo de acesso a um usuário. Interna: não é exposta ao site.
CREATE OR REPLACE FUNCTION public.mafuz_aplicar_papel(_uid uuid, _email text, _nome text, _telefone text, _creci text, _papel text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag     uuid := public.mafuz_main_agency_id();
  v_admin  boolean := _papel IN ('admin', 'admin+corretor');
  v_corr   boolean := _papel IN ('corretor', 'admin+corretor');
  v_email  text := lower(btrim(coalesce(_email, '')));
  v_nome   text := coalesce(nullif(btrim(_nome), ''), split_part(v_email, '@', 1));
BEGIN
  IF _papel NOT IN ('admin', 'corretor', 'admin+corretor') THEN
    RAISE EXCEPTION 'tipo_de_acesso_invalido';
  END IF;

  -- perfil mínimo (nunca pede CPF)
  INSERT INTO public.profiles (user_id, full_name, phone, email, lgpd_consent, lgpd_consent_at)
  VALUES (_uid, v_nome, coalesce(_telefone, ''), v_email, true, now())
  ON CONFLICT (user_id) DO UPDATE
    SET full_name = CASE
                      WHEN nullif(btrim(public.profiles.full_name), '') IS NULL
                        OR lower(public.profiles.full_name) = split_part(v_email, '@', 1)
                      THEN EXCLUDED.full_name ELSE public.profiles.full_name END,
        phone     = coalesce(nullif(public.profiles.phone, ''), EXCLUDED.phone);

  -- papéis
  DELETE FROM public.user_roles WHERE user_id = _uid AND role IN ('agency', 'super_admin', 'broker');
  IF v_admin THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'agency'), (_uid, 'super_admin') ON CONFLICT DO NOTHING;
  END IF;
  IF v_corr THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'broker') ON CONFLICT DO NOTHING;
  END IF;

  IF v_ag IS NULL OR v_ag = _uid THEN
    RETURN;  -- a própria conta dona da carteira não se vincula a si mesma
  END IF;

  -- vínculo de administração
  IF v_admin THEN
    UPDATE public.agency_members
       SET status = 'active', joined_at = coalesce(joined_at, now()), invited_email = v_email, updated_at = now()
     WHERE agency_user_id = v_ag AND (member_user_id = _uid OR lower(invited_email) = v_email);
    IF NOT FOUND THEN
      INSERT INTO public.agency_members (agency_user_id, member_user_id, invited_email, status, joined_at)
      VALUES (v_ag, _uid, v_email, 'active', now());
    ELSE
      UPDATE public.agency_members SET member_user_id = _uid
       WHERE agency_user_id = v_ag AND lower(invited_email) = v_email AND member_user_id IS NULL;
    END IF;
  ELSE
    UPDATE public.agency_members SET status = 'removed', updated_at = now()
     WHERE agency_user_id = v_ag AND member_user_id = _uid;
  END IF;

  -- vínculo de corretor
  IF v_corr THEN
    UPDATE public.agency_brokers
       SET broker_user_id = _uid, status = 'active', joined_at = coalesce(joined_at, now()),
           broker_name = coalesce(nullif(broker_name, ''), v_nome),
           broker_phone = coalesce(broker_phone, nullif(_telefone, '')),
           creci = coalesce(nullif(btrim(_creci), ''), creci),
           updated_at = now()
     WHERE agency_user_id = v_ag AND (broker_user_id = _uid OR lower(broker_email) = v_email);
    IF NOT FOUND THEN
      INSERT INTO public.agency_brokers (agency_user_id, broker_user_id, broker_name, broker_email, broker_phone, creci, status, joined_at)
      VALUES (v_ag, _uid, v_nome, v_email, nullif(_telefone, ''), nullif(btrim(_creci), ''), 'active', now());
    END IF;
    UPDATE public.broker_profiles SET approval_status = 'approved' WHERE user_id = _uid;
  ELSE
    UPDATE public.agency_brokers SET status = 'inactive', updated_at = now()
     WHERE agency_user_id = v_ag AND broker_user_id = _uid AND status <> 'inactive';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_aplicar_papel(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------- chamadas pelo próprio usuário --
-- Chamado a cada login: se o e-mail estiver pré-cadastrado, o acesso entra na hora.
CREATE OR REPLACE FUNCTION public.mafuz_reivindicar_pre_cadastro()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_email text;
  v_pc    public.mafuz_pre_cadastro;
BEGIN
  IF v_uid IS NULL THEN RETURN NULL; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  SELECT * INTO v_pc FROM public.mafuz_pre_cadastro WHERE email = v_email;
  IF NOT FOUND OR v_pc.usado_em IS NOT NULL THEN RETURN NULL; END IF;
  PERFORM public.mafuz_aplicar_papel(v_uid, v_email, v_pc.nome, v_pc.telefone, v_pc.creci, v_pc.papel);
  UPDATE public.mafuz_pre_cadastro SET usado_em = now() WHERE email = v_email;
  RETURN v_pc.papel;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_reivindicar_pre_cadastro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_reivindicar_pre_cadastro() TO authenticated;

-- Pedido de acesso de corretor: nome e WhatsApp; CRECI opcional; nunca CPF.
CREATE OR REPLACE FUNCTION public.mafuz_solicitar_acesso(_nome text, _telefone text, _creci text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_ag    uuid := public.mafuz_main_agency_id();
  v_email text;
  v_papel text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  v_papel := public.mafuz_reivindicar_pre_cadastro();
  IF v_papel IS NOT NULL THEN RETURN 'liberado'; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.profiles (user_id, full_name, phone, email, lgpd_consent, lgpd_consent_at)
  VALUES (v_uid, btrim(_nome), coalesce(_telefone, ''), v_email, true, now())
  ON CONFLICT (user_id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone;

  IF public.has_role(v_uid, 'broker'::app_role) THEN RETURN 'liberado'; END IF;

  UPDATE public.agency_brokers
     SET broker_user_id = v_uid, broker_name = btrim(_nome), broker_phone = nullif(_telefone, ''),
         creci = coalesce(nullif(btrim(_creci), ''), creci), updated_at = now()
   WHERE agency_user_id = v_ag AND (broker_user_id = v_uid OR lower(broker_email) = v_email);
  IF NOT FOUND THEN
    INSERT INTO public.agency_brokers (agency_user_id, broker_user_id, broker_name, broker_email, broker_phone, creci, status)
    VALUES (v_ag, v_uid, btrim(_nome), v_email, nullif(_telefone, ''), nullif(btrim(_creci), ''), 'pending');
  END IF;
  RETURN 'aguardando';
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_solicitar_acesso(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_solicitar_acesso(text, text, text) TO authenticated;

-- ---------------------------------------------------------- administração --
CREATE OR REPLACE FUNCTION public.mafuz_convidar_pessoa(_email text, _nome text, _telefone text, _papel text, _creci text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_email text := lower(btrim(_email));
  v_uid   uuid;
BEGIN
  IF NOT public.mafuz_eh_admin(auth.uid()) THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  IF _papel NOT IN ('admin', 'corretor', 'admin+corretor') THEN RAISE EXCEPTION 'tipo_de_acesso_invalido'; END IF;
  IF coalesce(btrim(_nome), '') = '' THEN RAISE EXCEPTION 'nome_obrigatorio'; END IF;

  INSERT INTO public.mafuz_pre_cadastro (email, nome, telefone, creci, papel, convidado_por)
  VALUES (v_email, btrim(_nome), nullif(_telefone, ''), nullif(btrim(_creci), ''), _papel, auth.uid())
  ON CONFLICT (email) DO UPDATE
    SET nome = EXCLUDED.nome, telefone = EXCLUDED.telefone, creci = EXCLUDED.creci,
        papel = EXCLUDED.papel, convidado_por = EXCLUDED.convidado_por, usado_em = NULL;

  SELECT id INTO v_uid FROM auth.users WHERE lower(email) = v_email;
  IF v_uid IS NOT NULL THEN
    PERFORM public.mafuz_aplicar_papel(v_uid, v_email, _nome, _telefone, _creci, _papel);
    UPDATE public.mafuz_pre_cadastro SET usado_em = now() WHERE email = v_email;
    RETURN 'aplicado';
  END IF;
  RETURN 'convidado';
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_convidar_pessoa(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_convidar_pessoa(text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.mafuz_definir_papel(_user uuid, _papel text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_email text;
  v_nome  text;
  v_tel   text;
  v_outros int;
BEGIN
  IF NOT public.mafuz_eh_admin(auth.uid()) THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  IF _papel NOT IN ('admin', 'corretor', 'admin+corretor') THEN RAISE EXCEPTION 'tipo_de_acesso_invalido'; END IF;
  IF _papel = 'corretor' THEN
    SELECT count(*) INTO v_outros FROM (
      SELECT public.mafuz_main_agency_id() AS uid
      UNION SELECT member_user_id FROM public.agency_members
       WHERE agency_user_id = public.mafuz_main_agency_id() AND status = 'active' AND member_user_id IS NOT NULL
    ) a WHERE a.uid <> _user AND public.mafuz_eh_admin(a.uid);
    IF v_outros = 0 THEN RAISE EXCEPTION 'precisa_de_um_administrador'; END IF;
  END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = _user;
  IF v_email IS NULL THEN RAISE EXCEPTION 'usuario_inexistente'; END IF;
  SELECT full_name, phone INTO v_nome, v_tel FROM public.profiles WHERE user_id = _user;
  PERFORM public.mafuz_aplicar_papel(_user, v_email, v_nome, v_tel, NULL, _papel);
  UPDATE public.mafuz_pre_cadastro SET papel = _papel WHERE email = v_email;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_definir_papel(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_definir_papel(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.mafuz_remover_acesso(_user uuid DEFAULT NULL, _email text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag uuid := public.mafuz_main_agency_id();
BEGIN
  IF NOT public.mafuz_eh_admin(auth.uid()) THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  IF _user IS NOT NULL THEN
    IF _user = auth.uid() THEN RAISE EXCEPTION 'nao_remova_a_si_mesmo'; END IF;
    IF _user = v_ag THEN RAISE EXCEPTION 'conta_dona_da_carteira'; END IF;
    DELETE FROM public.user_roles WHERE user_id = _user AND role IN ('agency', 'super_admin', 'broker');
    UPDATE public.agency_members SET status = 'removed', updated_at = now() WHERE agency_user_id = v_ag AND member_user_id = _user;
    UPDATE public.agency_brokers SET status = 'inactive', updated_at = now() WHERE agency_user_id = v_ag AND broker_user_id = _user;
    DELETE FROM public.mafuz_pre_cadastro WHERE email = (SELECT lower(email) FROM auth.users WHERE id = _user);
  END IF;
  IF _email IS NOT NULL THEN
    DELETE FROM public.mafuz_pre_cadastro WHERE email = lower(btrim(_email));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_remover_acesso(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_remover_acesso(uuid, text) TO authenticated;

-- Lista única da aba Pessoas: quem tem acesso, quem foi convidado e quem pediu.
CREATE OR REPLACE FUNCTION public.mafuz_listar_pessoas()
RETURNS TABLE (user_id uuid, nome text, email text, telefone text, creci text, papel text, situacao text, ultimo_acesso timestamptz, criado_em timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ag uuid := public.mafuz_main_agency_id();
BEGIN
  IF NOT public.mafuz_eh_admin(auth.uid()) THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  RETURN QUERY
  -- Só a equipe da MAFUZ: a dona da carteira e quem está vinculado a ela.
  -- (Num projeto compartilhado, contas de outras marcas não aparecem.)
  WITH equipe AS (
    SELECT v_ag AS uid
    UNION
    SELECT m.member_user_id FROM public.agency_members m WHERE m.agency_user_id = v_ag AND m.member_user_id IS NOT NULL AND m.status = 'active'
    UNION
    SELECT b.broker_user_id FROM public.agency_brokers b WHERE b.agency_user_id = v_ag AND b.broker_user_id IS NOT NULL AND b.status IN ('active', 'pending', 'invited')
  )
  SELECT u.id,
         coalesce(nullif(p.full_name, ''), b.broker_name, split_part(u.email, '@', 1))::text,
         lower(u.email)::text,
         coalesce(nullif(p.phone, ''), b.broker_phone)::text,
         b.creci::text,
         CASE
           WHEN public.mafuz_eh_admin(u.id) AND public.has_role(u.id, 'broker'::app_role) THEN 'admin+corretor'
           WHEN public.mafuz_eh_admin(u.id) THEN 'admin'
           WHEN public.has_role(u.id, 'broker'::app_role) THEN 'corretor'
           ELSE NULL
         END,
         CASE
           WHEN public.mafuz_eh_admin(u.id) OR public.has_role(u.id, 'broker'::app_role) THEN 'ativo'
           ELSE 'aguardando'
         END,
         u.last_sign_in_at,
         u.created_at
    FROM equipe e
    JOIN auth.users u ON u.id = e.uid
    LEFT JOIN public.profiles p ON p.user_id = u.id
    LEFT JOIN LATERAL (
      SELECT x.broker_name, x.broker_phone, x.creci FROM public.agency_brokers x
       WHERE x.agency_user_id = v_ag AND x.broker_user_id = u.id ORDER BY x.updated_at DESC LIMIT 1
    ) b ON true
  UNION ALL
  SELECT NULL::uuid, pc.nome, pc.email, pc.telefone, pc.creci, pc.papel, 'convidado'::text, NULL::timestamptz, pc.criado_em
    FROM public.mafuz_pre_cadastro pc
   WHERE pc.usado_em IS NULL
     AND NOT EXISTS (SELECT 1 FROM auth.users u2 WHERE lower(u2.email) = pc.email);
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_listar_pessoas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_listar_pessoas() TO authenticated;

-- ------------------------------------------------------------ equipe inicial --
-- Sem senha aqui. Quem já tiver conta recebe o acesso no próximo login;
-- quem não tiver, ao criar a conta com este e-mail.
INSERT INTO public.mafuz_pre_cadastro (email, nome, telefone, papel) VALUES
  ('adm@mafuz.com.br',           'Ana Flávia',     '31994099755', 'admin'),
  ('fernando@mafuz.com.br',      'Fernando Mafuz', '31987277000', 'admin'),
  ('thiagoibrito@gmail.com',     'Thiago Britto',  '31983470779', 'admin'),
  ('raina@mafuz.com.br',         'Raina',          '31987176953', 'admin+corretor'),
  ('admlagoasanta@mafuz.com.br', 'Vitória',        NULL,          'admin'),
  ('pinho4934@gmail.com',        'Marcella',       '31989097232', 'corretor'),
  ('thaisrf1@hotmail.com',       'Thais Freire',   '31988093993', 'corretor')
ON CONFLICT (email) DO NOTHING;
