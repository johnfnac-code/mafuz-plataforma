-- MAFUZ 2.12 · primeiro acesso sem espera
--
-- Antes: quem não estava no pré-cadastro pedia acesso de corretor e ficava
-- "aguardando" a administração liberar. Agora o acesso de corretor entra na hora
-- (mesmo caminho do pré-cadastro: papel broker e vínculo ativo com a MAFUZ).
-- A administração continua podendo trocar ou remover o acesso na aba Pessoas.
-- Quem está no pré-cadastro recebe o tipo de acesso cadastrado (admin, corretor ou os dois).

CREATE OR REPLACE FUNCTION public.mafuz_solicitar_acesso(_nome text, _telefone text, _creci text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid   uuid := auth.uid();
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

  PERFORM public.mafuz_aplicar_papel(v_uid, v_email, btrim(_nome), nullif(_telefone, ''), nullif(btrim(_creci), ''), 'corretor');
  RETURN 'liberado';
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_solicitar_acesso(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_solicitar_acesso(text, text, text) TO authenticated;
