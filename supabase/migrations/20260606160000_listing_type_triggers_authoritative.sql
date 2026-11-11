-- ============================================================
-- Reverte 20260606150000: as regras de finalidade por preço voltam a ser
-- AUTORITÁRIAS (preço manda), inclusive em edições manuais.
--
-- Decisão do produto: não deve ser possível salvar finalidades inconsistentes
-- com o preço — ex.: um imóvel de R$ 1,5 mi como "Aluguel" ou um de R$ 8 mil
-- como "Venda". O dropdown de Finalidade no modal continua existindo (útil para
-- Lançamento / Temporada e para os casos coerentes), mas a regra por preço
-- corrige automaticamente venda↔aluguel quando o valor é incompatível.
--
-- Remove o guard "respeita mudança manual" introduzido na 150000.
-- Apenas recria as FUNÇÕES (os triggers já apontam para elas).
-- ============================================================

-- < 100k → aluguel (autoritário) ------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_classify_low_value_as_rent()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.price IS NOT NULL
     AND NEW.price < 100000
     AND NEW.listing_type = 'sale' THEN
    NEW.listing_type := 'rent';
  END IF;
  RETURN NEW;
END;
$$;

-- >= 100k → venda (autoritário) -------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_classify_high_value_as_sale()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.price IS NOT NULL
     AND NEW.price >= 100000
     AND NEW.listing_type = 'rent' THEN
    NEW.listing_type := 'sale';
  END IF;
  RETURN NEW;
END;
$$;
