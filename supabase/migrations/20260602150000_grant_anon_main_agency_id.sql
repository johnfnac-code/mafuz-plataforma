-- ============================================================================
-- Permite que visitantes anônimos resolvam a agência principal em runtime.
--
-- As capturas públicas de lead (FindIn24hCard, FindIn24hPage, LeadCaptureForm)
-- direcionam leads para a agência canônica. Até aqui o id estava hardcoded no
-- front com o valor ANTIGO (0c26adf0-…, usuário fantasma sem login), divergindo
-- do valor real configurado em app_settings (199f6250-…). Concedendo EXECUTE em
-- mafuz_main_agency_id() para anon, o front passa a ler o id canônico em vez de
-- repetir uma constante que sai de sincronia a cada troca de admin.
--
-- O id da agência principal não é segredo (é só o destinatário dos leads), então
-- expor a função à role anon é seguro.
-- ============================================================================

GRANT EXECUTE ON FUNCTION public.mafuz_main_agency_id() TO anon;
