-- ============================================================
-- Classifica todo imóvel com preço >= R$ 100.000 como Venda.
--
-- Regra-irmã (inversa) de 20260601100000_classify_sub_100k_as_rent.sql:
--   • preço  < 100.000  → 'rent'  (aluguel)   [migração anterior]
--   • preço >= 100.000  → 'sale'  (venda)      [esta migração]
-- Juntas cobrem toda a faixa de preço sem sobreposição nem lacuna
-- (o limite 100.000 fica na venda, complementando o "< 100000" do aluguel).
--
-- Por que só converte 'rent' → 'sale' (e NÃO mexe em 'season'/'launch'):
--   'launch' (lançamento na planta) e 'season' (temporada) são categorias
--   intencionais e quase sempre de alto valor. Convertê-las para 'sale'
--   destruiria a classificação de "Lançamento" do site. Então preservamos —
--   espelhando a migração anterior, que também só tocava no estado default.
--
-- Duas partes:
--   1) Backfill único: reclassifica os registros já existentes.
--   2) Trigger: mantém a regra em novos inserts / updates.
--
-- Interação com o trigger de aluguel: as duas regras atuam em faixas de preço
-- disjuntas (< 100k vs >= 100k), então nunca entram em conflito,
-- independentemente da ordem de disparo.
--
-- Para reverter: DROP do trigger + função; os dados podem ser reclassificados
-- manualmente conforme necessário.
-- ============================================================

-- 1) Backfill dos registros existentes ------------------------------------
UPDATE public.properties
SET listing_type = 'sale'
WHERE price >= 100000
  AND listing_type = 'rent';

-- 2) Trigger para manter a regra em inserts/updates -----------------------
CREATE OR REPLACE FUNCTION public.auto_classify_high_value_as_sale()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Só intervém em 'rent'. Preserva 'season' / 'launch' (categorias intencionais).
  IF NEW.price IS NOT NULL
     AND NEW.price >= 100000
     AND NEW.listing_type = 'rent' THEN
    NEW.listing_type := 'sale';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_classify_high_value_as_sale ON public.properties;
CREATE TRIGGER trg_auto_classify_high_value_as_sale
  BEFORE INSERT OR UPDATE OF price, listing_type ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_classify_high_value_as_sale();
