-- ============================================================
-- Adiciona cep + condo_name em `public.properties`
--
-- Contexto: a resposta da Imoview API (`Imovel/RetornarImoveisDisponiveis`)
-- já inclui `cep` e `nomecondominio` em cada item, mas o sync atual
-- (supabase/functions/imoview-sync/index.ts) descarta os dois e só
-- aproveita `endereco`. Como a Imoview raramente devolve o `numero` no
-- endpoint de listagem, sobramos com strings tipo "Av. Otacílio Negrão"
-- que o Google geocodifica como APPROXIMATE (centroide de bairro) —
-- causa dos pins empilhados.
--
-- CEP brasileiro tem precisão de quadra (~50-200m em área urbana).
-- Nome do condomínio é POI no Google Maps Places — geocodifica direto
-- na entrada do prédio quando reconhecido.
--
-- Schema:
--   cep        — texto livre (Google aceita "30320-540" ou "30320540")
--   condo_name — nome comercial do condomínio (ex.: "Edifício Mafuz")
-- Ambos opcionais (nem todo imóvel tem condomínio nomeado).
-- ============================================================

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS cep text,
  ADD COLUMN IF NOT EXISTS condo_name text;

COMMENT ON COLUMN public.properties.cep IS
  'CEP do imóvel, vindo da Imoview (campo `cep`). Usado no geocoding para sair de APPROXIMATE.';

COMMENT ON COLUMN public.properties.condo_name IS
  'Nome comercial do condomínio, vindo da Imoview (campo `nomecondominio`). Quando preenchido, o geocoding o usa como POI — Google costuma cravar a entrada do prédio (ROOFTOP).';
