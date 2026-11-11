-- ============================================================
-- Roteia o lead para a agência/corretor CERTO (fim da agência-mãe fixa)
--
-- Resíduo do modelo single-tenant: create_vitrine_lead (20260706120000) e
-- create_attributed_lead (20260712140000) gravavam agency_user_id :=
-- mafuz_main_agency_id() para TODO lead. Com o sistema multi-tenant (a MAFUZ
-- passou a ser apenas base de teste consentida), isso jogava todo lead de
-- vitrine/link para a caixa da MAFUZ, mesmo quando o corretor é autônomo ou de
-- outra agência — o lead só reaparecia para ele via vitrine_broker_user_id, e
-- nunca no Pipeline da imobiliária correta.
--
-- Nova regra de dono do lead (escada, primeiro que casar vence):
--   1. Corretor atribuído (card da vitrine / link) VINCULADO a uma agência
--      → agency_user_id = a agência; assigned_broker_id = o vínculo.
--        Prioriza o vínculo com a agência dona do imóvel, se houver.
--   2. Corretor atribuído AUTÔNOMO (sem vínculo ativo) → agency_user_id = o
--      próprio corretor (ele é o seu tenant); assigned_broker_id = NULL.
--   3. SEM corretor atribuído → agência dona do imóvel, resolvida por
--      properties.user_id (agência direta, ou a agência do corretor que
--      anunciou, ou o próprio anunciante autônomo).
--   4. Sem corretor E sem imóvel (contato genérico do site) →
--      mafuz_main_agency_id() como ÚLTIMA rede — único caso que ainda cai na
--      caixa-casa, por não haver nenhum sinal de atribuição.
--
-- mafuz_main_agency_id() NÃO é removida: segue em uso legítimo (owner do sync
-- Imoview, admins da MAFUZ, etc.). Aqui ela só deixa de ser o dono padrão do lead.
-- ============================================================

-- ------------------------------------------------------------
-- 1. create_vitrine_lead — card da vitrine (sempre há p_broker_user_id)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_vitrine_lead(
  p_property_id     uuid,
  p_broker_user_id  uuid,
  p_name            text,
  p_email           text,
  p_phone           text,
  p_notes           text DEFAULT NULL,
  p_interest        text DEFAULT 'buy'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agency      uuid;
  v_assigned    uuid;
  v_prop_owner  uuid;
  v_prop_agency uuid;
  v_ptitle      text;
  v_pneigh      text;
  v_interest    text;
  v_lead_id     uuid;
BEGIN
  IF coalesce(btrim(p_name), '') = '' OR coalesce(btrim(p_phone), '') = '' THEN
    RAISE EXCEPTION 'dados_incompletos';
  END IF;

  -- Contexto do imóvel + quem o anunciou (para a rede de segurança nº 3).
  SELECT title, neighborhood, user_id
    INTO v_ptitle, v_pneigh, v_prop_owner
    FROM public.properties WHERE id = p_property_id;

  -- Agência dona do imóvel: se o anunciante for corretor vinculado, a agência
  -- dele; caso contrário o próprio anunciante (agência, autônomo ou vendedor).
  v_prop_agency := COALESCE(
    (SELECT ab.agency_user_id FROM public.agency_brokers ab
      WHERE ab.broker_user_id = v_prop_owner AND ab.status = 'active'
      ORDER BY ab.id LIMIT 1),
    v_prop_owner
  );

  -- Dono do lead = agência do corretor escolhido, priorizando o vínculo com a
  -- agência do imóvel (corretor pode atuar em mais de uma).
  SELECT ab.id, ab.agency_user_id
    INTO v_assigned, v_agency
    FROM public.agency_brokers ab
   WHERE ab.broker_user_id = p_broker_user_id
     AND ab.status = 'active'
   ORDER BY (ab.agency_user_id = v_prop_agency) DESC NULLS LAST, ab.id
   LIMIT 1;

  -- Corretor sem vínculo ativo → ele é o próprio tenant do lead.
  IF v_agency IS NULL AND p_broker_user_id IS NOT NULL THEN
    v_agency := p_broker_user_id;
    v_assigned := NULL;
  END IF;

  -- Redes de segurança: agência do imóvel e, por fim, a caixa-casa.
  v_agency := COALESCE(v_agency, v_prop_agency, public.mafuz_main_agency_id());

  v_interest := COALESCE(NULLIF(btrim(p_interest), ''), 'buy');

  INSERT INTO public.agency_leads (
    agency_user_id, assigned_broker_id, vitrine_broker_user_id, property_id,
    name, email, phone, source, interest, property_interest, notes, stage, priority
  ) VALUES (
    v_agency, v_assigned, p_broker_user_id, p_property_id,
    btrim(p_name), NULLIF(btrim(p_email), ''), btrim(p_phone),
    'vitrine', v_interest,
    NULLIF(concat_ws(' — ', v_ptitle, v_pneigh), ''),
    NULLIF(btrim(p_notes), ''),
    'new', 'medium'
  )
  RETURNING id INTO v_lead_id;

  RETURN v_lead_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_vitrine_lead(uuid, uuid, text, text, text, text, text)
  TO anon, authenticated;

-- ------------------------------------------------------------
-- 2. create_attributed_lead — link personalizado / contato do site
--    (v_broker vem do token e pode ser NULL; p_property_id pode ser NULL)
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
  v_agency      uuid;
  v_broker      uuid;
  v_link_id     uuid;
  v_assigned    uuid;
  v_prop_owner  uuid;
  v_prop_agency uuid;
  v_ptitle      text;
  v_pneigh      text;
  v_lead_id     uuid;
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
    SELECT title, neighborhood, user_id
      INTO v_ptitle, v_pneigh, v_prop_owner
      FROM public.properties WHERE id = p_property_id;
  END IF;

  -- Agência dona do imóvel (rede de segurança nº 3, para lead sem corretor).
  v_prop_agency := COALESCE(
    (SELECT ab.agency_user_id FROM public.agency_brokers ab
      WHERE ab.broker_user_id = v_prop_owner AND ab.status = 'active'
      ORDER BY ab.id LIMIT 1),
    v_prop_owner
  );

  -- Dono do lead = agência do corretor do link; autônomo → o próprio corretor.
  IF v_broker IS NOT NULL THEN
    SELECT ab.id, ab.agency_user_id
      INTO v_assigned, v_agency
      FROM public.agency_brokers ab
     WHERE ab.broker_user_id = v_broker
       AND ab.status = 'active'
     ORDER BY (ab.agency_user_id = v_prop_agency) DESC NULLS LAST, ab.id
     LIMIT 1;

    IF v_agency IS NULL THEN
      v_agency := v_broker;
      v_assigned := NULL;
    END IF;
  END IF;

  -- Sem corretor → agência do imóvel; sem imóvel → caixa-casa.
  v_agency := COALESCE(v_agency, v_prop_agency, public.mafuz_main_agency_id());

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

-- ------------------------------------------------------------
-- 3. Backfill — re-roteia os leads de vitrine já criados na MAFUZ pelo bug.
--
-- Alvo estrito: leads com vitrine_broker_user_id preenchido, hoje na MAFUZ,
-- cujo corretor NÃO é membro ativo da MAFUZ (esses são os que foram parar na
-- caixa errada). Quem é membro da MAFUZ está corretamente lá e não é tocado.
-- Move para a agência do corretor (ou para o próprio corretor, se autônomo) e
-- espelha o assigned_broker_id de forma consistente com a nova RPC.
-- ------------------------------------------------------------
UPDATE public.agency_leads AS l
   SET agency_user_id = COALESCE(
         (SELECT ab.agency_user_id FROM public.agency_brokers ab
           WHERE ab.broker_user_id = l.vitrine_broker_user_id AND ab.status = 'active'
           ORDER BY ab.id LIMIT 1),
         l.vitrine_broker_user_id),
       assigned_broker_id = (
         SELECT ab.id FROM public.agency_brokers ab
          WHERE ab.broker_user_id = l.vitrine_broker_user_id AND ab.status = 'active'
          ORDER BY ab.id LIMIT 1)
 WHERE l.vitrine_broker_user_id IS NOT NULL
   AND l.agency_user_id = public.mafuz_main_agency_id()
   AND NOT EXISTS (
     SELECT 1 FROM public.agency_brokers ab
      WHERE ab.broker_user_id = l.vitrine_broker_user_id
        AND ab.agency_user_id = public.mafuz_main_agency_id()
        AND ab.status = 'active'
   );
