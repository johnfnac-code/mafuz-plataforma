-- Etapa do atendimento do Imoview, calculada a partir do que ele já tem:
-- negócio > proposta > visita > situação. Coluna gerada (o painel filtra e
-- agrupa sem baixar o atendimento inteiro).
CREATE OR REPLACE FUNCTION public.mafuz_etapa_imoview(_dados jsonb, _situacao text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN jsonb_typeof(_dados -> 'imoveisnegocio') = 'array' AND jsonb_array_length(_dados -> 'imoveisnegocio') > 0 THEN 'Negócio'
    WHEN _situacao ILIKE 'neg%cio realizado%' THEN 'Negócio'
    WHEN jsonb_typeof(_dados -> 'imoveisproposta') = 'array' AND jsonb_array_length(_dados -> 'imoveisproposta') > 0 THEN 'Proposta'
    WHEN jsonb_typeof(_dados -> 'imoveisvisita') = 'array' AND jsonb_array_length(_dados -> 'imoveisvisita') > 0 THEN 'Visita'
    WHEN _situacao ILIKE 'descartado%' THEN 'Descartado'
    ELSE 'Atendimento'
  END;
$$;

ALTER TABLE public.imoview_atendimentos
  ADD COLUMN IF NOT EXISTS etapa text GENERATED ALWAYS AS (public.mafuz_etapa_imoview(dados, situacao)) STORED;
CREATE INDEX IF NOT EXISTS imoview_atend_etapa_idx ON public.imoview_atendimentos (etapa);
