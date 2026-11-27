-- MAFUZ 2.11 · Carteira inteira do Imoview atualizada o dia todo
--
-- A rotina de 15 minutos lê só a primeira página (os 100 mais recentes), e a
-- carteira completa só vinha na madrugada. Resultado relatado: "só sobem 100
-- imóveis". Esta rotina percorre a carteira inteira em rodízio: a cada 10
-- minutos sincroniza 300 imóveis (15 páginas de 20) a partir de onde parou e,
-- ao passar do fim, recomeça. Com cerca de 2.600 imóveis, a volta completa leva
-- pouco mais de 1 hora, com fotos, preços e páginas próprias.

CREATE OR REPLACE FUNCTION public.mafuz_sync_rotativo()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_pagina  integer;
  v_total   integer;
  v_paginas integer;
  v_proxima integer;
BEGIN
  SELECT nullif(value, '')::integer INTO v_pagina FROM public.app_settings WHERE key = 'imoview_pagina_rotativa';
  v_pagina := coalesce(v_pagina, 1);
  -- Total conhecido pela última sincronização (log), para saber onde a carteira acaba.
  SELECT nullif(value, '')::integer INTO v_total FROM public.app_settings WHERE key = 'imoview_total_carteira';
  v_paginas := greatest(1, ceil(coalesce(v_total, 3000) / 20.0)::integer);
  IF v_pagina > v_paginas THEN
    v_pagina := 1;
  END IF;

  PERFORM public.mafuz_chamar_funcao('imoview-sync',
    jsonb_build_object('action', 'sync', 'limit', 300, 'start_page', v_pagina, 'triggered_by', 'cron-rotativo'));

  v_proxima := v_pagina + 15;
  IF v_proxima > v_paginas THEN
    v_proxima := 1;
  END IF;
  INSERT INTO public.app_settings (key, value, updated_at) VALUES ('imoview_pagina_rotativa', v_proxima::text, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  RETURN v_pagina;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_sync_rotativo() FROM PUBLIC, anon, authenticated;

-- A sincronização grava o total do Imoview no log; guarda o mais recente para o rodízio.
CREATE OR REPLACE FUNCTION public.mafuz_guardar_total_carteira()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.endpoint = '/Imovel/RetornarImoveisDisponiveis' AND coalesce(NEW.total, 0) > 0 THEN
    INSERT INTO public.app_settings (key, value, updated_at) VALUES ('imoview_total_carteira', NEW.total::text, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE public.imoview_sync_logs ADD COLUMN IF NOT EXISTS total integer;
DROP TRIGGER IF EXISTS mafuz_guardar_total_carteira ON public.imoview_sync_logs;
CREATE TRIGGER mafuz_guardar_total_carteira
  AFTER INSERT ON public.imoview_sync_logs
  FOR EACH ROW EXECUTE FUNCTION public.mafuz_guardar_total_carteira();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mafuz-imoview-rotativo') THEN
      PERFORM cron.unschedule('mafuz-imoview-rotativo');
    END IF;
    PERFORM cron.schedule('mafuz-imoview-rotativo', '5-59/10 * * * *', $job$ SELECT public.mafuz_sync_rotativo(); $job$);
  END IF;
END $$;
