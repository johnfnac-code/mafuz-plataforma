-- ============================================================================
-- Admins da MAFUZ em agency_members
--
-- 1. Garante sabino@mafuz.com.br como admin ativo da MAFUZ (o seed da migration
--    20260607130000 já cobre isso quando agency_profiles.user_id = sabino, mas
--    aqui tornamos explícito e robusto ao tenant canônico).
-- 2. Cria o usuário thiagoibrito@gmail.com (se não existir) e o adiciona como
--    admin ativo da MAFUZ.
--
-- O tenant da MAFUZ é resolvido pelo ponteiro canônico public.mafuz_main_agency_id()
-- (config-driven em app_settings; é o agency_user_id que toda a operação usa).
--
-- ⚠️ Senha em plaintext no histórico do repo (mesmo padrão da migration do sabino,
--    20260515130000). Rotacione após o setup inicial.
-- ⚠️ Manipula auth.users / auth.identities diretamente — schema do Supabase Auth
--    pode mudar; para produção, prefira o Dashboard ou Admin API.
-- ============================================================================

DO $mig$
DECLARE
  v_mafuz         uuid;
  v_sabino        uuid;
  v_sabino_email  text;
  v_thiago        uuid := 'd2f8a1c4-3b6e-4a9d-8f12-0a1b2c3d4e5f';
  v_thiago_email  text := 'thiagoibrito@gmail.com';
  v_has_profile   boolean;
BEGIN
  -- 0. Tenant canônico da MAFUZ.
  v_mafuz := public.mafuz_main_agency_id();
  IF v_mafuz IS NULL THEN
    RAISE EXCEPTION 'mafuz_main_agency_id() retornou NULL — sem tenant para vincular admins.';
  END IF;
  SELECT EXISTS (SELECT 1 FROM public.agency_profiles WHERE user_id = v_mafuz) INTO v_has_profile;
  RAISE NOTICE 'MAFUZ tenant = % (agency_profiles existe? %)', v_mafuz, v_has_profile;

  -- ==========================================================================
  -- 1. sabino@mafuz.com.br → admin ativo da MAFUZ
  -- ==========================================================================
  SELECT id, email INTO v_sabino, v_sabino_email
  FROM auth.users WHERE lower(email) = 'sabino@mafuz.com.br' LIMIT 1;

  IF v_sabino IS NULL THEN
    RAISE NOTICE 'sabino@mafuz.com.br NÃO encontrado em auth.users — pulando.';
  ELSE
    IF EXISTS (SELECT 1 FROM public.agency_members
               WHERE agency_user_id = v_mafuz AND member_user_id = v_sabino) THEN
      UPDATE public.agency_members
         SET status = 'active', joined_at = COALESCE(joined_at, now())
       WHERE agency_user_id = v_mafuz AND member_user_id = v_sabino;
    ELSE
      -- Assume um convite pendente por e-mail, se houver; senão insere.
      UPDATE public.agency_members
         SET member_user_id = v_sabino, status = 'active', joined_at = now()
       WHERE agency_user_id = v_mafuz
         AND lower(invited_email) = lower(COALESCE(v_sabino_email, 'sabino@mafuz.com.br'))
         AND member_user_id IS NULL;
      IF NOT FOUND THEN
        INSERT INTO public.agency_members (agency_user_id, member_user_id, invited_email, status, joined_at)
        VALUES (v_mafuz, v_sabino, COALESCE(v_sabino_email, 'sabino@mafuz.com.br'), 'active', now());
      END IF;
    END IF;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_sabino, 'agency'::app_role) ON CONFLICT (user_id, role) DO NOTHING;
    RAISE NOTICE 'sabino vinculado à MAFUZ (id=%)', v_sabino;
  END IF;

  -- ==========================================================================
  -- 2. thiagoibrito@gmail.com → cria conta (se preciso) e vincula como admin
  -- ==========================================================================
  -- Reaproveita o UUID se a conta já existir por e-mail.
  SELECT id INTO v_thiago FROM auth.users WHERE lower(email) = lower(v_thiago_email) LIMIT 1;

  IF v_thiago IS NULL THEN
    v_thiago := 'd2f8a1c4-3b6e-4a9d-8f12-0a1b2c3d4e5f';

    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) VALUES (
      v_thiago,
      '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      v_thiago_email,
      extensions.crypt('<SENHA-REMOVIDA>', extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', 'Thiago Brito', 'phone', '', 'agency', 'MAFUZ / White Stone'),
      now(), now(), '', '', '', ''
    );

    INSERT INTO auth.identities (
      id, provider_id, user_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), v_thiago::text, v_thiago,
      jsonb_build_object('sub', v_thiago::text, 'email', v_thiago_email, 'email_verified', true),
      'email', now(), now(), now()
    );

    -- handle_new_user cria public.profiles; garante full_name.
    UPDATE public.profiles
       SET full_name = COALESCE(NULLIF(full_name, ''), 'Thiago Brito')
     WHERE user_id = v_thiago;

    RAISE NOTICE 'thiago criado (id=%)', v_thiago;
  ELSE
    RAISE NOTICE 'thiagoibrito@gmail.com já existia (id=%) — reaproveitando.', v_thiago;
  END IF;

  -- Vínculo de admin (idempotente).
  IF EXISTS (SELECT 1 FROM public.agency_members
             WHERE agency_user_id = v_mafuz AND member_user_id = v_thiago) THEN
    UPDATE public.agency_members
       SET status = 'active', joined_at = COALESCE(joined_at, now())
     WHERE agency_user_id = v_mafuz AND member_user_id = v_thiago;
  ELSE
    UPDATE public.agency_members
       SET member_user_id = v_thiago, status = 'active', joined_at = now()
     WHERE agency_user_id = v_mafuz
       AND lower(invited_email) = lower(v_thiago_email)
       AND member_user_id IS NULL;
    IF NOT FOUND THEN
      INSERT INTO public.agency_members (agency_user_id, member_user_id, invited_email, status, joined_at)
      VALUES (v_mafuz, v_thiago, v_thiago_email, 'active', now());
    END IF;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_thiago, 'agency'::app_role) ON CONFLICT (user_id, role) DO NOTHING;
  RAISE NOTICE 'thiago vinculado à MAFUZ (id=%)', v_thiago;

  RAISE NOTICE 'Concluído. MAFUZ=% sabino=% thiago=%', v_mafuz, v_sabino, v_thiago;
END $mig$;
