-- ============================================================================
-- Captador da vitrine = quem ANUNCIOU o imóvel, não o dono no banco
-- Ver docs/vitrine-corretores-spec.md §1 (revisão do modelo do captador)
--
-- Problema: a spec definia captador = properties.user_id "se for corretor".
-- Mas na base real quase todos os imóveis pertencem à agência (MAFUZ), e o
-- corretor que efetivamente CAPTOU o imóvel não é o dono no banco. Ex.: Thais
-- (corretora MAFUZ) capta um imóvel cujo user_id é a conta da agência.
--
-- Solução: listing_broker_id registra o corretor captador, independente de quem
-- é o dono. A vitrine resolve o captador por este campo (fallback: user_id se
-- for corretor). Quando o captador pertence a uma imobiliária, uma vaga de
-- agência é auto-preenchida com ela (cascade computado na leitura).
-- ============================================================================

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS listing_broker_id uuid;

COMMENT ON COLUMN public.properties.listing_broker_id IS
  'Corretor que captou/anunciou o imóvel (captador da vitrine, posição 0). Independe de properties.user_id (que pode ser a agência). Null => cai no fallback (user_id se for corretor).';

CREATE INDEX IF NOT EXISTS idx_properties_listing_broker
  ON public.properties(listing_broker_id) WHERE listing_broker_id IS NOT NULL;
