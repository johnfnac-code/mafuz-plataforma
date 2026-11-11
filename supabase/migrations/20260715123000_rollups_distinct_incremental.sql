-- ============================================================
-- Mantém os DISTINCT frescos no job incremental (a cada 10 min).
--
-- Problema: refresh_access_rollups() só mantinha métricas aditivas; os
-- distinct_users / distinct_properties ficavam zerados até o reconcile diário
-- (painel mostrava "0 usuários" logo após um acesso real).
--
-- Solução: após os upserts aditivos, recomputa os distintos APENAS para as
-- chaves tocadas na janela (v_from, v_to] — recomputação sobre o histórico
-- completo dessas chaves (correto), mas limitada ao que mudou (barato). O
-- reconcile diário continua como backstop full (corrige drift de deletes).
--
-- CREATE OR REPLACE: a migration anterior já foi aplicada; o cron chama o mesmo
-- nome de função, então pega a nova definição sem reagendar.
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
  SELECT last_event_id INTO v_from FROM public.etl_watermarks WHERE job = 'access_rollup' FOR UPDATE;
  SELECT COALESCE(max(id), 0) INTO v_to FROM public.property_access_events;
  IF v_to <= v_from THEN
    RETURN;
  END IF;

  -- (1) user_property_stats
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

  -- (2) global_property_stats (aditivo)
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

  -- (3) user_geo_affinity (aditivo)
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

  -- (4) geo_access_daily (aditivo)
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

  -- ── DISTINCT recomputados só para as chaves tocadas na janela ──
  -- (a) global_property_stats.distinct_users
  WITH touched AS (
    SELECT DISTINCT property_id FROM public.property_access_events
     WHERE id > v_from AND id <= v_to
  ),
  recomputed AS (
    SELECT e.property_id, count(DISTINCT e.user_id) AS du
      FROM public.property_access_events e
      JOIN touched t ON t.property_id = e.property_id
     GROUP BY e.property_id
  )
  UPDATE public.global_property_stats g
     SET distinct_users = r.du, updated_at = now()
    FROM recomputed r
   WHERE g.property_id = r.property_id;

  -- (b) user_geo_affinity.distinct_properties
  WITH touched AS (
    SELECT DISTINCT e.user_id, lvl.geo_level, lvl.geo_key
      FROM public.property_access_events e
      CROSS JOIN LATERAL (VALUES
        ('neighborhood', e.neighborhood),
        ('region',       e.region_slug),
        ('city',         e.city)
      ) AS lvl(geo_level, geo_key)
     WHERE e.id > v_from AND e.id <= v_to AND e.user_id IS NOT NULL
       AND NULLIF(btrim(lvl.geo_key), '') IS NOT NULL
  ),
  recomputed AS (
    SELECT t.user_id, t.geo_level, t.geo_key, count(DISTINCT e.property_id) AS dp
      FROM touched t
      JOIN public.property_access_events e ON e.user_id = t.user_id
      JOIN LATERAL (VALUES
        ('neighborhood', e.neighborhood),
        ('region',       e.region_slug),
        ('city',         e.city)
      ) AS lvl(geo_level, geo_key)
        ON lvl.geo_level = t.geo_level AND lvl.geo_key = t.geo_key
     GROUP BY t.user_id, t.geo_level, t.geo_key
  )
  UPDATE public.user_geo_affinity uga
     SET distinct_properties = r.dp, updated_at = now()
    FROM recomputed r
   WHERE uga.user_id = r.user_id AND uga.geo_level = r.geo_level AND uga.geo_key = r.geo_key;

  -- (c) geo_access_daily.distinct_users
  WITH touched AS (
    SELECT DISTINCT e.created_at::date AS day, lvl.geo_level, lvl.geo_key
      FROM public.property_access_events e
      CROSS JOIN LATERAL (VALUES
        ('neighborhood', e.neighborhood),
        ('region',       e.region_slug),
        ('city',         e.city)
      ) AS lvl(geo_level, geo_key)
     WHERE e.id > v_from AND e.id <= v_to
       AND NULLIF(btrim(lvl.geo_key), '') IS NOT NULL
  ),
  recomputed AS (
    SELECT t.day, t.geo_level, t.geo_key, count(DISTINCT e.user_id) AS du
      FROM touched t
      JOIN public.property_access_events e ON e.created_at::date = t.day
      JOIN LATERAL (VALUES
        ('neighborhood', e.neighborhood),
        ('region',       e.region_slug),
        ('city',         e.city)
      ) AS lvl(geo_level, geo_key)
        ON lvl.geo_level = t.geo_level AND lvl.geo_key = t.geo_key
     GROUP BY t.day, t.geo_level, t.geo_key
  )
  UPDATE public.geo_access_daily g
     SET distinct_users = r.du, updated_at = now()
    FROM recomputed r
   WHERE g.day = r.day AND g.geo_level = r.geo_level AND g.geo_key = r.geo_key;

  UPDATE public.etl_watermarks SET last_event_id = v_to, updated_at = now()
   WHERE job = 'access_rollup';
END;
$$;

-- Recalcula já com os eventos existentes (backfill imediato dos distintos).
SELECT public.reconcile_access_rollups();
