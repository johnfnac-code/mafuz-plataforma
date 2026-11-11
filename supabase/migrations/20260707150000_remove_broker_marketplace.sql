-- ============================================================================
-- Remoção da feature antiga "Marketplace de Corretores"
--
-- Substituída pela Vitrine de Corretores + Créditos. O fluxo de candidatura de
-- corretores a vender um imóvel passa a acontecer pela vitrine (captador,
-- agência e ocupação por crédito), tornando redundantes:
--   • tabela broker_property_matches (candidatura/aprovação por imóvel)
--   • colunas de marketplace em properties (open_to_brokers, comissão, etc.)
--   • trigger de auto-distribuição e de notificação de candidatura
--
-- Frontend correspondente (OpenToBrokersPanel, BrokerOpenOpportunities,
-- OwnerBrokerApplications, BrokerPropertyMatches, abas Candidaturas/Oportunidades
-- e o botão "Quero vender") já foi removido.
--
-- ATENÇÃO: destrutivo e irreversível. Remove os dados de broker_property_matches
-- (eram ~7 linhas de teste) e as 5 colunas de marketplace de properties.
-- ============================================================================

-- 1. Triggers + funções do fluxo antigo -----------------------------------------
DROP TRIGGER IF EXISTS trg_auto_distribute_property ON public.properties;
DROP FUNCTION IF EXISTS public.auto_distribute_property_to_brokers() CASCADE;

DROP TRIGGER IF EXISTS trg_notify_owner_application ON public.broker_property_matches;
DROP FUNCTION IF EXISTS public.notify_owner_on_broker_application() CASCADE;

-- 2. Tabela de candidaturas (leva junto suas policies e índices) -----------------
DROP TABLE IF EXISTS public.broker_property_matches CASCADE;

-- 3. Colunas de marketplace em properties (o índice parcial em open_to_brokers
--    é removido automaticamente junto com a coluna) -----------------------------
ALTER TABLE public.properties
  DROP COLUMN IF EXISTS open_to_brokers,
  DROP COLUMN IF EXISTS min_broker_rating,
  DROP COLUMN IF EXISTS commission_offered_pct,
  DROP COLUMN IF EXISTS allowed_regions,
  DROP COLUMN IF EXISTS marketplace_notes;
