-- Walkthrough em Gaussian splat — Tier 3 do roadmap de tour imersivo.
-- Ver docs/walkthrough-splat-integracao.md
--
-- Por que tabelas próprias e não uma coluna em property_images:
-- `property_images.tour_type` classifica UMA foto. Um walkthrough tem vários
-- cômodos, um grafo de passagens entre eles e uma calibração por ambiente —
-- não cabe numa coluna por imagem.

-- ─────────────────────────────────────────── os cômodos navegáveis
-- A MÍDIA do walkthrough: um registro por cômodo capturado.
--
-- Não cabe em `property_images.tour_type` porque aquilo classifica UMA foto —
-- aqui cada linha é um arquivo de nuvem de gaussianas de dezenas de MB, com uma
-- malha de colisão ao lado e uma calibração de escala própria.
create table if not exists public.walkthrough_ambientes (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  -- slug estável dentro do imóvel ("sala", "cozinha"): é a chave que o grafo de
  -- passagens referencia, então renomear o cômodo não pode quebrá-lo
  slug        text not null,
  nome        text not null,
  -- `.rad` paginado (preferido), `.splat` ou `.ply`
  splat_url   text not null,
  -- Malha invisível de colisão (GLB). Sem ela a camada DESLIGA a medição em vez
  -- de estimar: piso estimado não é geometria medida, e a regra do produto é
  -- recusar medir em vez de mostrar número em que ninguém pode confiar.
  colisor_url text,
  capa_url    text,
  bytes       bigint,
  -- true = ambiente gerado por IA. NUNCA para representar imóvel real à venda.
  gerado      boolean not null default false,
  ordem       integer not null default 0,
  cal         jsonb,
  criado_em   timestamptz not null default now(),
  unique (property_id, slug)
);

create index if not exists idx_walkthrough_ambientes_imovel
  on public.walkthrough_ambientes (property_id, ordem);

comment on table public.walkthrough_ambientes is
  'Cômodos navegáveis em Gaussian splat de um imóvel. Sem colisor, a medição fica desligada.';

-- ─────────────────────────────────────────── autoria do tour
-- O que o corretor construiu: como os cômodos se ligam, onde estão os pinos de
-- móvel e a escala acertada de cada ambiente. É trabalho humano e não se
-- recupera se for perdido — por isso versionado, nunca sobrescrito.
create table if not exists public.walkthrough_modelos (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  autor_id    uuid references auth.users(id) on delete set null,
  versao      integer not null default 1,
  -- { v, ambientes[], passagens[{de,para,x,y,z}], pinos[{ambiente,x,y,z,movel}] }
  --
  -- O grafo é ACHATADO de propósito: cada passagem carrega o ambiente de origem
  -- em `de`, em vez de ficar aninhada dentro dele. É assim que vira linha de
  -- tabela sem desmontar o JSON, e é assim que "quantos imóveis têm mais de 3
  -- cômodos ligados?" vira uma consulta em vez de um script.
  modelo      jsonb not null,
  criado_em   timestamptz not null default now(),
  unique (property_id, versao)
);

create index if not exists idx_walkthrough_modelos_atual
  on public.walkthrough_modelos (property_id, versao desc);

comment on table public.walkthrough_modelos is
  'Autoria do walkthrough 3D: grafo de cômodos, pinos de móvel e calibração. Versionado.';

-- ─────────────────────────────────────────── visita do usuário
-- Onde parou e quanto tempo deu a cada cômodo. Uma linha por visitante por
-- imóvel: a visita é um ESTADO retomável, não um log. O histórico de interesse
-- quem guarda é property_access_events.
create table if not exists public.walkthrough_sessoes (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  usuario_id    uuid references auth.users(id) on delete cascade,
  -- id de dispositivo (src/lib/session.ts). Gravado MESMO para usuário logado:
  -- é ele que permite reconciliar a visita anônima anterior ao login.
  anon_id       text,
  ambiente_id   text,
  -- posição e orientação da câmera — é o que permite retomar onde parou
  camera        jsonb,
  -- segundos de atenção ATIVA por id de cômodo: { "sala": 88, "cozinha": 41 }
  --
  -- "Ativa" não é detalhe: a camada para o relógio quando a aba fica oculta e
  -- quando ninguém interage por mais de 45 s. Sem as duas travas, uma aba
  -- esquecida aberta a noite inteira gravaria oito horas na sala e tornaria
  -- estes números incomparáveis entre imóveis — que é justamente para o que
  -- eles servem.
  atencao       jsonb,
  carrinho      jsonb,
  duracao_s     integer not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Um estado por visitante por imóvel. Índices parciais porque `usuario_id` e
-- `anon_id` são mutuamente exclusivos na prática: um upsert usa um ou outro.
create unique index if not exists uq_walkthrough_sessoes_usuario
  on public.walkthrough_sessoes (property_id, usuario_id)
  where usuario_id is not null;

create unique index if not exists uq_walkthrough_sessoes_anon
  on public.walkthrough_sessoes (property_id, anon_id)
  where usuario_id is null and anon_id is not null;

create index if not exists idx_walkthrough_sessoes_imovel
  on public.walkthrough_sessoes (property_id, atualizado_em desc);

comment on table public.walkthrough_sessoes is
  'Estado retomável da visita ao walkthrough + atenção ativa por cômodo. Alimenta WSI e recomendação.';

-- ─────────────────────────────────────────── reconciliação no login
-- A visita anônima que aconteceu ANTES do login precisa virar visita da conta.
-- Sem isto, quem navegou anônimo e depois logou perde a retomada e o sinal de
-- atenção fica órfão.
create or replace function public.reconciliar_walkthrough_anonimo(p_anon_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_total   integer := 0;
begin
  if v_usuario is null or p_anon_id is null or p_anon_id = '' then
    return 0;
  end if;

  -- Onde o usuário ainda não tem visita própria, a anônima é adotada.
  update walkthrough_sessoes s
     set usuario_id = v_usuario,
         atualizado_em = now()
   where s.anon_id = p_anon_id
     and s.usuario_id is null
     and not exists (
       select 1 from walkthrough_sessoes t
        where t.property_id = s.property_id
          and t.usuario_id = v_usuario
     );
  get diagnostics v_total = row_count;

  -- Onde já existe visita da conta, a anônima é descartada: a da conta é mais
  -- confiável (segue o usuário entre dispositivos) e mesclar dois relógios de
  -- atenção produziria um número que não corresponde a nenhuma visita real.
  delete from walkthrough_sessoes s
   where s.anon_id = p_anon_id
     and s.usuario_id is null;

  return v_total;
end;
$$;

-- ─────────────────────────────────────────── RLS
alter table public.walkthrough_ambientes enable row level security;
alter table public.walkthrough_modelos   enable row level security;
alter table public.walkthrough_sessoes   enable row level security;

-- A mídia é pública para leitura: é o conteúdo do anúncio. Escrever exige
-- autenticação — a captura entra pelo dashboard do corretor.
drop policy if exists walkthrough_ambientes_leitura on public.walkthrough_ambientes;
create policy walkthrough_ambientes_leitura on public.walkthrough_ambientes
  for select using (true);

drop policy if exists walkthrough_ambientes_escrita on public.walkthrough_ambientes;
create policy walkthrough_ambientes_escrita on public.walkthrough_ambientes
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

-- A autoria é pública para leitura: o visitante precisa do grafo para caminhar.
drop policy if exists walkthrough_modelos_leitura on public.walkthrough_modelos;
create policy walkthrough_modelos_leitura on public.walkthrough_modelos
  for select using (true);

-- Escrever exige autenticação e ser o autor declarado.
drop policy if exists walkthrough_modelos_escrita on public.walkthrough_modelos;
create policy walkthrough_modelos_escrita on public.walkthrough_modelos
  for insert with check (auth.uid() is not null and autor_id = auth.uid());

-- A visita é privada: são dados de comportamento de uma pessoa.
-- Anônimo não passa pelo RLS de auth, então a leitura por anon_id fica com o
-- espelho em localStorage; o banco serve o usuário logado.
drop policy if exists walkthrough_sessoes_propria on public.walkthrough_sessoes;
create policy walkthrough_sessoes_propria on public.walkthrough_sessoes
  for select using (usuario_id = auth.uid());

drop policy if exists walkthrough_sessoes_grava on public.walkthrough_sessoes;
create policy walkthrough_sessoes_grava on public.walkthrough_sessoes
  for insert with check (usuario_id is null or usuario_id = auth.uid());

drop policy if exists walkthrough_sessoes_atualiza on public.walkthrough_sessoes;
create policy walkthrough_sessoes_atualiza on public.walkthrough_sessoes
  for update using (usuario_id is null or usuario_id = auth.uid());

-- LGPD: `atencao` e `carrinho` ligados a um usuário identificado são dado
-- pessoal de comportamento. Não podem trafegar em URL nem ir para log de
-- cliente. A coleta sob anon_id antes do login é a forma segura de medir.
