-- ============================================================================
-- MAFUZ · senha padrão da equipe (pedido do João em 08/12/2026)
--
-- Objetivo: quem já era da equipe entra com o próprio e-mail e a senha padrão
-- geral, sem depender de e-mail de convite ou de "esqueci a senha".
--
-- Como funciona:
--   · A senha padrão NÃO fica no código nem no git. Ela mora no cofre (Vault)
--     do Supabase, com o nome 'mafuz_senha_padrao'. Para gravar ou trocar:
--       select vault.create_secret('<senha>', 'mafuz_senha_padrao');
--       select vault.update_secret(id, '<nova>') from vault.secrets where name = 'mafuz_senha_padrao';
--   · Contas da equipe começam com a senha padrão (importação e "Criar acesso").
--   · O banco marca sozinho quem ainda usa a senha padrão
--     (user_metadata.senha_padrao = true). O site, ao ver a marca, convida a
--     pessoa a criar a própria senha (ela pode adiar).
--   · Quando a pessoa cria a senha dela, a padrão deixa de valer PARA AQUELA
--     CONTA. Não existe senha-mestra que abre qualquer conta.
--   · Esqueceu a senha? Um administrador, na aba Pessoas, volta a conta para a
--     senha padrão com um toque. A pessoa recebe um aviso no painel.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Lê a senha padrão do cofre. Só o próprio banco usa (nunca o navegador).
CREATE OR REPLACE FUNCTION public.mafuz_senha_padrao_do_cofre()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE v text;
BEGIN
  SELECT decrypted_secret INTO v FROM vault.decrypted_secrets WHERE name = 'mafuz_senha_padrao' LIMIT 1;
  RETURN nullif(v, '');
EXCEPTION WHEN undefined_table OR invalid_schema_name OR insufficient_privilege THEN
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_senha_padrao_do_cofre() FROM PUBLIC, anon, authenticated;

-- Hash bcrypt da senha padrão (o mesmo formato que o login do Supabase confere).
CREATE OR REPLACE FUNCTION public.mafuz_hash_senha_padrao()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE v text := public.mafuz_senha_padrao_do_cofre();
BEGIN
  IF v IS NULL THEN RAISE EXCEPTION 'senha_padrao_nao_configurada'; END IF;
  RETURN extensions.crypt(v, extensions.gen_salt('bf', 10));
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_hash_senha_padrao() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------- marca automática na conta --
-- Toda troca de senha (pelo site, pelo "esqueci a senha" ou pelo administrador)
-- recalcula a marca: true só se a senha nova for a padrão. Nunca impede a
-- troca nem o login: qualquer erro aqui deixa a linha como veio.
CREATE OR REPLACE FUNCTION public.mafuz_marcar_senha_padrao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  v text;
  h text;
  padrao boolean := false;
BEGIN
  IF NEW.encrypted_password IS NOT DISTINCT FROM OLD.encrypted_password THEN RETURN NEW; END IF;
  v := public.mafuz_senha_padrao_do_cofre();
  -- O login do Supabase grava $2a$; $2b$/$2y$ (outras bibliotecas) são o mesmo bcrypt.
  h := regexp_replace(coalesce(NEW.encrypted_password, ''), '^\$2[by]\$', '$2a$');
  IF v IS NOT NULL AND h ~ '^\$2a\$\d\d\$.{53}$' THEN
    padrao := h = extensions.crypt(v, h);
  END IF;
  NEW.raw_user_meta_data := coalesce(NEW.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('senha_padrao', padrao);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_marcar_senha_padrao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mafuz_senha_padrao_marca ON auth.users;
CREATE TRIGGER mafuz_senha_padrao_marca
  BEFORE UPDATE OF encrypted_password ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.mafuz_marcar_senha_padrao();

-- ---------------------------------------------------------- quem é da equipe --
CREATE OR REPLACE FUNCTION public.mafuz_eh_da_equipe(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _uid IS NOT NULL AND (
       _uid = public.mafuz_main_agency_id()
    OR EXISTS (SELECT 1 FROM public.agency_members m
                WHERE m.agency_user_id = public.mafuz_main_agency_id() AND m.member_user_id = _uid AND m.status = 'active')
    OR EXISTS (SELECT 1 FROM public.agency_brokers b
                WHERE b.agency_user_id = public.mafuz_main_agency_id() AND b.broker_user_id = _uid AND b.status IN ('active', 'pending', 'invited'))
    OR public.mafuz_eh_admin(_uid)
  );
$$;
REVOKE ALL ON FUNCTION public.mafuz_eh_da_equipe(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_eh_da_equipe(uuid) TO authenticated;

-- ------------------------------------------- aplicar a senha padrão (em lote) --
-- Usada pela importação das contas (script, como postgres). O navegador não chama.
CREATE OR REPLACE FUNCTION public.mafuz_aplicar_senha_padrao(_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE n integer;
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  UPDATE auth.users u
     SET encrypted_password = public.mafuz_hash_senha_padrao(),
         email_confirmed_at = coalesce(u.email_confirmed_at, now()),
         raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || '{"senha_padrao": true}'::jsonb,
         updated_at = now()
   WHERE u.id = ANY(_ids) AND u.deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_aplicar_senha_padrao(uuid[]) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------- criar conta com a senha padrão --
-- Cria o login (e-mail já confirmado) para quem é da equipe e ainda não tem
-- conta. Devolve o id. Se a conta já existe, devolve o id dela sem mexer.
CREATE OR REPLACE FUNCTION public.mafuz_criar_conta_senha_padrao(_email text, _nome text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(_email, '')));
  v_id uuid;
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'email_invalido'; END IF;
  SELECT id INTO v_id FROM auth.users WHERE lower(email) = v_email AND deleted_at IS NULL LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  v_id := gen_random_uuid();
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) VALUES (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    public.mafuz_hash_senha_padrao(), now(),
    '{"provider": "email", "providers": ["email"]}'::jsonb,
    jsonb_strip_nulls(jsonb_build_object('full_name', nullif(btrim(coalesce(_nome, '')), ''), 'senha_padrao', true)),
    now(), now(), '', '', '', '', '', '', '', ''
  );
  INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), v_id, v_id::text, 'email',
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
          NULL, now(), now());
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_criar_conta_senha_padrao(text, text) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------ aba Pessoas (admin) --
-- Volta a conta de alguém da equipe para a senha padrão (esqueceu a senha) ou,
-- para um convidado que ainda não tem conta, cria o acesso já com a senha padrão.
CREATE OR REPLACE FUNCTION public.mafuz_acesso_senha_padrao(_user uuid DEFAULT NULL, _email text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  v_id uuid := _user;
  v_pc record;
  v_quem text;
BEGIN
  IF NOT public.mafuz_eh_admin(auth.uid()) AND NOT public.mafuz_pode_administrar() THEN
    RAISE EXCEPTION 'sem_permissao';
  END IF;
  PERFORM set_config('mafuz.silencio', 'on', true);

  IF v_id IS NULL THEN
    -- Convidado da aba Pessoas: só quem está no pré-cadastro da MAFUZ.
    SELECT * INTO v_pc FROM public.mafuz_pre_cadastro WHERE email = lower(btrim(coalesce(_email, ''))) LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_e_da_equipe'; END IF;
    v_id := public.mafuz_criar_conta_senha_padrao(v_pc.email, v_pc.nome);
    -- O acesso (corretor, administrador ou os dois) já vale no primeiro login.
    PERFORM public.mafuz_aplicar_papel(v_id, v_pc.email, v_pc.nome, v_pc.telefone, v_pc.creci, v_pc.papel);
    UPDATE public.mafuz_pre_cadastro SET usado_em = now() WHERE email = v_pc.email;
  ELSE
    IF NOT public.mafuz_eh_da_equipe(v_id) THEN RAISE EXCEPTION 'nao_e_da_equipe'; END IF;
    PERFORM public.mafuz_aplicar_senha_padrao(ARRAY[v_id]);
    SELECT coalesce(nullif(p.full_name, ''), split_part(u.email, '@', 1)) INTO v_quem
      FROM auth.users u LEFT JOIN public.profiles p ON p.user_id = u.id WHERE u.id = auth.uid();
    IF v_id IS DISTINCT FROM auth.uid() THEN
      INSERT INTO public.notifications (user_id, title, message, type)
      VALUES (v_id, 'Sua senha voltou para a senha padrão',
              coalesce(v_quem, 'A administração') || ' redefiniu o seu acesso. Entre com a senha padrão da equipe e crie uma senha sua em Minha conta.',
              'warning');
    END IF;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_acesso_senha_padrao(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_acesso_senha_padrao(uuid, text) TO authenticated;

-- Quem da equipe ainda está com a senha padrão (selo na aba Pessoas).
CREATE OR REPLACE FUNCTION public.mafuz_pessoas_senha_padrao()
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.mafuz_eh_admin(auth.uid()) AND NOT public.mafuz_pode_administrar() THEN
    RAISE EXCEPTION 'sem_permissao';
  END IF;
  RETURN QUERY
    SELECT u.id FROM auth.users u
     WHERE u.deleted_at IS NULL
       AND (u.raw_user_meta_data ->> 'senha_padrao') = 'true'
       AND public.mafuz_eh_da_equipe(u.id);
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_pessoas_senha_padrao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_pessoas_senha_padrao() TO authenticated;
