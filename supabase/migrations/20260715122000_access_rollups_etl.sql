-- ============================================================
-- ETL de auditoria de acessos — camada de AGREGAÇÃO (marts)
--
-- Consome public.property_access_events (raw) e mantém tabelas-resumo prontas
-- para consulta rápida, nas duas visões do spec:
--   INDIVIDUAL: user_property_stats (ranking/qtd/1º-último por imóvel),
--               user_geo_affinity  (afinidade por cidade/região/bairro)
--   GLOBAL:     global_property_stats (ranking/total por imóvel),
--               geo_access_daily   (ranking e EVOLUÇÃO temporal por nível)
--
-- Estratégia (dois jobs, agendados por pg_cron ao final):
--   * refresh_access_rollups()   — INCREMENTAL por watermark (id monotônico).
--     Só métricas ADITIVAS (contagens, min/max). Barato, roda a cada 10 min →
--     alimenta a recomendação com baixa latência.
--   * reconcile_access_rollups() — RECOMPUTAÇÃO FULL. Recalcula tudo, inclusive
--     os DISTINCT (não-aditivos entre batches) e corrige drift causado por
--     deletes em cascata de imóveis. Roda 1×/dia.
--
-- Quando migrar o reconcile p/ incremental: só quando property_access_events
-- passar de alguns milhões de linhas e a recomputação full exceder poucos
-- segundos. Até lá, full é sempre correto e de manutenção quase zero.
-- ============================================================

-- Watermark do job incremental (usa o id BIGINT, monotônico e sem empates).
CREATE TABLE IF NOT EXISTS public.etl_watermarks (
  job           text PRIMARY KEY,
  last_event_id bigint NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.etl_watermarks (job, last_event_id)
  VALUES ('access_rollup', 0)
  ON CONFLICT (job) DO NOTHING;

-- ── Marts INDIVIDUAIS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_property_stats (
  user_id         uuid NOT NULL,
  property_id     uuid NOT NULL,
  access_count    integer NOT NULL DEFAULT 0,   -- todos os event_types
  view_count      integer NOT NULL DEFAULT 0,   -- só 'view'
  first_access_at timestamptz,
  last_access_at  timestamptz,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, property_id)
);
CREATE INDEX IF NOT EXISTS idx_ups_user_rank
  ON public.user_property_stats(user_id, access_count DESC);

CREATE TABLE IF NOT EXISTS public.user_geo_affinity (
  user_id            uuid NOT NULL,
  geo_level          text NOT NULL,             -- 'city' | 'region' | 'neighborhood'
  geo_key            text NOT NULL,             -- city | region_slug | neighborhood
  geo_label          text,
  access_count       integer NOT NULL DEFAULT 0,
  distinct_properties integer NOT NULL DEFAULT 0,
  last_access_at     timestamptz,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, geo_level, geo_key)
);
CREATE INDEX IF NOT EXISTS idx_uga_user_level_rank
  ON public.user_geo_affinity(user_id, geo_level, access_count DESC);

-- ── Marts GLOBAIS ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.global_property_stats (
  property_id     uuid PRIMARY KEY,
  access_count    integer NOT NULL DEFAULT 0,
  view_count      integer NOT NULL DEFAULT 0,
  distinct_users  integer NOT NULL DEFAULT 0,
  first_access_at timestamptz,
  last_access_at  timestamptz,
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_gps_rank
  ON public.global_property_stats(access_count DESC);

CREATE TABLE IF NOT EXISTS public.geo_access_daily (
  day            date NOT NULL,
  geo_level      text NOT NULL,
  geo_key        text NOT NULL,
  geo_label      text,
  access_count   integer NOT NULL DEFAULT 0,
  distinct_users integer NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, geo_level, geo_key)
);
CREATE INDEX IF NOT EXISTS idx_gad_level_day
  ON public.geo_access_daily(geo_level, day);

-- ── RLS ─────────────────────────────────────────────────────
-- Individuais: dono lê o próprio; admin lê tudo. Globais: só admin.
-- Escrita SEMPRE pelas funções SECURITY DEFINER abaixo (sem policy de write).
ALTER TABLE public.user_property_stats   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_geo_affinity     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_property_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.geo_access_daily      ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own or admin ups" ON public.user_property_stats;
CREATE POLICY "own or admin ups" ON public.user_property_stats FOR SELECT
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'agency') OR public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "own or admin uga" ON public.user_geo_affinity;
CREATE POLICY "own or admin uga" ON public.user_geo_affinity FOR SELECT
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'agency') OR public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "admin gps" ON public.global_property_stats;
CREATE POLICY "admin gps" ON public.global_property_stats FOR SELECT
  USING (public.has_role(auth.uid(), 'agency') OR public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "admin gad" ON public.geo_access_daily;
CREATE POLICY "admin gad" ON public.geo_access_daily FOR SELECT
  USING (public.has_role(auth.uid(), 'agency') OR public.has_role(auth.uid(), 'super_admin'));

-- ============================================================
-- Job INCREMENTAL: só métricas aditivas na janela (watermark, max_id].
-- ============================================================
CREATE OR REPLACE FUNCTION public.refresh_access_rollups()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_from bigint;
  v_to   bigint;
BEGIN
  -- Lock da linha do watermark serializa execuções concorrentes do cron.
  SELECT last_event_id INTO v_from FROM public.etl_watermarks WHERE job = 'access_rollup' FOR UPDATE;
  SELECT COALESCE(max(id), 0) INTO v_to FROM public.property_access_events;
  IF v_to <= v_from THEN
    RETURN;  -- nada novo
  END IF;

  -- (1) user_property_stats — só eventos logados
  INSERT INTO public.user_property_stats AS t
    (user_id, property_id, access_count, view_count, first_access_at, last_access_at)
  SELECT user_id, property_id, count(*),
         count(*) FILTER (WHERE event_type = 'view'),
         min(created_at), max(created_at)
    FROM public.property_access_events
   WHERE id > v_from AND id <= v_to AND user_id IS NOT NULL
   GROUP BY user_id, property_id
  ON CONFLICT (user_id, property_id) DO UPDATE SET
    access_count    = t.access_count + excluded.access_count,
    view_count      = t.view_count + excluded.view_count,
    first_access_at = least(t.first_access_at, excluded.first_access_at),
    last_access_at  = greatest(t.last_access_at, excluded.last_access_at),
    updated_at      = now();

  -- (2) global_property_stats — todos os eventos
  INSERT INTO public.global_property_stats AS t
    (property_id, access_count, view_count, first_access_at, last_access_at)
  SELECT property_id, count(*),
         count(*) FILTER (WHERE event_type = 'view'),
         min(created_at), max(created_at)
    FROM public.property_access_events
   WHERE id > v_from AND id <= v_to
   GROUP BY property_id
  ON CONFLICT (property_id) DO UPDATE SET
    access_count    = t.access_count + excluded.access_count,
    view_count      = t.view_count + excluded.view_count,
    first_access_at = least(t.first_access_at, excluded.first_access_at),
    last_access_at  = greatest(t.last_access_at, excluded.last_access_at),
    updated_at      = now();

  -- (3) user_geo_affinity — expande cada evento nos 3 níveis
  INSERT INTO public.user_geo_affinity AS t
    (user_id, geo_level, geo_key, geo_label, access_count, last_access_at)
  SELECT e.user_id, lvl.geo_level, lvl.geo_key, max(lvl.geo_label), count(*), max(e.created_at)
    FROM public.property_access_events e
    LEFT JOIN LATERAL (
      SELECT g.region_label FROM public.geo_hierarchy g WHERE g.region_slug = e.region_slug LIMIT 1
    ) gh ON true
    CROSS JOIN LATERAL (VALUES
      ('neighborhood', e.neighborhood, e.neighborhood),
      ('region',       e.region_slug,  COALESCE(gh.region_label, e.region_slug)),
      ('city',         e.city,         e.city)
    ) AS lvl(geo_level, geo_key, geo_label)
   WHERE e.id > v_from AND e.id <= v_to AND e.user_id IS NOT NULL
     AND NULLIF(btrim(lvl.geo_key), '') IS NOT NULL
   GROUP BY e.user_id, lvl.geo_level, lvl.geo_key
  ON CONFLICT (user_id, geo_level, geo_key) DO UPDATE SET
    access_count   = t.access_count + excluded.access_count,
    last_access_at = greatest(t.last_access_at, excluded.last_access_at),
    geo_label      = COALESCE(excluded.geo_label, t.geo_label),
    updated_at     = now();

  -- (4) geo_access_daily — todos os eventos, bucket diário × 3 níveis
  INSERT INTO public.geo_access_daily AS t
    (day, geo_level, geo_key, geo_label, access_count)
  SELECT e.created_at::date, lvl.geo_level, lvl.geo_key, max(lvl.geo_label), count(*)
    FROM public.property_access_events e
    LEFT JOIN LATERAL (
      SELECT g.region_label FROM public.geo_hierarchy g WHERE g.region_slug = e.region_slug LIMIT 1
    ) gh ON true
    CROSS JOIN LATERAL (VALUES
      ('neighborhood', e.neighborhood, e.neighborhood),
      ('region',       e.region_slug,  COALESCE(gh.region_label, e.region_slug)),
      ('city',         e.city,         e.city)
    ) AS lvl(geo_level, geo_key, geo_label)
   WHERE e.id > v_from AND e.id <= v_to
     AND NULLIF(btrim(lvl.geo_key), '') IS NOT NULL
   GROUP BY e.created_at::date, lvl.geo_level, lvl.geo_key
  ON CONFLICT (day, geo_level, geo_key) DO UPDATE SET
    access_count = t.access_count + excluded.access_count,
    geo_label    = COALESCE(excluded.geo_label, t.geo_label),
    updated_at   = now();

  UPDATE public.etl_watermarks SET last_event_id = v_to, updated_at = now()
   WHERE job = 'access_rollup';
END;
$$;

-- ============================================================
-- Job de RECONCILIAÇÃO: recomputa TUDO do zero (inclui distintos e corrige
-- drift de deletes). DELETE+INSERT numa transação — leitores enxergam a versão
-- anterior via MVCC até o commit (sem lock exclusivo de TRUNCATE).
-- ============================================================
CREATE OR REPLACE FUNCTION public.reconcile_access_rollups()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- Snapshot do topo: TODAS as agregações são limitadas a id <= v_max e o
  -- watermark é fixado nele. Fecha a janela de corrida com inserts concorrentes
  -- e garante consistência entre as 4 tabelas (mesmo corte de eventos).
  v_max bigint;
BEGIN
  SELECT COALESCE(max(id), 0) INTO v_max FROM public.property_access_events;

  -- user_property_stats
  DELETE FROM public.user_property_stats;
  INSERT INTO public.user_property_stats
    (user_id, property_id, access_count, view_count, first_access_at, last_access_at)
  SELECT user_id, property_id, count(*),
         count(*) FILTER (WHERE event_type = 'view'),
         min(created_at), max(created_at)
    FROM public.property_access_events
   WHERE id <= v_max AND user_id IS NOT NULL
   GROUP BY user_id, property_id;

  -- global_property_stats (+ distinct_users)
  DELETE FROM public.global_property_stats;
  INSERT INTO public.global_property_stats
    (property_id, access_count, view_count, distinct_users, first_access_at, last_access_at)
  SELECT property_id, count(*),
         count(*) FILTER (WHERE event_type = 'view'),
         count(DISTINCT user_id),
         min(created_at), max(created_at)
    FROM public.property_access_events
   WHERE id <= v_max
   GROUP BY property_id;

  -- user_geo_affinity (+ distinct_properties)
  DELETE FROM public.user_geo_affinity;
  INSERT INTO public.user_geo_affinity
    (user_id, geo_level, geo_key, geo_label, access_count, distinct_properties, last_access_at)
  SELECT e.user_id, lvl.geo_level, lvl.geo_key, max(lvl.geo_label),
         count(*), count(DISTINCT e.property_id), max(e.created_at)
    FROM public.property_access_events e
    LEFT JOIN LATERAL (
      SELECT g.region_label FROM public.geo_hierarchy g WHERE g.region_slug = e.region_slug LIMIT 1
    ) gh ON true
    CROSS JOIN LATERAL (VALUES
      ('neighborhood', e.neighborhood, e.neighborhood),
      ('region',       e.region_slug,  COALESCE(gh.region_label, e.region_slug)),
      ('city',         e.city,         e.city)
    ) AS lvl(geo_level, geo_key, geo_label)
   WHERE e.id <= v_max AND e.user_id IS NOT NULL
     AND NULLIF(btrim(lvl.geo_key), '') IS NOT NULL
   GROUP BY e.user_id, lvl.geo_level, lvl.geo_key;

  -- geo_access_daily (+ distinct_users)
  DELETE FROM public.geo_access_daily;
  INSERT INTO public.geo_access_daily
    (day, geo_level, geo_key, geo_label, access_count, distinct_users)
  SELECT e.created_at::date, lvl.geo_level, lvl.geo_key, max(lvl.geo_label),
         count(*), count(DISTINCT e.user_id)
    FROM public.property_access_events e
    LEFT JOIN LATERAL (
      SELECT g.region_label FROM public.geo_hierarchy g WHERE g.region_slug = e.region_slug LIMIT 1
    ) gh ON true
    CROSS JOIN LATERAL (VALUES
      ('neighborhood', e.neighborhood, e.neighborhood),
      ('region',       e.region_slug,  COALESCE(gh.region_label, e.region_slug)),
      ('city',         e.city,         e.city)
    ) AS lvl(geo_level, geo_key, geo_label)
   WHERE e.id <= v_max
     AND NULLIF(btrim(lvl.geo_key), '') IS NOT NULL
   GROUP BY e.created_at::date, lvl.geo_level, lvl.geo_key;

  -- Fixa o watermark no snapshot: eventos id > v_max ficam para o incremental.
  UPDATE public.etl_watermarks SET last_event_id = v_max, updated_at = now()
   WHERE job = 'access_rollup';
END;
$$;

-- ============================================================
-- Agendamento pg_cron (extensões já instaladas em migrations anteriores).
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'access-rollup-10min') THEN
    PERFORM cron.unschedule('access-rollup-10min');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'access-reconcile-daily') THEN
    PERFORM cron.unschedule('access-reconcile-daily');
  END IF;
END $$;

-- Incremental a cada 10 min.
SELECT cron.schedule('access-rollup-10min', '*/10 * * * *', $$ SELECT public.refresh_access_rollups(); $$);
-- Reconciliação full 1×/dia às 04:10 (horário do servidor).
SELECT cron.schedule('access-reconcile-daily', '10 4 * * *', $$ SELECT public.reconcile_access_rollups(); $$);
