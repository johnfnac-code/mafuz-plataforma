-- Convite de corretor com código (base própria da MAFUZ).
--
-- NÃO aplicar no projeto compartilhado gdkzyhvqyqucnbwtsryg (ver supabase/LEIA-ANTES.md).
-- No projeto compartilhado o site segue funcionando sem esta função: o corretor
-- entra como "aguardando liberação" e a administração libera com um clique.
--
-- O código de 6 caracteres é derivado do id do convite (agency_brokers.id):
--   sha256('mafuz-convite|' || id) -> 6 bytes -> alfabeto sem 0/O e 1/I.
-- É o mesmo cálculo de src/lib/conviteCorretor.ts (codigoDoConvite).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.codigo_convite_corretor(p_id uuid)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $$
DECLARE
  v_hex  text := encode(digest('mafuz-convite|' || p_id::text, 'sha256'), 'hex');
  v_alf  text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_cod  text := '';
  i      int;
BEGIN
  FOR i IN 0..5 LOOP
    v_cod := v_cod || substr(v_alf, (('x' || substr(v_hex, i * 2 + 1, 2))::bit(8)::int % 32) + 1, 1);
  END LOOP;
  RETURN v_cod;
END;
$$;

-- Aceite do convite: o corretor logado informa a imobiliária e o código.
-- Confere e-mail + código, assume o registro do convite e já ativa o acesso.
CREATE OR REPLACE FUNCTION public.accept_broker_invite(p_agency_user_id uuid, p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user  uuid := auth.uid();
  v_email text;
  v_id    uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = v_user;

  SELECT id INTO v_id
    FROM public.agency_brokers
   WHERE agency_user_id = p_agency_user_id
     AND lower(broker_email) = lower(v_email)
     AND status IN ('invited', 'pending')
     AND public.codigo_convite_corretor(id) = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
   LIMIT 1;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'convite_invalido';
  END IF;

  UPDATE public.agency_brokers
     SET broker_user_id = v_user,
         status = 'active',
         joined_at = now()
   WHERE id = v_id;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user, 'broker')
  ON CONFLICT (user_id, role) DO NOTHING;

  UPDATE public.broker_profiles SET approval_status = 'approved' WHERE user_id = v_user;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_broker_invite(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_broker_invite(uuid, text) TO authenticated;
