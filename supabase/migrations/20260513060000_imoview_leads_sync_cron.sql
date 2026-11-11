-- Cron a cada 10 minutos para sincronizar atendimentos Imoview → agency_leads.
-- Mantém o CRM Kanban quase em tempo real sem polling no frontend.
--
-- Anon key embedded — mesma exposta no frontend. A edge function
-- imoview-leads-sync não requer JWT do usuário (usa SERVICE_ROLE internamente
-- e cai em mafuz_main_agency_id() para owner).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'imoview-leads-sync-every-10min') THEN
    PERFORM cron.unschedule('imoview-leads-sync-every-10min');
  END IF;
END $$;

SELECT cron.schedule(
  'imoview-leads-sync-every-10min',
  '*/10 * * * *',  -- a cada 10 minutos
  $$
  SELECT net.http_post(
    url := 'https://gdkzyhvqyqucnbwtsryg.supabase.co/functions/v1/imoview-leads-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdka3p5aHZxeXF1Y25id3RzcnlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTQ2MDIsImV4cCI6MjA5NDE5MDYwMn0.RzOavqQyG_oKKZHDX7VovXMxkPNuyNEjkB_5dAVpTQg'
    ),
    body := jsonb_build_object(
      'action', 'sync',
      'limit', 200,
      'triggered_by', 'cron-10min'
    )
  );
  $$
);
