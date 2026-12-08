-- ============================================================================
-- MAFUZ · espelho do Imoview no painel (08/12/2026)
--
-- A chave nova (todos os assuntos) libera o atendimento COMPLETO: funil,
-- situação, termômetro, mídia, campanha/UTM, MQL, corretor, perfil de busca,
-- imóveis no carrinho, visitas, propostas, negócios e o histórico de
-- interações; e a agenda (visitas e compromissos, com notas).
--
-- O painel lê daqui (uma consulta) em vez de paginar a API do Imoview a cada
-- tela. Quem grava é a função imoview-leads-sync (papel de serviço).
--
-- Privacidade (LGPD): o atendimento bruto tem renda, FGTS e entrada do cliente.
-- A tabela só é lida pela administração da MAFUZ. O corretor vê o atendimento
-- dos PRÓPRIOS leads pela função mafuz_atendimento_do_lead, sem dados financeiros.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.imoview_atendimentos (
  codigo               bigint PRIMARY KEY,
  lead_id              uuid REFERENCES public.agency_leads(id) ON DELETE SET NULL,
  finalidade           text,
  funil                text,
  situacao             text,
  unidade              text,
  midia                text,
  tipo                 text,
  campanha             text,
  termometro           text,
  corretor             text,
  corretor_codigo      bigint,
  lead_qualificado     boolean,
  entrada_em           timestamptz,
  alterado_em          timestamptz,
  ultima_interacao_em  timestamptz,
  primeira_resposta_em timestamptz,
  fechamento_em        timestamptz,
  dados                jsonb NOT NULL,
  sincronizado_em      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imoview_atend_lead_idx     ON public.imoview_atendimentos (lead_id);
CREATE INDEX IF NOT EXISTS imoview_atend_entrada_idx  ON public.imoview_atendimentos (entrada_em DESC);
CREATE INDEX IF NOT EXISTS imoview_atend_corretor_idx ON public.imoview_atendimentos (corretor);
ALTER TABLE public.imoview_atendimentos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Administração da MAFUZ lê o espelho de atendimentos" ON public.imoview_atendimentos;
CREATE POLICY "Administração da MAFUZ lê o espelho de atendimentos" ON public.imoview_atendimentos
  FOR SELECT TO authenticated USING (public.mafuz_pode_administrar());
REVOKE INSERT, UPDATE, DELETE ON public.imoview_atendimentos FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.imoview_atividades (
  codigo            bigint PRIMARY KEY,
  inicio_em         timestamptz,
  fim_em            timestamptz,
  tipo              text,
  titulo            text,
  usuario           text,
  usuario_codigo    bigint,
  atendimento_codigo bigint,
  imovel_codigo     bigint,
  realizada         boolean,
  dados             jsonb NOT NULL,
  sincronizado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imoview_ativ_inicio_idx ON public.imoview_atividades (inicio_em DESC);
CREATE INDEX IF NOT EXISTS imoview_ativ_atend_idx  ON public.imoview_atividades (atendimento_codigo);
ALTER TABLE public.imoview_atividades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Administração da MAFUZ lê a agenda do Imoview" ON public.imoview_atividades;
CREATE POLICY "Administração da MAFUZ lê a agenda do Imoview" ON public.imoview_atividades
  FOR SELECT TO authenticated USING (public.mafuz_pode_administrar());
REVOKE INSERT, UPDATE, DELETE ON public.imoview_atividades FROM anon, authenticated;

-- Campos financeiros do cliente que só a administração vê.
CREATE OR REPLACE FUNCTION public.mafuz_sem_financeiro(_dados jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE WHEN _dados ? 'lead'
    THEN jsonb_set(_dados, '{lead}', (_dados -> 'lead') - 'rendamensal' - 'rendafamilia' - 'valorfgts' - 'valorentrada' - 'datanascimento')
    ELSE _dados END;
$$;

-- Atendimento do Imoview de um lead, com a agenda ligada a ele.
-- Administração: completo. Corretor: só se o lead for dele, sem dados financeiros.
CREATE OR REPLACE FUNCTION public.mafuz_atendimento_do_lead(_lead uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_admin boolean := public.mafuz_pode_administrar();
  v_at public.imoview_atendimentos;
BEGIN
  IF auth.uid() IS NULL AND NOT v_admin THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  IF NOT v_admin AND NOT EXISTS (
    SELECT 1 FROM public.agency_leads l JOIN public.agency_brokers b ON b.id = l.assigned_broker_id
     WHERE l.id = _lead AND b.broker_user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'sem_permissao';
  END IF;
  SELECT * INTO v_at FROM public.imoview_atendimentos WHERE lead_id = _lead ORDER BY alterado_em DESC NULLS LAST LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'atendimento', CASE WHEN v_admin THEN v_at.dados ELSE public.mafuz_sem_financeiro(v_at.dados) END,
    'sincronizado_em', v_at.sincronizado_em,
    'agenda', coalesce((
      SELECT jsonb_agg(a.dados ORDER BY a.inicio_em DESC)
        FROM public.imoview_atividades a WHERE a.atendimento_codigo = v_at.codigo
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_atendimento_do_lead(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_atendimento_do_lead(uuid) TO authenticated;

-- Números do painel de atendimentos (uma chamada, tudo agregado no banco).
CREATE OR REPLACE FUNCTION public.mafuz_painel_atendimentos(_de date DEFAULT NULL, _ate date DEFAULT NULL, _finalidade text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.mafuz_pode_administrar() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
  WITH base AS (
    SELECT * FROM public.imoview_atendimentos
     WHERE (_de IS NULL OR entrada_em >= _de::timestamptz)
       AND (_ate IS NULL OR entrada_em < (_ate + 1)::timestamptz)
       AND (_finalidade IS NULL OR lower(finalidade) = lower(_finalidade))
  ),
  conta AS (
    SELECT 'funil' AS dim, coalesce(nullif(funil, ''), 'Sem funil') AS chave, count(*) AS n FROM base GROUP BY 2
    UNION ALL SELECT 'situacao', coalesce(nullif(situacao, ''), 'Sem situação'), count(*) FROM base GROUP BY 2
    UNION ALL SELECT 'midia', coalesce(nullif(midia, ''), 'Sem mídia'), count(*) FROM base GROUP BY 2
    UNION ALL SELECT 'termometro', coalesce(nullif(termometro, ''), 'Sem termômetro'), count(*) FROM base GROUP BY 2
    UNION ALL SELECT 'unidade', coalesce(nullif(unidade, ''), 'Sem unidade'), count(*) FROM base GROUP BY 2
    UNION ALL SELECT 'mes', to_char(date_trunc('month', entrada_em AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM'), count(*) FROM base WHERE entrada_em IS NOT NULL GROUP BY 2
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM base),
    'em_atendimento', (SELECT count(*) FROM base WHERE situacao ILIKE 'em atendimento%'),
    'negocios', (SELECT count(*) FROM base WHERE situacao ILIKE 'neg%cio realizado%'),
    'descartados', (SELECT count(*) FROM base WHERE situacao ILIKE 'descartado%'),
    'qualificados', (SELECT count(*) FROM base WHERE lead_qualificado),
    'sem_interacao_7d', (SELECT count(*) FROM base WHERE situacao ILIKE 'em atendimento%' AND coalesce(ultima_interacao_em, entrada_em) < now() - interval '7 days'),
    'horas_primeira_resposta', (SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (primeira_resposta_em - entrada_em)) / 3600)::numeric, 1)
                                  FROM base WHERE primeira_resposta_em IS NOT NULL AND entrada_em IS NOT NULL AND primeira_resposta_em >= entrada_em),
    'por', (SELECT coalesce(jsonb_object_agg(dim, itens), '{}'::jsonb) FROM (
              SELECT dim, jsonb_agg(jsonb_build_object('nome', chave, 'n', n) ORDER BY CASE WHEN dim = 'mes' THEN chave END, n DESC) AS itens FROM conta GROUP BY dim) x),
    'corretores', (SELECT coalesce(jsonb_agg(c ORDER BY (c->>'total')::int DESC), '[]'::jsonb) FROM (
              SELECT jsonb_build_object('nome', coalesce(nullif(corretor, ''), 'Sem corretor'), 'total', count(*),
                     'em_atendimento', count(*) FILTER (WHERE situacao ILIKE 'em atendimento%'),
                     'negocios', count(*) FILTER (WHERE situacao ILIKE 'neg%cio realizado%'),
                     'parados_7d', count(*) FILTER (WHERE situacao ILIKE 'em atendimento%' AND coalesce(ultima_interacao_em, entrada_em) < now() - interval '7 days')) AS c
                FROM base GROUP BY coalesce(nullif(corretor, ''), 'Sem corretor')) y),
    'atualizado_em', (SELECT max(sincronizado_em) FROM public.imoview_atendimentos)
  ) INTO r;
  RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.mafuz_painel_atendimentos(date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mafuz_painel_atendimentos(date, date, text) TO authenticated;
