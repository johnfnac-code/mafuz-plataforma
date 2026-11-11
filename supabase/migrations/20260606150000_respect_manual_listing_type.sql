-- ============================================================
-- Edição manual de finalidade (venda/aluguel) tem prioridade sobre as regras
-- automáticas por preço.
--
-- Contexto: as triggers auto_classify_low_value_as_rent (< 100k → rent) e
-- auto_classify_high_value_as_sale (>= 100k → sale) classificam imóveis por
-- preço. Mas o modal "Editar Imóvel" agora deixa o usuário escolher a
-- finalidade — e sem este ajuste a trigger sobrescreveria a escolha nos
-- limites (ex.: marcar um imóvel de R$ 1,5 mi como "Aluguel" voltaria a virar
-- "Venda" automaticamente).
--
-- Solução: quando o UPDATE altera explicitamente listing_type
-- (NEW.listing_type IS DISTINCT FROM OLD.listing_type), a regra por preço NÃO
-- intervém — respeita a decisão do usuário. As regras seguem valendo para
-- INSERTs (import/cadastro) e para updates que mexem só no preço.
--
-- Apenas recria as FUNÇÕES (CREATE OR REPLACE) — os triggers existentes já
-- apontam para elas, então não precisam ser recriados.
-- ============================================================

-- < 100k → aluguel (preserva escolha manual) ------------------------------
CREATE OR REPLACE FUNCTION public.auto_classify_low_value_as_rent()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Mudança explícita de finalidade pelo usuário → não sobrescreve.
  IF TG_OP = 'UPDATE' AND NEW.listing_type IS DISTINCT FROM OLD.listing_type THEN
    RETURN NEW;
  END IF;

  IF NEW.price IS NOT NULL
     AND NEW.price < 100000
     AND NEW.listing_type = 'sale' THEN
    NEW.listing_type := 'rent';
  END IF;
  RETURN NEW;
END;
$$;

-- >= 100k → venda (preserva escolha manual) -------------------------------
CREATE OR REPLACE FUNCTION public.auto_classify_high_value_as_sale()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Mudança explícita de finalidade pelo usuário → não sobrescreve.
  IF TG_OP = 'UPDATE' AND NEW.listing_type IS DISTINCT FROM OLD.listing_type THEN
    RETURN NEW;
  END IF;

  IF NEW.price IS NOT NULL
     AND NEW.price >= 100000
     AND NEW.listing_type = 'rent' THEN
    NEW.listing_type := 'sale';
  END IF;
  RETURN NEW;
END;
$$;
