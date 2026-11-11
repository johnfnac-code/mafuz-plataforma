-- ============================================================
-- Classifica todo imóvel com preço abaixo de R$ 100.000 como Aluguel.
--
-- Contexto: a coluna properties.listing_type tem DEFAULT 'sale', então
-- imóveis importados/criados entram como "Venda" por padrão. Imóveis de
-- baixo valor (< 100k) são, na prática, locações. Esta é a solução
-- temporária/eficiente: a estrutura (listing_type = 'rent') já existe e
-- o front-end já exibe "Aluguel" para esse valor — basta classificar.
--
-- Duas partes:
--   1) Backfill único: reclassifica os registros já existentes.
--   2) Trigger: mantém a regra para novos inserts / updates, mas SOMENTE
--      quando o registro ainda está como 'sale' (o default). Assim não
--      sobrescrevemos uma escolha explícita de 'rent' / 'season' / 'launch'.
--
-- Para reverter no futuro: basta DROP do trigger + função; os dados podem
-- ser reclassificados manualmente conforme necessário.
-- ============================================================

-- 1) Backfill dos registros existentes ------------------------------------
UPDATE public.properties
SET listing_type = 'rent'
WHERE price < 100000
  AND listing_type = 'sale';

-- 2) Trigger para manter a regra em inserts/updates -----------------------
CREATE OR REPLACE FUNCTION public.auto_classify_low_value_as_rent()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Só intervém quando o tipo ainda é o default 'sale'. Preserva qualquer
  -- classificação explícita (rent / season / launch).
  IF NEW.price IS NOT NULL
     AND NEW.price < 100000
     AND NEW.listing_type = 'sale' THEN
    NEW.listing_type := 'rent';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_classify_low_value_as_rent ON public.properties;
CREATE TRIGGER trg_auto_classify_low_value_as_rent
  BEFORE INSERT OR UPDATE OF price, listing_type ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_classify_low_value_as_rent();
