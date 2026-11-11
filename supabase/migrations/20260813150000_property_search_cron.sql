-- Job da fila de buscas ativas.
--
-- A cada 10 minutos, acorda o search-request-worker. Ele reivindica até 5
-- requisições por execução (claim_property_searches, FOR UPDATE SKIP LOCKED) e
-- roda a cascata de fontes. Fila vazia sai barato: a função retorna imediato.
--
-- Cadência de 10min é folgada de propósito. O SLA prometido ao cliente é de 24h
-- e a camada (d) chama LLM com web_search — não há ganho em apertar o intervalo,
-- e há custo. Se a fila crescer, aumenta-se o `limit` antes da frequência.
--
-- Anon key embutida — a mesma exposta no frontend, mesmo padrão do
-- imoview-sync-hourly. A função valida nada além disso porque o trabalho real
-- acontece via claim_property_searches, que só o service_role executa.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'property-search-worker') THEN
    PERFORM cron.unschedule('property-search-worker');
  END IF;
END $$;

SELECT cron.schedule(
  'property-search-worker',
  '*/10 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://gdkzyhvqyqucnbwtsryg.supabase.co/functions/v1/search-request-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdka3p5aHZxeXF1Y25id3RzcnlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTQ2MDIsImV4cCI6MjA5NDE5MDYwMn0.RzOavqQyG_oKKZHDX7VovXMxkPNuyNEjkB_5dAVpTQg'
    ),
    body := jsonb_build_object('limit', 5, 'triggered_by', 'cron-10min')
  );
  $$
);
