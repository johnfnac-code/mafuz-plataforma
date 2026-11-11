-- ============================================================
-- pipeline_stages — etapas (colunas) do funil de leads, configuráveis
-- por agência. Antes, as 8 etapas (Novo, Contatado … Fechou, Não Fechou)
-- eram fixas no código. Agora cada agência pode renomear, recolorir,
-- reordenar, adicionar e remover colunas — "modelado pelo próprio usuário".
--
-- O front-end usa um conjunto padrão (DEFAULT_STAGES) quando a agência
-- ainda não tem nenhuma linha aqui; ao customizar pela primeira vez, o
-- gerenciador materializa esse padrão e passa a persistir as alterações.
--
-- agency_leads.stage continua guardando a CHAVE (key) da etapa. Por isso
-- a key é estável: renomear o label não muda os leads; remover uma etapa
-- exige reatribuir os leads (tratado na UI).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.pipeline_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_user_id uuid NOT NULL,
  key text NOT NULL,
  label text NOT NULL,
  color text NOT NULL DEFAULT 'slate',
  sort_order integer NOT NULL DEFAULT 0,
  is_won boolean NOT NULL DEFAULT false,
  is_lost boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agency_user_id, key)
);

CREATE INDEX IF NOT EXISTS idx_pipeline_stages_agency
  ON public.pipeline_stages (agency_user_id, sort_order);

ALTER TABLE public.pipeline_stages ENABLE ROW LEVEL SECURITY;

-- Dono da agência: CRUD completo das próprias etapas.
DROP POLICY IF EXISTS "Agency manages own stages" ON public.pipeline_stages;
CREATE POLICY "Agency manages own stages"
  ON public.pipeline_stages
  FOR ALL
  USING (auth.uid() = agency_user_id)
  WITH CHECK (auth.uid() = agency_user_id);

-- Corretor: leitura das etapas da(s) agência(s) onde atua, para que o
-- BrokerPipeline e a aba "Leads Gerados" mostrem as mesmas colunas.
DROP POLICY IF EXISTS "Broker can view agency stages" ON public.pipeline_stages;
CREATE POLICY "Broker can view agency stages"
  ON public.pipeline_stages
  FOR SELECT
  USING (
    agency_user_id IN (
      SELECT agency_user_id FROM public.agency_brokers
      WHERE broker_user_id = auth.uid() AND status = 'active'
    )
  );

CREATE TRIGGER update_pipeline_stages_updated_at
  BEFORE UPDATE ON public.pipeline_stages
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
