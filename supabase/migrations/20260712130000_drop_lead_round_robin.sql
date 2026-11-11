-- ============================================================
-- Remove o round-robin automático de leads.
--
-- Motivo: auto_assign_lead_to_broker() (20260430154557) rodava em TODO
-- insert em agency_leads e, quando assigned_broker_id vinha nulo, sorteava
-- um corretor da imobiliária. Isso corrompia a atribuição direta:
--
--   assigned_broker_id é FK para agency_brokers, ou seja, só existe para
--   corretor COM vínculo de imobiliária. O corretor autônomo — caso central
--   do modelo liberal da vitrine — nunca preenche essa coluna. Então o lead
--   dele entrava com assigned_broker_id NULL, o trigger não fazia o
--   curto-circuito (`IF NEW.assigned_broker_id IS NOT NULL THEN RETURN NEW`)
--   e sorteava um corretor aleatório da MAFUZ. Resultado: o lead ficava com
--   DOIS donos — o corretor escolhido (vitrine_broker_user_id) e um terceiro
--   sorteado (assigned_broker_id).
--
-- A distribuição automática não tem mais utilidade no sistema: o lead agora
-- nasce sempre com um dono explícito (vitrine, link do corretor, ou criação
-- manual pela agência).
-- ============================================================

DROP TRIGGER IF EXISTS auto_assign_lead_trigger ON public.agency_leads;
DROP FUNCTION IF EXISTS public.auto_assign_lead_to_broker();

-- next_broker_round_robin() e redistribute_unassigned_leads() ficam de pé:
-- a segunda depende da primeira e é uma ferramenta MANUAL de admin (nenhum
-- código a chama hoje). Sem o trigger, nenhuma das duas roda sozinha.

-- ------------------------------------------------------------
-- Correção dos dados já corrompidos pelo trigger.
--
-- Alvo estrito: leads de vitrine cujo assigned_broker_id aponta para um
-- corretor DIFERENTE do que o comprador escolheu no card. Só isso pode ter
-- vindo do sorteio — quando o corretor da vitrine é membro da agência, a RPC
-- create_vitrine_lead preenche assigned_broker_id com o registro DELE, e aí
-- as duas colunas concordam e a linha não é tocada.
-- ------------------------------------------------------------
UPDATE public.agency_leads AS l
   SET assigned_broker_id = NULL
 WHERE l.source = 'vitrine'
   AND l.vitrine_broker_user_id IS NOT NULL
   AND l.assigned_broker_id IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.agency_brokers ab
      WHERE ab.id = l.assigned_broker_id
        AND ab.broker_user_id = l.vitrine_broker_user_id
   );
