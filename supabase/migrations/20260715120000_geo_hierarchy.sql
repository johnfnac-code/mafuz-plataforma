-- ============================================================
-- Hierarquia geográfica canônica: cidade › região › bairro
--
-- Contexto: `public.properties` guarda apenas `neighborhood` (texto livre) e
-- `city`. Não existe conceito de "região" (regional administrativa) no sistema.
-- A feature de auditoria de acessos & recomendação precisa consolidar acessos
-- nos TRÊS níveis, então esta tabela é a fonte de verdade que resolve
-- bairro → (região, cidade).
--
-- Uso:
--   * o RPC `track_property_access` (migration seguinte) resolve a região na
--     ESCRITA do evento e grava um snapshot imutável dos 3 níveis;
--   * o ETL de rollup lê o snapshot — nunca faz JOIN com esta tabela em runtime.
--
-- Chave: `neighborhood_key` = lower(btrim(neighborhood)). Normalização apenas
-- por caixa/espaços (sem unaccent — a extensão vive no schema `extensions`, fora
-- do search_path de funções SECURITY DEFINER; ver nota em broker_referral_links).
-- Fontes que gravam bairro (Imoview + cadastro manual) já mantêm acentuação
-- consistente, então lower(btrim) casa na prática.
--
-- O mapa estático abaixo cobre os bairros de alto padrão de BH/Nova Lima. O
-- long tail é auto-populado pelo backfill (região 'outras') e pode ser refinado
-- depois por um admin — nenhum evento é perdido por falta de mapeamento.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.geo_hierarchy (
  neighborhood_key   text PRIMARY KEY,          -- lower(btrim(neighborhood))
  neighborhood_label text NOT NULL,             -- rótulo de exibição
  region_slug        text NOT NULL,             -- 'centro-sul','pampulha','oeste','nova-lima'...
  region_label       text NOT NULL,
  city               text NOT NULL,             -- casa com properties.city
  city_slug          text NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_geo_hierarchy_region ON public.geo_hierarchy(region_slug);
CREATE INDEX IF NOT EXISTS idx_geo_hierarchy_city   ON public.geo_hierarchy(city_slug);

ALTER TABLE public.geo_hierarchy ENABLE ROW LEVEL SECURITY;

-- Dado de referência: leitura pública (como property_images). Escrita só por
-- migration/service_role (nenhuma policy de INSERT/UPDATE para clientes).
DROP POLICY IF EXISTS "Anyone can read geo hierarchy" ON public.geo_hierarchy;
CREATE POLICY "Anyone can read geo hierarchy"
  ON public.geo_hierarchy FOR SELECT
  USING (true);

-- ------------------------------------------------------------
-- Seed estático (idempotente). Regionais administrativas de Belo Horizonte
-- + condomínios/bairros de Nova Lima tratados como região própria 'nova-lima'.
-- ------------------------------------------------------------
INSERT INTO public.geo_hierarchy (neighborhood_key, neighborhood_label, region_slug, region_label, city, city_slug) VALUES
  -- Centro-Sul (BH)
  ('savassi',              'Savassi',              'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('funcionários',         'Funcionários',         'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('funcionarios',         'Funcionários',         'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('lourdes',              'Lourdes',              'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('santo agostinho',      'Santo Agostinho',      'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('belvedere',            'Belvedere',            'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('mangabeiras',          'Mangabeiras',          'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('jardim mangabeiras',   'Jardim Mangabeiras',   'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('sion',                 'Sion',                 'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('anchieta',             'Anchieta',             'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('serra',                'Serra',                'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('são pedro',            'São Pedro',            'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('sao pedro',            'São Pedro',            'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('cidade jardim',        'Cidade Jardim',        'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('cruzeiro',             'Cruzeiro',             'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('carmo',                'Carmo',                'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('santo antônio',        'Santo Antônio',        'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('santo antonio',        'Santo Antônio',        'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('centro',               'Centro',               'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('barro preto',          'Barro Preto',          'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('boa viagem',           'Boa Viagem',           'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('vila paris',           'Vila Paris',           'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('luxemburgo',           'Luxemburgo',           'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('coração de jesus',     'Coração de Jesus',     'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('são bento',            'São Bento',            'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  ('sao bento',            'São Bento',            'centro-sul', 'Centro-Sul', 'Belo Horizonte', 'belo-horizonte'),
  -- Oeste (BH)
  ('buritis',              'Buritis',              'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  ('estoril',              'Estoril',              'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  ('gutierrez',            'Gutierrez',            'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  ('prado',                'Prado',                'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  ('grajaú',               'Grajaú',               'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  ('grajau',               'Grajaú',               'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  ('nova suíça',           'Nova Suíça',           'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  ('nova suica',           'Nova Suíça',           'oeste',      'Oeste',      'Belo Horizonte', 'belo-horizonte'),
  -- Pampulha (BH)
  ('pampulha',             'Pampulha',             'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('bandeirantes',         'Bandeirantes',         'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('ouro preto',           'Ouro Preto',           'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('castelo',              'Castelo',              'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('são luiz',             'São Luiz',             'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('sao luiz',             'São Luiz',             'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('dona clara',           'Dona Clara',           'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('santa amélia',         'Santa Amélia',         'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  ('santa amelia',         'Santa Amélia',         'pampulha',   'Pampulha',   'Belo Horizonte', 'belo-horizonte'),
  -- Nova Lima (cidade vizinha) — região própria
  ('vila da serra',                  'Vila da Serra',                  'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima'),
  ('vale dos cristais',              'Vale dos Cristais',              'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima'),
  ('vale do sereno',                 'Vale do Sereno',                 'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima'),
  ('vila del rey',                   'Vila Del Rey',                   'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima'),
  ('jardim canadá',                  'Jardim Canadá',                  'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima'),
  ('jardim canada',                  'Jardim Canadá',                  'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima'),
  ('alphaville',                     'Alphaville',                     'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima'),
  ('alphaville lagoa dos ingleses',  'Alphaville Lagoa dos Ingleses',  'nova-lima', 'Nova Lima', 'Nova Lima', 'nova-lima')
ON CONFLICT (neighborhood_key) DO UPDATE
  SET neighborhood_label = EXCLUDED.neighborhood_label,
      region_slug        = EXCLUDED.region_slug,
      region_label       = EXCLUDED.region_label,
      city               = EXCLUDED.city,
      city_slug          = EXCLUDED.city_slug,
      updated_at         = now();

-- ------------------------------------------------------------
-- Backfill do long tail: todo bairro distinto já existente em `properties` que
-- ainda não está mapeado entra como região 'outras', preservando a cidade real.
-- Idempotente (ON CONFLICT DO NOTHING) — o seed estático acima tem prioridade.
-- ------------------------------------------------------------
INSERT INTO public.geo_hierarchy (neighborhood_key, neighborhood_label, region_slug, region_label, city, city_slug)
SELECT DISTINCT
  lower(btrim(p.neighborhood)),
  btrim(p.neighborhood),
  'outras',
  'Outras regiões',
  COALESCE(NULLIF(btrim(p.city), ''), 'Belo Horizonte'),
  lower(regexp_replace(btrim(COALESCE(NULLIF(p.city, ''), 'Belo Horizonte')), '\s+', '-', 'g'))
FROM public.properties p
WHERE btrim(COALESCE(p.neighborhood, '')) <> ''
ON CONFLICT (neighborhood_key) DO NOTHING;

-- ------------------------------------------------------------
-- Helper de resolução. Devolve os 3 níveis para um bairro qualquer, caindo em
-- 'outras' / cidade informada quando não há mapeamento. Usado pelo RPC de
-- tracking. STABLE + SECURITY DEFINER para enxergar a tabela sob qualquer papel.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.geo_resolve(
  p_neighborhood text,
  p_city         text DEFAULT NULL
)
RETURNS TABLE (neighborhood_label text, region_slug text, region_label text, city text, city_slug text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := lower(btrim(COALESCE(p_neighborhood, '')));
BEGIN
  RETURN QUERY
    SELECT g.neighborhood_label, g.region_slug, g.region_label, g.city, g.city_slug
      FROM public.geo_hierarchy g
     WHERE g.neighborhood_key = v_key
     LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      NULLIF(btrim(COALESCE(p_neighborhood, '')), ''),
      'outras'::text,
      'Outras regiões'::text,
      COALESCE(NULLIF(btrim(p_city), ''), 'Belo Horizonte'),
      lower(regexp_replace(btrim(COALESCE(NULLIF(p_city, ''), 'Belo Horizonte')), '\s+', '-', 'g'));
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.geo_resolve(text, text) TO anon, authenticated;
