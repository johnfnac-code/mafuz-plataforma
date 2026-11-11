-- ============================================================================
-- Leitura pública (anon) de perfis de imobiliária/corretor para a página
-- pública da imobiliária (/imobiliaria/:id) e o bloco "Anunciado por" na
-- tela de detalhes do imóvel.
--
-- Contexto: até aqui agency_profiles / broker_profiles / agency_brokers eram
-- legíveis apenas pelo dono (auth.uid() = user_id) ou pelo super admin. Como a
-- vitrine do imóvel e a página da imobiliária são públicas (visitante sem
-- login), o site precisa ler esses dados de forma anônima.
--
-- Privacidade: a exposição é restrita ao que já é público por natureza —
--   • agency_profiles: somente agências APROVADAS (approval_status = 'approved')
--   • broker_profiles: somente corretores APROVADOS (approval_status = 'approved')
--   • agency_brokers : somente vínculos ATIVOS (status = 'active')
-- As policies de dono/super admin continuam valendo (policies permissivas são
-- combinadas com OR), então isto apenas ADICIONA o acesso de leitura público.
-- ============================================================================

-- "Sobre a corretora" — texto livre exibido na página pública. Opcional;
-- quando vazio, o front mostra um resumo gerado a partir dos demais campos.
ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS about text;

-- ----------------------------------------------------------------------------
-- Policies de leitura pública
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view approved agency profiles" ON public.agency_profiles;
CREATE POLICY "Public can view approved agency profiles"
  ON public.agency_profiles
  FOR SELECT
  USING (approval_status = 'approved');

DROP POLICY IF EXISTS "Public can view approved broker profiles" ON public.broker_profiles;
CREATE POLICY "Public can view approved broker profiles"
  ON public.broker_profiles
  FOR SELECT
  USING (approval_status = 'approved');

DROP POLICY IF EXISTS "Public can view active agency brokers" ON public.agency_brokers;
CREATE POLICY "Public can view active agency brokers"
  ON public.agency_brokers
  FOR SELECT
  USING (status = 'active');
