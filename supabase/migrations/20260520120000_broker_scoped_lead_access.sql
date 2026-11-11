-- ============================================================
-- Broker-scoped access to agency_leads / agency_brokers / lead_audit_trail
--
-- Antes desta migration: as tabelas agency_leads, agency_brokers e
-- lead_audit_trail eram visíveis somente para o dono da agência
-- (auth.uid() = agency_user_id). Isso quebrava o fluxo do corretor:
-- a UI BrokerPipeline e a aba "Leads Gerados" filtravam por
-- assigned_broker_id no cliente, mas o RLS devolvia 0 linhas porque
-- o corretor não é o agency_user_id.
--
-- Esta migration adiciona policies adicionais (não substitui as
-- existentes) permitindo que o corretor:
--   * leia o próprio registro em agency_brokers (precisa para resolver
--     o id que será usado como filtro de assigned_broker_id);
--   * leia e atualize leads onde assigned_broker_id corresponde a
--     algum dos seus agency_brokers ativos;
--   * crie leads desde que sejam atribuídos a si mesmo e fiquem
--     vinculados à agência correta (agency_user_id deve bater com o
--     agency_user_id do registro agency_brokers escolhido);
--   * leia/grave a trilha de auditoria das suas próprias ações.
--
-- O dono da agência continua vendo / editando tudo via as policies
-- "Agency can ..." originais; aqui só adicionamos o caminho do corretor.
-- ============================================================

-- ----------------------------------------------------------------
-- agency_brokers: corretor enxerga o próprio vínculo
-- ----------------------------------------------------------------
DROP POLICY IF EXISTS "Broker can view own broker record" ON public.agency_brokers;
CREATE POLICY "Broker can view own broker record"
  ON public.agency_brokers
  FOR SELECT
  USING (auth.uid() = broker_user_id);

-- ----------------------------------------------------------------
-- agency_leads: corretor enxerga / edita leads atribuídos a ele
-- ----------------------------------------------------------------
DROP POLICY IF EXISTS "Broker can view assigned leads" ON public.agency_leads;
CREATE POLICY "Broker can view assigned leads"
  ON public.agency_leads
  FOR SELECT
  USING (
    assigned_broker_id IN (
      SELECT id FROM public.agency_brokers
      WHERE broker_user_id = auth.uid() AND status = 'active'
    )
  );

DROP POLICY IF EXISTS "Broker can update assigned leads" ON public.agency_leads;
CREATE POLICY "Broker can update assigned leads"
  ON public.agency_leads
  FOR UPDATE
  USING (
    assigned_broker_id IN (
      SELECT id FROM public.agency_brokers
      WHERE broker_user_id = auth.uid() AND status = 'active'
    )
  )
  WITH CHECK (
    assigned_broker_id IN (
      SELECT id FROM public.agency_brokers
      WHERE broker_user_id = auth.uid() AND status = 'active'
    )
  );

-- Corretor pode criar lead próprio (atribuído a si mesmo), desde que
-- agency_user_id bata com o agency_user_id do seu registro agency_brokers.
-- Isso impede que um corretor crie leads em uma agência onde não atua.
DROP POLICY IF EXISTS "Broker can insert own assigned leads" ON public.agency_leads;
CREATE POLICY "Broker can insert own assigned leads"
  ON public.agency_leads
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agency_brokers ab
      WHERE ab.id = agency_leads.assigned_broker_id
        AND ab.broker_user_id = auth.uid()
        AND ab.status = 'active'
        AND ab.agency_user_id = agency_leads.agency_user_id
    )
  );

-- ----------------------------------------------------------------
-- lead_audit_trail: corretor lê / grava auditoria das próprias ações
-- ----------------------------------------------------------------
DROP POLICY IF EXISTS "Broker can view own audit entries" ON public.lead_audit_trail;
CREATE POLICY "Broker can view own audit entries"
  ON public.lead_audit_trail
  FOR SELECT
  USING (
    performed_by = auth.uid()
    OR lead_id IN (
      SELECT id FROM public.agency_leads
      WHERE assigned_broker_id IN (
        SELECT id FROM public.agency_brokers
        WHERE broker_user_id = auth.uid() AND status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS "Broker can insert own audit entries" ON public.lead_audit_trail;
CREATE POLICY "Broker can insert own audit entries"
  ON public.lead_audit_trail
  FOR INSERT
  WITH CHECK (
    performed_by = auth.uid()
    AND lead_id IN (
      SELECT id FROM public.agency_leads
      WHERE assigned_broker_id IN (
        SELECT id FROM public.agency_brokers
        WHERE broker_user_id = auth.uid() AND status = 'active'
      )
    )
  );
