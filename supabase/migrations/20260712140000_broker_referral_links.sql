-- ============================================================
-- Link personalizado do corretor
--
-- O corretor gera um link do imóvel e o envia a um cliente externo. Quem entra
-- por esse link fica atribuído a ele: qualquer lead gerado na sessão (formulário
-- da sidebar, agendamento de visita, contato, WhatsApp) nasce com esse corretor,
-- e a vitrine é ocultada para isolar a venda.
--
-- Decisões (confirmadas com o produto):
--   * Alcance: SESSÃO INTEIRA — vale em qualquer imóvel que o cliente navegar.
--   * Validade: 30 dias (alinhado à vaga da vitrine).
--   * Conflito com o captador: o corretor do LINK vence o lead de venda. A
--     comissão de captação segue sendo do captador (são independentes, spec §1).
--
-- Por que token opaco e não o uuid do corretor na URL: permite revogar, expirar,
-- contar cliques por link e impede que alguém forje atribuição para outro
-- corretor digitando um uuid.
--
-- O parâmetro na URL é `?corretor=` — `?ref=` JÁ é usado pelo programa de
-- indicação de cadastro (tabela referrals + edge function track-referral,
-- capturado em Index.tsx). Os dois não podem colidir.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.broker_referral_links (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token          text NOT NULL UNIQUE,
  broker_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id    uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  click_count    integer NOT NULL DEFAULT 0,
  lead_count     integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL DEFAULT now() + interval '30 days',
  revoked_at     timestamptz
);

CREATE INDEX IF NOT EXISTS idx_referral_links_broker
  ON public.broker_referral_links(broker_user_id);

-- No máximo 1 link vivo por (corretor, imóvel) — gerar de novo devolve o mesmo.
CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_link_active
  ON public.broker_referral_links(broker_user_id, property_id)
  WHERE revoked_at IS NULL;

ALTER TABLE public.broker_referral_links ENABLE ROW LEVEL SECURITY;

-- O corretor vê (e revoga) os próprios links. A escrita real é só via RPC.
DROP POLICY IF EXISTS "Broker can view own referral links" ON public.broker_referral_links;
CREATE POLICY "Broker can view own referral links"
  ON public.broker_referral_links FOR SELECT
  USING (broker_user_id = auth.uid());

DROP POLICY IF EXISTS "Broker can revoke own referral links" ON public.broker_referral_links;
CREATE POLICY "Broker can revoke own referral links"
  ON public.broker_referral_links FOR UPDATE
  USING (broker_user_id = auth.uid())
  WITH CHECK (broker_user_id = auth.uid());

-- ------------------------------------------------------------
-- RPC: o corretor gera (ou recupera) o link de um imóvel.
-- Idempotente — clicar "Gerar link" duas vezes devolve o mesmo token.
-- ------------------------------------------------------------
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

    -- gen_random_uuid() é nativa do Postgres. NÃO usar gen_random_bytes() (pgcrypto):
    -- no Supabase ela vive no schema `extensions`, fora do search_path desta função.
    v_token := replace(gen_random_uuid()::text, '-', '');
    v_exp   := now() + interval '30 days';

    INSERT INTO public.broker_referral_links (token, broker_user_id, property_id, expires_at)
    VALUES (v_token, auth.uid(), p_property_id, v_exp);
  END IF;

  RETURN QUERY SELECT v_token, v_exp;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_broker_referral_link(uuid) TO authenticated;

-- ------------------------------------------------------------
-- RPC pública: resolve o token da URL. Retorna 0 linhas se inválido,
-- revogado ou expirado — o front então ignora o parâmetro.
-- Conta o clique. O card do corretor o front busca em broker_vitrine_cards,
-- que já é legível por anon.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_broker_referral(p_token text)
RETURNS TABLE (broker_user_id uuid, property_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id     uuid;
  v_broker uuid;
  v_prop   uuid;
BEGIN
  SELECT l.id, l.broker_user_id, l.property_id
    INTO v_id, v_broker, v_prop
    FROM public.broker_referral_links l
   WHERE l.token = p_token
     AND l.revoked_at IS NULL
     AND l.expires_at > now()
   LIMIT 1;

  IF v_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.broker_referral_links
     SET click_count = click_count + 1
   WHERE id = v_id;

  RETURN QUERY SELECT v_broker, v_prop;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_broker_referral(text) TO anon, authenticated;

-- ------------------------------------------------------------
-- RPC: criação de lead com atribuição resolvida NO SERVIDOR.
--
-- O client manda o TOKEN, nunca o broker_user_id — assim não dá para forjar
-- atribuição, e um call site que esqueça o token degrada para lead sem dono
-- em vez de atribuir errado.
--
-- Também fecha um buraco anterior: não existe policy de INSERT anônimo em
-- agency_leads, então o insert direto do LeadCaptureForm falhava calado para
-- todo visitante deslogado. Sendo SECURITY DEFINER, esta RPC grava de verdade.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_attributed_lead(
  p_name           text,
  p_phone          text,
  p_email          text    DEFAULT NULL,
  p_property_id    uuid    DEFAULT NULL,
  p_referral_token text    DEFAULT NULL,
  p_notes          text    DEFAULT NULL,
  p_interest       text    DEFAULT 'buy',
  p_source         text    DEFAULT 'site_property'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agency   uuid := public.mafuz_main_agency_id();
  v_broker   uuid;
  v_link_id  uuid;
  v_assigned uuid;
  v_ptitle   text;
  v_pneigh   text;
  v_lead_id  uuid;
BEGIN
  IF coalesce(btrim(p_name), '') = '' OR coalesce(btrim(p_phone), '') = '' THEN
    RAISE EXCEPTION 'dados_incompletos';
  END IF;

  -- Atribuição pelo link, se o token for válido.
  IF p_referral_token IS NOT NULL THEN
    SELECT l.id, l.broker_user_id INTO v_link_id, v_broker
      FROM public.broker_referral_links l
     WHERE l.token = p_referral_token
       AND l.revoked_at IS NULL
       AND l.expires_at > now()
     LIMIT 1;
  END IF;

  IF p_property_id IS NOT NULL THEN
    SELECT title, neighborhood INTO v_ptitle, v_pneigh
      FROM public.properties WHERE id = p_property_id;
  END IF;

  -- Se o corretor atribuído também for membro da agência, espelha em
  -- assigned_broker_id para ele aparecer no funil da imobiliária.
  IF v_broker IS NOT NULL THEN
    SELECT id INTO v_assigned
      FROM public.agency_brokers
     WHERE broker_user_id = v_broker
       AND agency_user_id = v_agency
       AND status = 'active'
     LIMIT 1;
  END IF;

  INSERT INTO public.agency_leads (
    agency_user_id, assigned_broker_id, vitrine_broker_user_id, property_id,
    name, email, phone, source, interest, property_interest, notes, stage, priority
  ) VALUES (
    v_agency, v_assigned, v_broker, p_property_id,
    btrim(p_name), NULLIF(btrim(p_email), ''), btrim(p_phone),
    COALESCE(NULLIF(btrim(p_source), ''), 'site_property'),
    COALESCE(NULLIF(btrim(p_interest), ''), 'buy'),
    NULLIF(concat_ws(' — ', v_ptitle, v_pneigh), ''),
    NULLIF(btrim(p_notes), ''),
    'new', 'medium'
  )
  RETURNING id INTO v_lead_id;

  IF v_link_id IS NOT NULL THEN
    UPDATE public.broker_referral_links
       SET lead_count = lead_count + 1
     WHERE id = v_link_id;
  END IF;

  RETURN v_lead_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_attributed_lead(text, text, text, uuid, text, text, text, text)
  TO anon, authenticated;
