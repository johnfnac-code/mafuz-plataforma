-- ============================================================================
-- Ajustes do cadastro apontados no teste geral da plataforma
--
--   1. `city_uf` em profiles e agency_profiles — a cidade passou a vir do
--      catálogo do IBGE (5.571 municípios) e a UF é o que desempata homônimos
--      e alimenta a recomendação de imobiliária por localização.
--   2. `list_agencies()` só devolve imobiliária APROVADA e com nome — o
--      dropdown do corretor mostrava linhas "— Belo Horizonte", que eram
--      cadastros pendentes com company_name vazio.
--   3. (função do membro da equipe — ver nota no fim do arquivo)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. UF da cidade
--    Nullable de propósito: os cadastros existentes têm só o nome da cidade e
--    nada aqui inventa a UF deles. O formulário grava as duas colunas daqui
--    em diante; quem reabrir o perfil e salvar preenche a sua.
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS city_uf text;

ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS city_uf text;

-- Só sigla de UF entra. Sem isto a coluna vira outro campo de texto livre.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_city_uf_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_city_uf_check
      CHECK (city_uf IS NULL OR city_uf ~ '^[A-Z]{2}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agency_profiles_city_uf_check'
  ) THEN
    ALTER TABLE public.agency_profiles
      ADD CONSTRAINT agency_profiles_city_uf_check
      CHECK (city_uf IS NULL OR city_uf ~ '^[A-Z]{2}$');
  END IF;
END $$;

-- As praças da operação são conhecidas: preenche a UF delas de uma vez, para a
-- recomendação por localização já nascer funcionando com a base atual.
UPDATE public.profiles
   SET city_uf = 'MG'
 WHERE city_uf IS NULL
   AND lower(btrim(city)) IN ('belo horizonte', 'nova lima', 'contagem', 'betim', 'lagoa santa', 'brumadinho');

UPDATE public.agency_profiles
   SET city_uf = 'MG'
 WHERE city_uf IS NULL
   AND lower(btrim(city)) IN ('belo horizonte', 'nova lima', 'contagem', 'betim', 'lagoa santa', 'brumadinho');

-- Nota sobre os "Outra" já gravados: o select de 3 opções escrevia o literal
-- "Outra" em profiles.city quando a pessoa não era de BH nem de Nova Lima.
-- Esta migration NÃO apaga esses valores — `isPlaceholderCity` (src/lib/cities)
-- já os trata como cidade ausente, então o formulário reabre pedindo a cidade
-- real e a correção acontece pelo próprio usuário, sem tocar na base.

-- ----------------------------------------------------------------------------
-- 2. list_agencies(): dropdown de imobiliárias do corretor
--
--    Antes: `SELECT user_id, company_name, city FROM agency_profiles` — sem
--    filtro nenhum. Toda solicitação abandonada no meio do onboarding aparecia
--    para o corretor escolher, inclusive as de company_name vazio, que a UI
--    renderizava como "— Belo Horizonte". Vincular-se a uma dessas é vínculo
--    com uma imobiliária que não existe e que ninguém vai aprovar.
--
--    Agora: só aprovada e com nome. `city_uf` entra no retorno para o cliente
--    ordenar as sugestões pela localização do corretor.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.list_agencies();

CREATE OR REPLACE FUNCTION public.list_agencies()
RETURNS TABLE (user_id uuid, company_name text, city text, city_uf text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT user_id, company_name, city, city_uf
  FROM public.agency_profiles
  WHERE approval_status = 'approved'
    AND btrim(coalesce(company_name, '')) <> ''
  ORDER BY company_name ASC;
$$;

REVOKE EXECUTE ON FUNCTION public.list_agencies() FROM anon;
GRANT EXECUTE ON FUNCTION public.list_agencies() TO authenticated;

COMMENT ON FUNCTION public.list_agencies() IS
  'Imobiliárias aprovadas e nomeadas, para o corretor escolher no vínculo. '
  'SECURITY DEFINER expõe só id/nome/cidade/UF — nunca cnpj, plano ou limites.';

-- A função do membro da equipe (item 3 do cabeçalho) é tratada na migration
-- 20260908170000_agency_brokers_role_livre.sql, que abre o domínio da coluna
-- `role` criada em 20260908160000 em vez de somar uma segunda coluna.
