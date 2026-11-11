-- Make mafuz_main_agency_id() config-driven instead of hardcoded.
-- Trocas de admin futuras viram um UPDATE em app_settings — sem migration.
--
-- Mantém o contrato: a function continua retornando uuid e é STABLE SECURITY DEFINER,
-- então pode ser usada como DEFAULT de coluna (pending_listings.agency_user_id) e
-- por edge functions via supabase.rpc('mafuz_main_agency_id').

CREATE TABLE IF NOT EXISTS public.app_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Leitura pública (function precisa ler em qualquer contexto, e settings não-secrets
-- como o admin canônico podem ser visíveis).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='app_settings' AND policyname='Anyone can read app_settings'
  ) THEN
    CREATE POLICY "Anyone can read app_settings" ON public.app_settings
      FOR SELECT USING (true);
  END IF;
END $$;

-- Escrita: nenhuma policy → bloqueado por padrão. Updates devem usar service_role
-- (ou rodar uma migration formal). Evita um agency qualquer trocar o admin canônico.

INSERT INTO public.app_settings (key, value)
VALUES ('mafuz_main_agency_id', '199f6250-cb8c-4e83-88d8-1439e0e67d21')
ON CONFLICT (key) DO NOTHING;

-- Function agora lê da tabela
CREATE OR REPLACE FUNCTION public.mafuz_main_agency_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT value::uuid FROM public.app_settings WHERE key = 'mafuz_main_agency_id';
$function$;

-- Reatribui os 200 imóveis Imoview existentes ao admin canônico
-- (sync anterior atribuiu aleatoriamente via .limit(1) em agency_profiles).
UPDATE public.properties
   SET user_id = public.mafuz_main_agency_id()
 WHERE external_source = 'imoview'
   AND user_id <> public.mafuz_main_agency_id();
