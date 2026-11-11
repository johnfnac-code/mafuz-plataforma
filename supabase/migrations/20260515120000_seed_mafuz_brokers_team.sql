-- Seed: equipe oficial White Stone / MAFUZ na tabela agency_brokers.
-- Espelha os 9 corretores que hoje só vivem na array estática MAFUZ_BROKERS_TEAM
-- (vistos via Painel de Controle → Imoview → Corretores). Após este seed eles
-- aparecem também na aba "Corretores" do dashboard da agência (AgencyBrokerManagement)
-- e ficam disponíveis para atribuição de leads, distribuição inteligente, etc.
--
-- broker_user_id fica NULL — o vínculo com a auth account acontece depois,
-- quando cada corretor criar conta própria (o trigger auto_link_broker_to_mafuz
-- preenche broker_user_id se o e-mail bater).
--
-- Idempotente: usa NOT EXISTS por (agency_user_id, lower(broker_email)).

INSERT INTO public.agency_brokers (
  agency_user_id, broker_name, broker_email, broker_phone, creci, status
)
SELECT
  m.mafuz_id,
  t.broker_name,
  t.broker_email,
  t.broker_phone,
  t.creci,
  'active'
FROM (
  VALUES
    ('Thais Rodrigues Freire',           'thais@mafuz.com.br',          '(31) 98809-3993', NULL),
    ('Mariana Alen Vinhal',              'marianasvinhal@gmail.com',    '(31) 98223-6596', NULL),
    ('Mardoqueu Guimarães',              'mardoqueucampos@outlook.com', '(31) 98565-9383', NULL),
    ('Marcella Pinho',                   'marcella@mafuz.com.br',       '(31) 98909-7232', NULL),
    ('Jamércio Eduardo Santos',          'jamercio.adv@hotmail.com',    '(31) 99733-3277', 'MGF0016174'),
    ('Gislene Aparecida Rezende Gomes',  'gisargomes@yahoo.com.br',     '(31) 98830-4418', NULL),
    ('Cátia Mota',                       'catiacruzmota@hotmail.com',   '(31) 99954-9025', NULL),
    ('Amanda Magali Silva',              'amanda_magali@hotmail.com',   '(31) 99369-3333', NULL),
    ('Janaina Mageste Pereira',          'janaina@mafuz.com.br',        '(31) 97363-2344', NULL)
) AS t(broker_name, broker_email, broker_phone, creci)
CROSS JOIN LATERAL (SELECT public.mafuz_main_agency_id() AS mafuz_id) m
WHERE NOT EXISTS (
  SELECT 1
  FROM public.agency_brokers ab
  WHERE ab.agency_user_id = m.mafuz_id
    AND lower(ab.broker_email) = lower(t.broker_email)
);
