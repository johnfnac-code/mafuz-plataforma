-- ============================================================================
-- MAFUZ · infraestrutura própria
--
-- As rotinas agendadas antigas chamavam as funções de outro projeto Supabase
-- (endereço e chave fixos no SQL). Aqui elas passam a chamar ESTE projeto, lendo
-- o endereço e a chave pública de public.app_settings, gravados pelo
-- supabase/mafuz-proprio/configurar-projeto.sql depois do `db push`.
--
-- Carteira em tempo real:
--   · imoview-sync a cada 15 minutos (100 imóveis mais recentes)
--   · varredura completa todas as madrugadas (6 lotes de 500)
--   · imoview-webhook dispara a sincronização na hora em que o Imoview avisa
-- ============================================================================

CREATE OR REPLACE FUNCTION public.mafuz_chamar_funcao(p_funcao text, p_corpo jsonb DEFAULT '{}'::jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_url  text;
  v_key  text;
BEGIN
  SELECT value INTO v_url FROM public.app_settings WHERE key = 'supabase_url';
  SELECT value INTO v_key FROM public.app_settings WHERE key = 'supabase_anon_key';
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE NOTICE 'mafuz_chamar_funcao: supabase_url/supabase_anon_key ausentes em app_settings; nada chamado.';
    RETURN NULL;
  END IF;
  RETURN net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/' || p_funcao,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := p_corpo
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.mafuz_chamar_funcao(text, jsonb) FROM PUBLIC, anon, authenticated;

-- Remove as rotinas antigas (apontavam para o projeto anterior).
DO $$
DECLARE j text;
BEGIN
  FOREACH j IN ARRAY ARRAY['imoview-sync-hourly', 'imoview-leads-sync-every-10min', 'property-search-worker',
                           'mafuz-imoview-15min', 'mafuz-imoview-leads-10min', 'mafuz-buscas-10min',
                           'mafuz-imoview-noite-1', 'mafuz-imoview-noite-2', 'mafuz-imoview-noite-3',
                           'mafuz-imoview-noite-4', 'mafuz-imoview-noite-5', 'mafuz-imoview-noite-6']
  LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = j) THEN
      PERFORM cron.unschedule(j);
    END IF;
  END LOOP;
END $$;

-- Carteira: a cada 15 minutos.
SELECT cron.schedule('mafuz-imoview-15min', '*/15 * * * *',
  $$ SELECT public.mafuz_chamar_funcao('imoview-sync', jsonb_build_object('action','sync','limit',100,'start_page',1,'triggered_by','cron-15min')); $$);

-- Varredura completa de madrugada (preço, fotos e status dos imóveis mais antigos).
SELECT cron.schedule('mafuz-imoview-noite-1', '0 6 * * *',  $$ SELECT public.mafuz_chamar_funcao('imoview-sync', '{"action":"sync","limit":500,"start_page":1,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-imoview-noite-2', '5 6 * * *',  $$ SELECT public.mafuz_chamar_funcao('imoview-sync', '{"action":"sync","limit":500,"start_page":26,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-imoview-noite-3', '10 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-sync', '{"action":"sync","limit":500,"start_page":51,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-imoview-noite-4', '15 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-sync', '{"action":"sync","limit":500,"start_page":76,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-imoview-noite-5', '20 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-sync', '{"action":"sync","limit":500,"start_page":101,"triggered_by":"cron-noite"}'::jsonb); $$);
SELECT cron.schedule('mafuz-imoview-noite-6', '25 6 * * *', $$ SELECT public.mafuz_chamar_funcao('imoview-sync', '{"action":"sync","limit":500,"start_page":126,"triggered_by":"cron-noite"}'::jsonb); $$);

-- Atendimentos do Imoview para o funil do painel: a cada 10 minutos.
SELECT cron.schedule('mafuz-imoview-leads-10min', '*/10 * * * *',
  $$ SELECT public.mafuz_chamar_funcao('imoview-leads-sync', '{"triggered_by":"cron"}'::jsonb); $$);

-- Buscas ativas (curadoria em 24 horas).
SELECT cron.schedule('mafuz-buscas-10min', '*/10 * * * *',
  $$ SELECT public.mafuz_chamar_funcao('search-request-worker', '{}'::jsonb); $$);
