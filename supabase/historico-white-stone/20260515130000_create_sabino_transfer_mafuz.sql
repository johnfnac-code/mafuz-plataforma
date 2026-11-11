-- ============================================================
-- Cria usuário sabino@mafuz.com.br como administrador da MAFUZ
-- e transfere a "responsabilidade da agência" do yurimagalhaes2004@gmail.com
-- para ele.
--
-- O que faz:
--   1. INSERT em auth.users com email_confirmed_at = now() (sem confirmação de e-mail).
--   2. INSERT em auth.identities (necessário p/ login por e-mail funcionar).
--   3. Trigger handle_new_user cria public.profiles automaticamente.
--   4. INSERT public.user_roles (sabino, 'agency').
--   5. Migra agency_user_id / user_id do yuri (199f6250-cb8c-4e83-88d8-1439e0e67d21)
--      para sabino em todas as tabelas operacionais da agência. NÃO toca no
--      seed/ghost user 0c26adf0-... — esse fica como está até descobrirmos o que é.
--   6. UPDATE em public.app_settings (mafuz_main_agency_id) — função virou
--      config-driven em 20260513030000, então não precisa redefini-la.
--
-- Idempotência:
--   - sabino: detectado por e-mail; se já existir, reaproveita o UUID.
--   - transferências: filtram pelo UUID do yuri, então rodar 2x é no-op.
--   - app_settings: UPDATE simples; valor final fica determinístico.
--
-- ⚠️ Senha em plaintext no histórico do repo. Rotacione após o setup inicial.
-- ⚠️ Manipula auth.users/auth.identities diretamente — schema do Supabase Auth
--    pode mudar em versões futuras. Pra produção, considere usar o Dashboard
--    ou uma Edge Function com supabase.auth.admin.createUser().
-- ============================================================

DO $migration$
DECLARE
  sabino_id        uuid;
  yuri_id          uuid;
  fixed_sabino_id  uuid := '5ab1f0c0-8a6b-4f1d-9c3a-d8e7b2f1a4c5';
  user_already_existed boolean := false;
BEGIN
  -- 0. Resolve o UUID do yuri por e-mail (autoritativo, evita drift se ele mudar).
  SELECT id INTO yuri_id
  FROM auth.users
  WHERE lower(email) = 'yurimagalhaes2004@gmail.com'
  LIMIT 1;

  IF yuri_id IS NULL THEN
    RAISE EXCEPTION
      'Usuário yurimagalhaes2004@gmail.com não encontrado em auth.users. '
      'Sem origem para a transferência — abortando para não criar sabino órfão.';
  END IF;

  -- 1. Verifica se sabino já existe por e-mail
  SELECT id INTO sabino_id
  FROM auth.users
  WHERE lower(email) = 'sabino@mafuz.com.br'
  LIMIT 1;

  IF sabino_id IS NULL THEN
    sabino_id := fixed_sabino_id;

    -- 2. Cria o usuário em auth.users — confirmando e-mail imediatamente
    INSERT INTO auth.users (
      id,
      instance_id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change
    ) VALUES (
      sabino_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'sabino@mafuz.com.br',
      extensions.crypt('<SENHA-REMOVIDA>', extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object(
        'full_name', 'Sabino',
        'phone', '',
        'agency', 'MAFUZ / White Stone'
      ),
      now(),
      now(),
      '', '', '', ''
    );

    -- 3. Insere a identidade (necessário para login com e-mail/senha)
    INSERT INTO auth.identities (
      id,
      provider_id,
      user_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    ) VALUES (
      gen_random_uuid(),
      sabino_id::text,
      sabino_id,
      jsonb_build_object(
        'sub', sabino_id::text,
        'email', 'sabino@mafuz.com.br',
        'email_verified', true
      ),
      'email',
      now(),
      now(),
      now()
    );

    -- 4. handle_new_user cria public.profiles. Garante full_name preenchido.
    UPDATE public.profiles
       SET full_name = COALESCE(NULLIF(full_name, ''), 'Sabino')
     WHERE user_id = sabino_id;
  ELSE
    user_already_existed := true;
    RAISE NOTICE 'Usuário sabino@mafuz.com.br já existia (id=%); reaproveitando.', sabino_id;
  END IF;

  -- 5. Atribui role 'agency' (idempotente)
  INSERT INTO public.user_roles (user_id, role)
  VALUES (sabino_id, 'agency'::app_role)
  ON CONFLICT DO NOTHING;

  -- 6. Transfere responsabilidades operacionais do yuri para o sabino.
  --    Filtros por yuri_id garantem que rodar 2x não faz nada.
  IF sabino_id <> yuri_id THEN
    -- Tabelas com agency_user_id (operações da agência)
    UPDATE public.agency_brokers           SET agency_user_id = sabino_id WHERE agency_user_id = yuri_id;
    UPDATE public.agency_leads             SET agency_user_id = sabino_id WHERE agency_user_id = yuri_id;
    UPDATE public.agency_knowledge_base    SET agency_user_id = sabino_id WHERE agency_user_id = yuri_id;
    UPDATE public.broker_distribution_rules SET agency_user_id = sabino_id WHERE agency_user_id = yuri_id;
    UPDATE public.lead_audit_trail         SET agency_user_id = sabino_id WHERE agency_user_id = yuri_id;
    UPDATE public.mfz_ia_audit             SET agency_user_id = sabino_id WHERE agency_user_id = yuri_id;
    UPDATE public.pending_listings         SET agency_user_id = sabino_id WHERE agency_user_id = yuri_id;

    -- Inventário Imoview gravado sob yuri (~200 imóveis após sync)
    UPDATE public.properties               SET user_id = sabino_id WHERE user_id = yuri_id;

    -- Branding da agência (logo, nome, contato). user_id é UNIQUE: se sabino já
    -- tiver um perfil próprio, mantemos o do sabino e descartamos a transferência
    -- pra não violar a constraint.
    IF NOT EXISTS (SELECT 1 FROM public.agency_profiles WHERE user_id = sabino_id) THEN
      UPDATE public.agency_profiles        SET user_id = sabino_id WHERE user_id = yuri_id;
    ELSE
      RAISE NOTICE 'agency_profiles do sabino já existe; perfil do yuri permanece.';
    END IF;
  END IF;

  -- 7. Atualiza o canonical admin (mafuz_main_agency_id() lê daqui).
  --    DEFAULTs de pending_listings.agency_user_id e edge functions que chamam
  --    a RPC passam a usar sabino imediatamente.
  UPDATE public.app_settings
     SET value = sabino_id::text,
         updated_at = now()
   WHERE key = 'mafuz_main_agency_id';

  RAISE NOTICE 'sabino_id=%, yuri_id=%, user_already_existed=%',
    sabino_id, yuri_id, user_already_existed;
END $migration$;
