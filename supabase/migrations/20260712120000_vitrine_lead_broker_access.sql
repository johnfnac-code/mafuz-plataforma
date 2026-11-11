-- ============================================================
-- Vitrine: o corretor escolhido no card enxerga o próprio lead
-- mesmo sem vínculo com imobiliária.
--
-- Contexto: create_vitrine_lead (20260706120000) grava SEMPRE
-- vitrine_broker_user_id com o corretor do card, mas só preenche
-- assigned_broker_id quando esse corretor é membro ativo da agência
-- principal (agency_brokers). Toda a leitura de leads — a RLS de
-- 20260520120000 e as queries do painel — se apoiava exclusivamente em
-- assigned_broker_id.
--
-- Resultado: o corretor autônomo, que é justamente o caso central do
-- modelo liberal da vitrine (§1 da spec: "qualquer corretor cadastrado"
-- ocupa vaga e recebe o contato do comprador), recebia o lead no banco
-- mas nunca conseguia lê-lo — nem no Pipeline nem em "Leads Gerados".
--
-- Esta migration dá a vitrine_broker_user_id o mesmo poder de escopo que
-- assigned_broker_id já tinha, sem exigir linha em agency_brokers. São
-- policies ADICIONAIS (permissivas, portanto OR com as existentes): quem
-- já tem vínculo com a agência não muda de comportamento, e o dono da
-- agência segue vendo tudo pelas policies "Agency can ...".
-- ============================================================

-- ----------------------------------------------------------------
-- agency_leads: corretor lê / edita os leads da vitrine que são dele
-- ----------------------------------------------------------------
DROP POLICY IF EXISTS "Broker can view vitrine leads" ON public.agency_leads;
CREATE POLICY "Broker can view vitrine leads"
  ON public.agency_leads
  FOR SELECT
  USING (vitrine_broker_user_id = auth.uid());

-- WITH CHECK idêntico ao USING: o corretor pode mover o lead de etapa,
-- anotar, etc., mas não pode reatribuir o lead para outra pessoa (a linha
-- deixaria de satisfazer a policy).
DROP POLICY IF EXISTS "Broker can update vitrine leads" ON public.agency_leads;
CREATE POLICY "Broker can update vitrine leads"
  ON public.agency_leads
  FOR UPDATE
  USING (vitrine_broker_user_id = auth.uid())
  WITH CHECK (vitrine_broker_user_id = auth.uid());

-- ----------------------------------------------------------------
-- lead_audit_trail: a trilha dos leads da vitrine acompanha o mesmo escopo.
-- Sem isto, arrastar o lead no pipeline grava a etapa mas perde a auditoria.
-- ----------------------------------------------------------------
DROP POLICY IF EXISTS "Broker can view vitrine audit entries" ON public.lead_audit_trail;
CREATE POLICY "Broker can view vitrine audit entries"
  ON public.lead_audit_trail
  FOR SELECT
  USING (
    lead_id IN (
      SELECT id FROM public.agency_leads
      WHERE vitrine_broker_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Broker can insert vitrine audit entries" ON public.lead_audit_trail;
CREATE POLICY "Broker can insert vitrine audit entries"
  ON public.lead_audit_trail
  FOR INSERT
  WITH CHECK (
    performed_by = auth.uid()
    AND lead_id IN (
      SELECT id FROM public.agency_leads
      WHERE vitrine_broker_user_id = auth.uid()
    )
  );
