-- ============================================================================
-- MAFUZ · rotinas agendadas completas (somente para o projeto Supabase PRÓPRIO)
--
-- NÃO rode no projeto compartilhado gdkzyhvqyqucnbwtsryg. Ver supabase/LEIA-ANTES.md.
--
-- Complementa 20260927000000_mafuz_infraestrutura_propria.sql:
--   · leads do Imoview a cada 5 minutos, pelas duas pontas da listagem
--     (a ordem dos atendimentos no Imoview pode trazer os mais novos no fim);
--   · varredura noturna completa dos atendimentos (páginas 1 a 250);
--   · limpeza semanal do histórico do pg_cron e do pg_net;
--   · visão public.mafuz_rotinas_status e função public.mafuz_rotinas_atrasadas()
--     para o monitor de sincronização (painel e Gabi).
-- A Gabi continua disparando as mesmas sincronizações por fora (webhook e
-- intervalo curto): as duas vias são idempotentes (upsert por external_id).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE j text;
BEGIN
  FOREACH j IN ARRAY ARRAY['mafuz-imoview-leads-10min', 'mafuz-leads-5min', 'mafuz-leads-fim-5min',
                           'mafuz-leads-noite-1', 'mafuz-leads-noite-2', 'mafuz-leads-noite-3',
                           'mafuz-leads-noite-4', 'mafuz-leads-noite-5', 'mafuz-limpeza-semanal']
  LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = j) THEN
      PERFORM cron.unschedule(j);
    END IF;
  END LOOP;
END $$;

-- Mais recentes, a cada 5 minutos (primeira página de cada finalidade).
SELECT cron.schedule('mafuz-leads-5min', '*/5 * * * *',
  $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"action":"sync","limit":100,"start_page":1,"triggered_by":"cron-5min"}'::jsonb); $$);

-- Ponta final da listagem, a cada 5 minutos, deslocada 2 minutos da anterior.
-- Com "from_end", a função (supabase/functions/imoview-leads-sync, versão deste repositório)
-- lê a quantidade de páginas e começa pelas últimas de cada finalidade.
SELECT cron.schedule('mafuz-leads-fim-5min', '2-59/5 * * * *',
  $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"action":"sync","limit":60,"from_end":true,"triggered_by":"cron-5min-fim"}'::jsonb); $$);

-- Varredura completa todas as madrugadas (5 lotes de 50 páginas).
SELECT cron.schedule('mafuz-leads-noite-1', '40 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"action":"sync","limit":1000,"start_page":1,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-leads-noite-2', '45 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"action":"sync","limit":1000,"start_page":51,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-leads-noite-3', '50 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"action":"sync","limit":1000,"start_page":101,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-leads-noite-4', '55 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"action":"sync","limit":1000,"start_page":151,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-leads-noite-5', '0 7 * * *',  $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"action":"sync","limit":1000,"start_page":201,"triggered_by":"cron-noite"}'::jsonb); $$);

-- Limpeza semanal: histórico de execuções com mais de 14 dias.
SELECT cron.schedule('mafuz-limpeza-semanal', '30 4 * * 0', $$
  DELETE FROM cron.job_run_details WHERE end_time < now() - interval '14 days';
  DELETE FROM net._http_response WHERE created < now() - interval '14 days';
$$);

-- ---------------------------------------------------------------------------
-- Situação das rotinas (para o monitor). Só administração lê.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.mafuz_rotinas_status
WITH (security_invoker = true) AS
SELECT
  j.jobname                                   AS rotina,
  j.schedule                                  AS agenda,
  j.active                                    AS ativa,
  r.status                                    AS ultimo_status,
  r.start_time                                AS ultima_execucao,
  r.return_message                            AS ultima_mensagem
FROM cron.job j
LEFT JOIN LATERAL (
  SELECT d.status, d.start_time, d.return_message
  FROM cron.job_run_details d
  WHERE d.jobid = j.jobid
  ORDER BY d.start_time DESC
  LIMIT 1
) r ON true
WHERE j.jobname LIKE 'mafuz-%';

REVOKE ALL ON public.mafuz_rotinas_status FROM PUBLIC, anon, authenticated;

-- Rotinas que falharam na última execução ou não rodam há mais de 30 minutos
-- (as de madrugada: mais de 26 horas).
CREATE OR REPLACE FUNCTION public.mafuz_rotinas_atrasadas()
RETURNS TABLE (rotina text, ultimo_status text, ultima_execucao timestamptz, motivo text)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
  SELECT s.rotina, s.ultimo_status, s.ultima_execucao,
         CASE
           WHEN s.ultimo_status = 'failed' THEN 'falhou na última execução'
           WHEN s.ultima_execucao IS NULL THEN 'nunca executou'
           ELSE 'atrasada'
         END AS motivo
  FROM public.mafuz_rotinas_status s
  WHERE s.ativa
    AND (
      s.ultimo_status = 'failed'
      OR s.ultima_execucao IS NULL
      OR (s.rotina NOT LIKE '%noite%' AND s.rotina NOT LIKE '%semanal%' AND s.ultima_execucao < now() - interval '30 minutes')
      OR (s.rotina LIKE '%noite%' AND s.ultima_execucao < now() - interval '26 hours')
    );
$fn$;

REVOKE ALL ON FUNCTION public.mafuz_rotinas_atrasadas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mafuz_rotinas_atrasadas() TO service_role;
