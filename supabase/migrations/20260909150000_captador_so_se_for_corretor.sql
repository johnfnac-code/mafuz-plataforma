-- ============================================================================
-- listing_broker_id: captador é corretor, não "quem anunciou"
--
-- /anunciar gravava `listing_broker_id = user.id` sempre, com a intenção de que
-- "o corretor que cadastra o próprio imóvel já é o captador dele". Só que a
-- página não é exclusiva de corretor — ela só exige login, e quem mais anuncia
-- é o próprio dono do imóvel. Resultado, para todo anúncio de proprietário
-- particular:
--
--   1. O painel exibia o dono como "Corretor responsável" pelo próprio imóvel.
--   2. Pior: o imóvel nunca entrava no pool de captação. list_capture_pool
--      (20260808120000) exige `listing_broker_id IS NULL`, então nenhum corretor
--      chegou a ver esses imóveis — o pool nasceu vazio e ninguém notou, porque
--      "vazio" é um estado plausível para um pool novo.
--
-- O front já não grava mais isso (ListPropertyPage checa a role antes). Aqui
-- limpa-se o passivo: aponta para si mesmo E não é corretor ⇒ não tem captador.
--
-- Só mexe em linha onde o apontado é o próprio dono. Captador definido pela
-- agência, reivindicado no pool ou escolhido pelo dono (PropertyBrokerAssign)
-- fica intacto, mesmo que o corretor ainda esteja aguardando aprovação.
-- ============================================================================

UPDATE public.properties p
   SET listing_broker_id = NULL
 WHERE p.listing_broker_id = p.user_id
   AND NOT EXISTS (
     SELECT 1 FROM public.broker_profiles b WHERE b.user_id = p.user_id
   );
