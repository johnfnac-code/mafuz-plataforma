-- Adiciona identificador externo em agency_leads para suportar UPSERT
-- idempotente vindo de fontes externas (Imoview Atendimento, futuramente
-- Google Lead Forms, Meta Lead Ads, etc.).
--
-- Sem este par (external_source, external_id), cada execução do cron
-- imoview-leads-sync criaria leads duplicados a cada 10min.

ALTER TABLE public.agency_leads
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_id    text;

-- Unique constraint parcial: só aplica quando ambos os campos estão presentes.
-- Permite leads internos (criados pela UI) sem external_id.
CREATE UNIQUE INDEX IF NOT EXISTS agency_leads_external_uniq
  ON public.agency_leads (external_source, external_id)
  WHERE external_source IS NOT NULL AND external_id IS NOT NULL;

COMMENT ON COLUMN public.agency_leads.external_source IS
  'Origem externa (ex: imoview, meta-leadads). NULL para leads criados na UI.';
COMMENT ON COLUMN public.agency_leads.external_id IS
  'ID original na fonte externa (ex: código do atendimento Imoview).';
