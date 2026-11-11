-- WS Studio 3D — o projeto autoral do imóvel.
-- Ver docs/studio-3d-integracao.md
--
-- O par desta tabela é `walkthrough_modelos`, e a simetria é proposital: as
-- duas guardam AUTORIA, que é trabalho humano e não se recupera. A diferença é
-- o que cada uma descreve:
--
--   walkthrough_modelos  → como os cômodos CAPTURADOS se ligam (grafo + pinos)
--   studio_space_models  → a GEOMETRIA desenhada (paredes, vãos, mobília, luz)
--
-- Por que não uma coluna em properties: um Space Model tem dezenas a centenas
-- de KB e muda a cada edição. Como coluna, toda leitura de imóvel arrastaria o
-- projeto inteiro junto — inclusive nas listagens, que trazem dezenas de linhas
-- e nunca precisam dele.

create table if not exists public.studio_space_models (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  autor_id    uuid references auth.users(id) on delete set null,
  versao      integer not null default 1,
  -- { versao, space_id, nome, unidade, tipo_imovel, andar, pavimentos[] }
  --
  -- Guardado como jsonb OPACO de propósito. A aplicação não interpreta a
  -- geometria: quem sabe ler isto é a camada 3D. Espalhar o formato do Studio
  -- em colunas aqui criaria um segundo lugar onde ele está escrito, e os dois
  -- divergiriam a cada versão da camada sem nada quebrar até alguém abrir um
  -- projeto antigo.
  space       jsonb not null,
  criado_em   timestamptz not null default now(),
  unique (property_id, versao)
);

create index if not exists idx_studio_space_models_atual
  on public.studio_space_models (property_id, versao desc);

comment on table public.studio_space_models is
  'WS Space Model: planta autoral do imóvel desenhada no Studio 3D. Versionado, nunca sobrescrito.';

-- ─────────────────────────────────────────── higiene do histórico
-- O autosave da camada emite a cada 2,5 s de edição; a aplicação estrangula
-- para uma versão por 30 s. Uma sessão longa de desenho ainda assim produz
-- dezenas de versões, e as intermediárias perdem o valor depois de algumas
-- semanas — o que se quer poder recuperar é "o de ontem", não "o de 14h07".
--
-- Não roda sozinha: é chamada por um job, ou à mão. Automatizar o apagamento
-- de autoria sem alguém olhando é como o histórico some sem ninguém decidir.
create or replace function public.podar_studio_space_models(
  p_manter integer default 10,
  p_dias   integer default 30
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer := 0;
begin
  delete from studio_space_models s
   where s.criado_em < now() - make_interval(days => p_dias)
     -- as `p_manter` mais recentes de cada imóvel ficam, por mais velhas que sejam
     and s.id not in (
       select id from (
         select id, row_number() over (
                  partition by property_id order by versao desc) as posicao
           from studio_space_models
       ) t where t.posicao <= p_manter
     );
  get diagnostics v_total = row_count;
  return v_total;
end;
$$;

-- ─────────────────────────────────────────── RLS
alter table public.studio_space_models enable row level security;

-- Leitura pública: o projeto é o conteúdo do anúncio — quem visita o imóvel
-- precisa poder abrir a planta que o corretor publicou.
drop policy if exists studio_space_models_leitura on public.studio_space_models;
create policy studio_space_models_leitura on public.studio_space_models
  for select using (true);

-- Escrever exige autenticação e ser o autor declarado. Sem a segunda metade,
-- um usuário autenticado gravaria versões em nome de outro.
drop policy if exists studio_space_models_escrita on public.studio_space_models;
create policy studio_space_models_escrita on public.studio_space_models
  for insert with check (auth.uid() is not null and autor_id = auth.uid());

-- Sem policy de update nem de delete, de propósito: versão gravada é histórico.
-- Corrigir um projeto é gravar a versão seguinte, não reescrever a anterior.
