-- ============================================================================
-- Super admin pode atualizar qualquer imóvel
--
-- Até aqui properties só tinha UPDATE "Users can update own properties"
-- (auth.uid() = user_id) — o dono exato. Isso impede o super admin (White Stone)
-- de gerenciar imóveis de agências, inclusive de definir o corretor CAPTADOR da
-- vitrine (properties.listing_broker_id) em imóveis cujo dono é a conta da
-- agência ou que vieram de importação (Imoview).
--
-- Policies permissivas são combinadas com OR — isto apenas ADICIONA o acesso do
-- super admin; a policy de dono continua valendo.
-- ============================================================================

DROP POLICY IF EXISTS "Super admin can update any property" ON public.properties;
CREATE POLICY "Super admin can update any property"
  ON public.properties
  FOR UPDATE
  USING (public.is_super_admin(auth.uid()));
