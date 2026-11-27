-- MAFUZ 2.11 · Busca semântica da carteira (Gabi IA do site)
--
-- Cada imóvel publicado ganha um vetor (OpenAI text-embedding-3-small, 256
-- dimensões) feito a partir de tipo, finalidade, bairro, condomínio, medidas,
-- diferenciais, título e descrição. A Gabi transforma o pedido do cliente em
-- vetor e pergunta ao banco quais imóveis têm o significado mais próximo:
-- "cara de fazenda perto de BH", "pé-direito alto", "vista para a mata".
--
-- A função indexar-imoveis cria e atualiza os vetores (só o que mudou) e roda
-- sozinha a cada 20 minutos. A busca cobre a carteira inteira.

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.property_search_index (
  property_id    uuid PRIMARY KEY REFERENCES public.properties(id) ON DELETE CASCADE,
  conteudo       text NOT NULL,
  conteudo_hash  text NOT NULL,
  embedding      extensions.vector(256) NOT NULL,
  modelo         text NOT NULL DEFAULT 'text-embedding-3-small',
  atualizado_em  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.property_search_index ENABLE ROW LEVEL SECURITY;
-- Sem políticas: só a função de indexação (service role) e as funções abaixo leem e escrevem.

CREATE INDEX IF NOT EXISTS idx_property_search_embedding
  ON public.property_search_index USING hnsw (embedding extensions.vector_cosine_ops);

-- Imóveis publicados mais parecidos com o vetor do pedido.
-- O vetor chega como texto "[0.1,0.2,...]" (é o que o PostgREST repassa sem atrito).
CREATE OR REPLACE FUNCTION public.mafuz_busca_semantica(_embedding text, _limite integer DEFAULT 300)
RETURNS TABLE (property_id uuid, similaridade real)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
  SELECT i.property_id, (1 - (i.embedding <=> _embedding::extensions.vector))::real AS similaridade
    FROM public.property_search_index i
    JOIN public.properties p ON p.id = i.property_id AND p.status = 'published'
   ORDER BY i.embedding <=> _embedding::extensions.vector
   LIMIT least(greatest(coalesce(_limite, 300), 1), 600);
$$;
REVOKE ALL ON FUNCTION public.mafuz_busca_semantica(text, integer) FROM PUBLIC;
-- Devolve só id e semelhança de imóveis já publicados (dados públicos do site).
GRANT EXECUTE ON FUNCTION public.mafuz_busca_semantica(text, integer) TO anon, authenticated, service_role;

-- Situação do índice (para o painel e para a conferência da publicação).
CREATE OR REPLACE FUNCTION public.mafuz_busca_semantica_status()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'publicados', (SELECT count(*) FROM public.properties WHERE status = 'published'),
    'indexados', (SELECT count(*) FROM public.property_search_index i JOIN public.properties p ON p.id = i.property_id AND p.status = 'published'),
    'ultima_atualizacao', (SELECT max(atualizado_em) FROM public.property_search_index)
  );
$$;
REVOKE ALL ON FUNCTION public.mafuz_busca_semantica_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_busca_semantica_status() TO authenticated, service_role;

-- Rotina: indexa o que entrou ou mudou, a cada 20 minutos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mafuz-indexar-busca') THEN
      PERFORM cron.unschedule('mafuz-indexar-busca');
    END IF;
    PERFORM cron.schedule('mafuz-indexar-busca', '*/20 * * * *',
      $job$ SELECT public.mafuz_chamar_funcao('indexar-imoveis', jsonb_build_object('limite', 600, 'triggered_by', 'cron-20min')); $job$);
  END IF;
END $$;
