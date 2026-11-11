-- ============================================================
-- Auditoria de acessos a imóveis — camada RAW (append-only)
--
-- Registra cada interação relevante de um usuário (ou visitante anônimo) com um
-- imóvel. É a fonte única do ETL que alimenta:
--   * visão INDIVIDUAL (ranking de imóveis/regiões por usuário, 1º/último acesso)
--   * visão GLOBAL (rankings, evolução temporal)
--   * recomendação v1 por região de maior interesse.
--
-- Decisões (confirmadas com o produto):
--   * Captura ANÔNIMA + LOGADA. Anônimo → user_id NULL + session_id (localStorage).
--     A visão global conta tudo; a individual/recomendação só usam user_id não-nulo.
--   * Snapshot DESNORMALIZADO de bairro/região/cidade: o evento é um fato
--     imutável e não pode depender de JOIN futuro com `properties` (que pode
--     mudar de bairro ou ser deletado). Região resolvida na escrita via geo_resolve.
--
-- Escrita SEMPRE via RPC `track_property_access` (SECURITY DEFINER). NÃO há policy
-- de INSERT: o client não pode forjar eventos para outro usuário nem inflar
-- contadores arbitrariamente (mesmo princípio de create_attributed_lead).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.property_access_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  property_id  uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES auth.users(id) ON DELETE SET NULL,  -- NULL = anônimo
  session_id   text,                                               -- atribuição/dedup de anônimos
  event_type   text NOT NULL DEFAULT 'view'
                 CHECK (event_type IN ('view','gallery_open','tour_3d','lead','schedule_visit','share')),
  -- Snapshot imutável dos 3 níveis geográficos (resolvido na escrita)
  neighborhood text,
  region_slug  text,
  city         text,
  source       text,                                               -- 'detail_page','map','vitrine'...
  metadata     jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Índices dos padrões de consulta do ETL/recomendação.
CREATE INDEX IF NOT EXISTS idx_pae_user_created     ON public.property_access_events(user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pae_property_created ON public.property_access_events(property_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pae_region_created   ON public.property_access_events(region_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pae_created          ON public.property_access_events(created_at DESC);

ALTER TABLE public.property_access_events ENABLE ROW LEVEL SECURITY;

-- Cada usuário lê o próprio histórico.
DROP POLICY IF EXISTS "Users read own access events" ON public.property_access_events;
CREATE POLICY "Users read own access events"
  ON public.property_access_events FOR SELECT
  USING (auth.uid() = user_id);

-- Admins (agência/super admin) enxergam tudo para a visão global.
DROP POLICY IF EXISTS "Admins read all access events" ON public.property_access_events;
CREATE POLICY "Admins read all access events"
  ON public.property_access_events FOR SELECT
  USING (public.has_role(auth.uid(), 'agency') OR public.has_role(auth.uid(), 'super_admin'));

-- ------------------------------------------------------------
-- RPC de captura. Chamada por anon e authenticated.
--
--   * valida que o imóvel existe e está publicado (ignora drafts/uuid forjado);
--   * resolve os 3 níveis geográficos via geo_resolve e grava o snapshot;
--   * DEBOUNCE: ignora repetição do mesmo (usuário|sessão, imóvel, event_type)
--     dentro de 30 min — refresh/scroll não infla os contadores;
--   * user_id = auth.uid() (NULL para anônimo).
--
-- Falha silenciosa por design não se aplica ao SQL: retorna boolean (inseriu?) e
-- nunca levanta exceção por input inválido — o front trata como best-effort.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.track_property_access(
  p_property_id uuid,
  p_event_type  text DEFAULT 'view',
  p_session_id  text DEFAULT NULL,
  p_source      text DEFAULT NULL,
  p_metadata    jsonb DEFAULT '{}'
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_neigh  text;
  v_city   text;
  v_status text;
  v_event  text := lower(btrim(COALESCE(p_event_type, 'view')));
  v_geo    record;
BEGIN
  -- Normaliza o event_type; qualquer valor fora do domínio vira 'view'.
  IF v_event NOT IN ('view','gallery_open','tour_3d','lead','schedule_visit','share') THEN
    v_event := 'view';
  END IF;

  -- Só rastreia imóvel existente e publicado.
  SELECT p.neighborhood, p.city, p.status
    INTO v_neigh, v_city, v_status
    FROM public.properties p
   WHERE p.id = p_property_id;

  IF v_status IS NULL OR v_status <> 'published' THEN
    RETURN false;
  END IF;

  -- Debounce por (identidade, imóvel, tipo) nos últimos 30 min.
  IF EXISTS (
    SELECT 1 FROM public.property_access_events e
     WHERE e.property_id = p_property_id
       AND e.event_type = v_event
       AND e.created_at > now() - interval '30 minutes'
       AND (
            (v_uid IS NOT NULL AND e.user_id = v_uid)
         OR (v_uid IS NULL AND p_session_id IS NOT NULL AND e.session_id = p_session_id)
       )
  ) THEN
    RETURN false;
  END IF;

  SELECT * INTO v_geo FROM public.geo_resolve(v_neigh, v_city);

  INSERT INTO public.property_access_events (
    property_id, user_id, session_id, event_type,
    neighborhood, region_slug, city, source, metadata
  ) VALUES (
    p_property_id, v_uid, NULLIF(btrim(p_session_id), ''), v_event,
    v_geo.neighborhood_label, v_geo.region_slug, v_geo.city,
    NULLIF(btrim(p_source), ''), COALESCE(p_metadata, '{}'::jsonb)
  );

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.track_property_access(uuid, text, text, text, jsonb) TO anon, authenticated;
