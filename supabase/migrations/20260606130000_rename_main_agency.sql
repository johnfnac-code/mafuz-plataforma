-- ============================================================================
-- Renomeia a agência principal (dona dos imóveis importados do Imoview) para o
-- nome correto da marca.
--
-- Contexto: o imoview-sync grava TODOS os imóveis importados sob um único
-- user_id — a agência canônica retornada por mafuz_main_agency_id(). Como o
-- bloco "Anunciado por" da tela do imóvel resolve o anunciante via
-- properties.user_id → agency_profiles, todos os imóveis exibiam o company_name
-- dessa conta (que estava como "Imobiliária Premium").
--
-- Esta migração ajusta o company_name dessa conta. SECURITY DEFINER da função
-- mafuz_main_agency_id() identifica a linha certa; a trigger-guarda de aprovação
-- não bloqueia company_name (só congela os campos de approval_*).
-- ============================================================================
UPDATE public.agency_profiles
   SET company_name = 'Mafuz Imóveis de Luxo'
 WHERE user_id = public.mafuz_main_agency_id();
