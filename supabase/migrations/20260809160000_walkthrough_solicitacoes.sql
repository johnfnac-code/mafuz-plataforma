-- Pedidos de captura 3D feitos no fluxo de anunciar.
-- Ver docs/walkthrough-splat-integracao.md, seção 8.2
--
-- Por que uma tabela e não uma coluna booleana em `properties`:
-- isto não é um atributo do imóvel, é uma DEMANDA COMERCIAL com ciclo próprio —
-- alguém precisa ligar, agendar, capturar. Uma coluna `quer_captura` responde
-- "quer?" e não responde "já foi procurado?", que é a única pergunta que a
-- equipe faz depois do primeiro dia. E o pedido sobrevive ao imóvel ser
-- despublicado; a coluna sumiria junto com ele do filtro.
create table if not exists public.walkthrough_solicitacoes (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete set null,
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  -- Contato COPIADO do formulário, não lido do perfil depois. Quem anuncia
  -- costuma ser o proprietário, e o telefone que ele deixou no anúncio é o que
  -- ele quer que toque — não necessariamente o cadastrado na conta.
  nome        text,
  email       text,
  telefone    text,
  -- 'novo' → 'contatado' → 'agendado' → 'capturado' | 'recusado'
  status      text not null default 'novo',
  -- de onde partiu o pedido: 'anunciar', 'dashboard', ...
  origem      text not null default 'anunciar',
  observacao  text,
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_walkthrough_solicitacoes_fila
  on public.walkthrough_solicitacoes (status, criado_em desc);

create index if not exists idx_walkthrough_solicitacoes_imovel
  on public.walkthrough_solicitacoes (property_id);

-- Um pedido em aberto por imóvel: tocar duas vezes no botão, ou reenviar o
-- formulário, não pode gerar duas ligações para a mesma pessoa.
create unique index if not exists uq_walkthrough_solicitacoes_aberta
  on public.walkthrough_solicitacoes (property_id)
  where property_id is not null and status in ('novo', 'contatado', 'agendado');

comment on table public.walkthrough_solicitacoes is
  'Pedidos de captura volumétrica feitos ao anunciar. Fila comercial, não atributo do imóvel.';

-- ─────────────────────────────────────────── RLS
alter table public.walkthrough_solicitacoes enable row level security;

-- O pedido é do anunciante: ele vê e cria o seu, e mais nada.
drop policy if exists walkthrough_solicitacoes_propria on public.walkthrough_solicitacoes;
create policy walkthrough_solicitacoes_propria on public.walkthrough_solicitacoes
  for select using (usuario_id = auth.uid());

drop policy if exists walkthrough_solicitacoes_cria on public.walkthrough_solicitacoes;
create policy walkthrough_solicitacoes_cria on public.walkthrough_solicitacoes
  for insert with check (usuario_id = auth.uid());

-- Avançar o status é trabalho da equipe, que opera com a service role e passa
-- por cima do RLS. Deliberadamente NÃO há policy de update para o anunciante:
-- ninguém marca o próprio pedido como 'capturado'.
