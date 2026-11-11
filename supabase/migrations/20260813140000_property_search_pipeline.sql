-- ============================================================================
-- Pipeline de busca ativa de imóvel.
--
-- O briefing enviado no chat da IA deixa de morrer como lead no Kanban e passa a
-- alimentar uma FILA. Um job (pg_cron → edge function search-request-worker)
-- consome a fila e roda uma CASCATA de fontes, da mais confiável para a mais
-- especulativa:
--
--   a) properties published      → estoque próprio, dado verificado
--   b) agency_knowledge_base     → base de planilhas
--   c) API Imoview               → estoque do parceiro (chave já configurada)
--   d) agente web_search (LLM)   → candidatos externos, com URL de origem
--
-- O resultado NUNCA vai direto ao cliente: entra como `pending` e um humano
-- aprova imóvel a imóvel no dashboard. Decisão deliberada — resultado da camada
-- (d) pode estar vendido, com preço velho, ou ser anúncio de concorrente.
--
-- O CANAL de entrega ao cliente fica em aberto de propósito (WhatsApp é o
-- destino pretendido). Por isso `delivery_*` existe mas nada dispara sozinho:
-- aprovar marca o resultado como pronto para envio, e o envio é o próximo passo.
--
-- Nota: broker_search_requests (migration 20260318173200) tinha intenção parecida
-- e nunca foi usada por nenhum código. Não é reaproveitada aqui porque a curadoria
-- exige status POR RESULTADO — `responses jsonb` não permite aprovar item a item.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FILA
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.property_search_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_user_id uuid NOT NULL DEFAULT public.mafuz_main_agency_id(),
  -- Lead correspondente em agency_leads (criado pelo mesmo submit do formulário).
  lead_id uuid REFERENCES public.agency_leads(id) ON DELETE SET NULL,

  contact_name  text NOT NULL,
  contact_phone text NOT NULL,
  contact_email text,

  -- SearchBriefing serializado (src/lib/searchBriefing.ts). jsonb para o worker
  -- filtrar sem parsear texto livre.
  briefing jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- queued → processing → pending_review → delivered
  --                    ↘ failed (esgotou tentativas)  ↘ expired (passou do prazo)
  status text NOT NULL DEFAULT 'queued',

  attempts   integer NOT NULL DEFAULT 0,
  last_error text,
  -- Marca a posse do job. Evita dois workers pegarem a mesma linha.
  claimed_at   timestamptz,
  processed_at timestamptz,
  deadline_at  timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT property_search_requests_status_chk CHECK (
    status IN ('queued', 'processing', 'pending_review', 'delivered', 'failed', 'expired')
  )
);

COMMENT ON TABLE public.property_search_requests IS
  'Fila de buscas ativas originadas do briefing da IA. Consumida por search-request-worker.';
COMMENT ON COLUMN public.property_search_requests.briefing IS
  'SearchBriefing (propertyType, transaction, neighborhood, city, priceMin/Max, bedrooms, bathrooms, areaMin, amenities, notes).';

-- Índice do claim: só as linhas que o worker realmente disputa.
CREATE INDEX IF NOT EXISTS idx_psr_queue
  ON public.property_search_requests (created_at)
  WHERE status IN ('queued', 'processing');

CREATE INDEX IF NOT EXISTS idx_psr_agency_status
  ON public.property_search_requests (agency_user_id, status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. RESULTADOS (um por imóvel candidato — a curadoria age nesta granularidade)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.property_search_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.property_search_requests(id) ON DELETE CASCADE,

  -- Camada da cascata que produziu o candidato. Confiança decresce nessa ordem.
  source text NOT NULL,
  -- Preenchido só quando o candidato é do estoque próprio (source='internal').
  property_id  uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  -- Preenchido quando o candidato mora fora (imoview, web).
  external_url  text,
  external_code text,

  title        text NOT NULL,
  price        numeric,
  bedrooms     integer,
  bathrooms    integer,
  area         numeric,
  parking      integer,
  neighborhood text,
  city         text,
  image_url    text,

  -- 0–100, calculado pelo worker contra o briefing.
  match_score integer,
  -- Por que este imóvel entrou. Uma frase, mostrada na curadoria.
  rationale   text,
  -- Payload bruto da fonte, para auditoria e reprocessamento.
  raw jsonb,

  review_status text NOT NULL DEFAULT 'pending',
  reviewed_by   uuid,
  reviewed_at   timestamptz,
  review_note   text,

  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT psres_source_chk CHECK (source IN ('internal', 'knowledge_base', 'imoview', 'web')),
  CONSTRAINT psres_review_chk CHECK (review_status IN ('pending', 'approved', 'rejected', 'sent'))
);

COMMENT ON TABLE public.property_search_results IS
  'Candidatos encontrados pelo worker. review_status controla a curadoria humana antes do envio.';
COMMENT ON COLUMN public.property_search_results.source IS
  'internal | knowledge_base | imoview | web — ordem decrescente de confiabilidade.';

CREATE INDEX IF NOT EXISTS idx_psres_request
  ON public.property_search_results (request_id, match_score DESC NULLS LAST);

-- Um mesmo imóvel do estoque não pode aparecer duas vezes na mesma busca.
CREATE UNIQUE INDEX IF NOT EXISTS psres_request_property_uniq
  ON public.property_search_results (request_id, property_id)
  WHERE property_id IS NOT NULL;

-- Idem para candidatos externos, deduplicados pela URL.
CREATE UNIQUE INDEX IF NOT EXISTS psres_request_url_uniq
  ON public.property_search_results (request_id, external_url)
  WHERE external_url IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. RLS
--
-- Ninguém escreve direto: visitante entra pela RPC enqueue (SECURITY DEFINER) e
-- o worker usa service_role, que ignora RLS. As policies abaixo servem só à
-- leitura/curadoria no dashboard.
-- ----------------------------------------------------------------------------
ALTER TABLE public.property_search_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_search_results  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Agency views own search requests" ON public.property_search_requests;
CREATE POLICY "Agency views own search requests" ON public.property_search_requests
  FOR SELECT TO authenticated
  USING (
    agency_user_id = auth.uid()
    OR public.is_agency_member(agency_user_id, auth.uid())
    OR public.is_super_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Agency updates own search requests" ON public.property_search_requests;
CREATE POLICY "Agency updates own search requests" ON public.property_search_requests
  FOR UPDATE TO authenticated
  USING (
    agency_user_id = auth.uid()
    OR public.is_agency_member(agency_user_id, auth.uid())
    OR public.is_super_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Agency views own search results" ON public.property_search_results;
CREATE POLICY "Agency views own search results" ON public.property_search_results
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.property_search_requests r
     WHERE r.id = property_search_results.request_id
       AND (r.agency_user_id = auth.uid()
            OR public.is_agency_member(r.agency_user_id, auth.uid())
            OR public.is_super_admin(auth.uid()))
  ));

DROP POLICY IF EXISTS "Agency reviews own search results" ON public.property_search_results;
CREATE POLICY "Agency reviews own search results" ON public.property_search_results
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.property_search_requests r
     WHERE r.id = property_search_results.request_id
       AND (r.agency_user_id = auth.uid()
            OR public.is_agency_member(r.agency_user_id, auth.uid())
            OR public.is_super_admin(auth.uid()))
  ));

DROP TRIGGER IF EXISTS update_psr_updated_at ON public.property_search_requests;
CREATE TRIGGER update_psr_updated_at
  BEFORE UPDATE ON public.property_search_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ----------------------------------------------------------------------------
-- 4. RPC de entrada — chamada pelo formulário do chat (visitante anônimo)
--
-- SECURITY DEFINER porque não existe (nem deve existir) INSERT anônimo na
-- tabela: o único formato aceito é este, com os campos validados aqui.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_property_search(
  p_name     text,
  p_phone    text,
  p_briefing jsonb,
  p_email    text DEFAULT NULL,
  p_lead_id  uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agency uuid;
  v_id     uuid;
BEGIN
  IF coalesce(btrim(p_name), '') = '' OR coalesce(btrim(p_phone), '') = '' THEN
    RAISE EXCEPTION 'dados_incompletos';
  END IF;

  -- Guarda de abuso. A fila é aberta a visitante anônimo e a última camada da
  -- cascata chama LLM com web_search — sem teto, um script transformaria o
  -- formulário numa torneira de custo. 3 buscas por telefone por hora cobre com
  -- folga o uso legítimo (refazer a busca ajustando o briefing).
  IF (
    SELECT count(*) FROM public.property_search_requests
     WHERE contact_phone = btrim(p_phone)
       AND created_at > now() - interval '1 hour'
  ) >= 3 THEN
    RAISE EXCEPTION 'limite_excedido';
  END IF;

  -- A busca pertence a quem já é dono do lead; sem lead, cai na caixa-casa.
  SELECT l.agency_user_id INTO v_agency
    FROM public.agency_leads l WHERE l.id = p_lead_id;
  v_agency := COALESCE(v_agency, public.mafuz_main_agency_id());

  INSERT INTO public.property_search_requests (
    agency_user_id, lead_id, contact_name, contact_phone, contact_email, briefing
  ) VALUES (
    v_agency, p_lead_id, btrim(p_name), btrim(p_phone),
    NULLIF(btrim(p_email), ''), COALESCE(p_briefing, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.enqueue_property_search(text, text, jsonb, text, uuid)
  TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPC de claim — usada só pelo worker (service_role)
--
-- SKIP LOCKED: dois workers concorrentes nunca pegam a mesma linha, e nenhum
-- fica bloqueado esperando o outro. `processing` parado há mais de 15 min é
-- considerado worker morto e volta para a fila.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_property_searches(p_limit integer DEFAULT 5)
RETURNS SETOF public.property_search_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Expira o que passou do prazo sem ser processado.
  UPDATE public.property_search_requests
     SET status = 'expired'
   WHERE status IN ('queued', 'processing')
     AND deadline_at < now();

  RETURN QUERY
  WITH claimed AS (
    SELECT r.id
      FROM public.property_search_requests r
     WHERE (
             r.status = 'queued'
             OR (r.status = 'processing' AND r.claimed_at < now() - interval '15 minutes')
           )
       AND r.attempts < 3
     ORDER BY r.created_at
     LIMIT GREATEST(p_limit, 1)
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.property_search_requests r
     SET status     = 'processing',
         claimed_at = now(),
         attempts   = r.attempts + 1
    FROM claimed c
   WHERE r.id = c.id
  RETURNING r.*;
END;
$$;

-- REVOKE de anon/authenticated não basta: CREATE FUNCTION concede EXECUTE a
-- PUBLIC por padrão, e anon herda de PUBLIC. Sem tirar de PUBLIC, qualquer
-- visitante poderia reivindicar a fila (a função é SECURITY DEFINER). Tira de
-- PUBLIC e devolve só ao service_role, que é quem o worker usa.
REVOKE EXECUTE ON FUNCTION public.claim_property_searches(integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.claim_property_searches(integer) FROM anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.claim_property_searches(integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Visão de curadoria — a fila com o que o time precisa ver de relance
-- ----------------------------------------------------------------------------
-- security_invoker = true: a view roda com o privilégio de QUEM consulta, então
-- as policies de property_search_requests valem aqui dentro. Sem isso a view
-- rodaria como o owner (superuser), furando o RLS e entregando a fila de todas
-- as agências para qualquer autenticado.
CREATE OR REPLACE VIEW public.property_search_queue
WITH (security_invoker = true) AS
SELECT
  r.*,
  COUNT(res.id)                                                        AS results_total,
  COUNT(res.id) FILTER (WHERE res.review_status = 'pending')           AS results_pending,
  COUNT(res.id) FILTER (WHERE res.review_status = 'approved')          AS results_approved,
  COUNT(res.id) FILTER (WHERE res.source = 'web')                      AS results_web,
  MAX(res.match_score)                                                 AS best_match
FROM public.property_search_requests r
LEFT JOIN public.property_search_results res ON res.request_id = r.id
GROUP BY r.id;

GRANT SELECT ON public.property_search_queue TO authenticated;
