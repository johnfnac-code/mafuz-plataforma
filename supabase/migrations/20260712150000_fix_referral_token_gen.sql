-- Corrige a geração do token do link do corretor.
--
-- create_broker_referral_link usava gen_random_bytes(), que vem do pgcrypto.
-- No Supabase o pgcrypto é instalado no schema `extensions`, e a função declara
-- `SET search_path = public` — então gen_random_bytes ficava fora do path e a
-- chamada estourava com 42883 ("function gen_random_bytes(integer) does not exist"),
-- que o PostgREST devolve ao client como 404.
--
-- Em vez de pôr `extensions` no search_path (o que amplia sem necessidade a
-- superfície de uma função SECURITY DEFINER), o token passa a sair de
-- gen_random_uuid(), que é NATIVA do Postgres — sem dependência de extensão.
-- 32 chars hex, entropia de sobra e sem risco prático de colisão.

CREATE OR REPLACE FUNCTION public.create_broker_referral_link(p_property_id uuid)
RETURNS TABLE (token text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token text;
  v_exp   timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'nao_autenticado';
  END IF;

  -- Mesmo gate da vitrine: só corretor aprovado.
  IF NOT EXISTS (
    SELECT 1 FROM public.broker_profiles
     WHERE user_id = auth.uid() AND approval_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'nao_corretor';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.properties WHERE id = p_property_id) THEN
    RAISE EXCEPTION 'imovel_inexistente';
  END IF;

  SELECT l.token, l.expires_at INTO v_token, v_exp
    FROM public.broker_referral_links l
   WHERE l.broker_user_id = auth.uid()
     AND l.property_id = p_property_id
     AND l.revoked_at IS NULL
     AND l.expires_at > now()
   LIMIT 1;

  IF v_token IS NULL THEN
    -- Link vencido ocupa o índice único parcial — revoga antes de recriar.
    UPDATE public.broker_referral_links
       SET revoked_at = now()
     WHERE broker_user_id = auth.uid()
       AND property_id = p_property_id
       AND revoked_at IS NULL;

    -- gen_random_uuid() é nativa (não é pgcrypto): 32 chars hex, seguro na URL.
    v_token := replace(gen_random_uuid()::text, '-', '');
    v_exp   := now() + interval '30 days';

    INSERT INTO public.broker_referral_links (token, broker_user_id, property_id, expires_at)
    VALUES (v_token, auth.uid(), p_property_id, v_exp);
  END IF;

  RETURN QUERY SELECT v_token, v_exp;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_broker_referral_link(uuid) TO authenticated;
