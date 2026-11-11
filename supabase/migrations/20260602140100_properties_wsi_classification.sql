-- Denormaliza o WSI na tabela properties para consulta/ordenção simples (sem join).
-- A fonte canônica continua sendo property_wsi_scores (overall_score + details JSON);
-- estas colunas são cópias de conveniência escritas pela edge function calculate-wsi:
--   * wsi_cached_score / wsi_cached_at  → JÁ EXISTEM (migração 20260513000000), estavam
--     dormentes; passam a ser preenchidas a cada cálculo do WSI.
--   * wsi_classification                → NOVA: faixa textual (RARO/DIAMANTE/OURO/PRATA/
--     EM CURADORIA), redundante com o score mas conveniente para filtrar.
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS wsi_classification text;

-- Índice para ranquear/ordenar o estoque por WSI sem varrer property_wsi_scores.
CREATE INDEX IF NOT EXISTS idx_properties_wsi_cached_score
  ON public.properties (wsi_cached_score DESC NULLS LAST);
