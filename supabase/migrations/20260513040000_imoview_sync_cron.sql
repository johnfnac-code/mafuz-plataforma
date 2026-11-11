-- Auto-sync hourly do estoque Imoview.
-- Estratégia: a cada hora puxa os 100 mais recentes (5 pages × 20). O Imoview
-- ordena por data, então novos listings sempre aparecem nas primeiras pages.
-- Atualizações em listings antigos (preço, fotos) só são pegas em re-sync manual
-- ou eventualmente via imoview-webhook quando o Imoview push events for habilitado.
--
-- Anon key embedded — é a mesma exposta no frontend (VITE_SUPABASE_PUBLISHABLE_KEY).
-- Edge function imoview-sync valida o JWT e cai no fallback mafuz_main_agency_id()
-- para descobrir owner. Nenhum service_role exposto aqui.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'imoview-sync-hourly') THEN
    PERFORM cron.unschedule('imoview-sync-hourly');
  END IF;
END $$;

SELECT cron.schedule(
  'imoview-sync-hourly',
  '5 * * * *',  -- todo hora cheia + 5min
  $$
  SELECT net.http_post(
    url := 'https://gdkzyhvqyqucnbwtsryg.supabase.co/functions/v1/imoview-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdka3p5aHZxeXF1Y25id3RzcnlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTQ2MDIsImV4cCI6MjA5NDE5MDYwMn0.RzOavqQyG_oKKZHDX7VovXMxkPNuyNEjkB_5dAVpTQg'
    ),
    body := jsonb_build_object(
      'action', 'sync',
      'limit', 100,
      'start_page', 1,
      'triggered_by', 'cron-hourly'
    )
  );
  $$
);
