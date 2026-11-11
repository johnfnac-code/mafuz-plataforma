-- WS Studio 3D — os sinais que a experiência produz além do projeto.
-- Ver docs/studio-3d-integracao.md
--
-- `studio_space_models` (migration anterior) guarda o QUE foi desenhado. Esta
-- guarda o que a pessoa DEMONSTROU enquanto desenhava — o que ela pôs no
-- carrinho e o móvel que ela mandou gerar a partir de uma foto.
--
-- Os dois eram emitidos pela camada e morriam no iframe. O carrinho só viajava
-- dentro do `ws:lead`, o que significa que quem não deixava contato não
-- produzia sinal nenhum: justamente a maioria dos visitantes, e justamente o
-- grupo sobre o qual não se sabe nada.
--
-- O LEAD não tem tabela aqui de propósito. Ele entra pelo mesmo caminho de todo
-- lead do site — a RPC `create_attributed_lead` — porque um lead do Studio
-- precisa cair no mesmo funil, com a mesma atribuição de corretor, do que um
-- lead do formulário de contato. Uma tabela paralela criaria um segundo funil
-- que ninguém olha.

-- ─────────────────────────────────────────── carrinho dentro do 3D
-- Log de acréscimo/remoção, não estado.
--
-- Uma tabela de ESTADO (uma linha por visitante, sobrescrita) responderia "o
-- que está no carrinho agora" e perderia a única coisa que interessa aqui: que
-- a pessoa colocou o sofá, tirou, e colocou de novo. Intenção é a sequência,
-- não o saldo.
create table if not exists public.carrinho_eventos (
  id          uuid primary key default gen_random_uuid(),
  -- Nulo no projeto avulso: o Studio abre sem imóvel, e o que a pessoa monta
  -- ali continua sendo sinal de gosto mesmo sem endereço para amarrar.
  property_id uuid references public.properties(id) on delete cascade,
  usuario_id  uuid references auth.users(id) on delete cascade,
  -- id de dispositivo (src/lib/session.ts). Gravado MESMO para usuário logado:
  -- é ele que permite reconciliar o carrinho anônimo anterior ao login.
  anon_id     text,
  -- qual camada 3D emitiu — hoje só 'studio', mas o walkthrough tem carrinho
  -- também e vai cair aqui quando for ligado
  camada      text not null default 'studio',
  -- [{ sku, nome, preco }] — o carrinho INTEIRO no momento da mudança, não o
  -- delta. A camada emite o estado; derivar o delta aqui exigiria confiar que
  -- nenhuma emissão se perdeu no caminho, e postMessage não garante isso.
  itens       jsonb not null default '[]'::jsonb,
  valor_total numeric(14,2) not null default 0,
  criado_em   timestamptz not null default now()
);

create index if not exists idx_carrinho_eventos_imovel
  on public.carrinho_eventos (property_id, criado_em desc);

create index if not exists idx_carrinho_eventos_usuario
  on public.carrinho_eventos (usuario_id, criado_em desc)
  where usuario_id is not null;

comment on table public.carrinho_eventos is
  'Cada mudança de carrinho dentro de uma camada 3D. Log, não estado: a sequência é o sinal.';

-- ─────────────────────────────────────────── móvel criado no Atelier
-- Autoria, e do tipo caro: cada linha custou uma geração 3D paga a partir das
-- fotos que a pessoa tirou. Perder isto é perder dinheiro gasto, não só
-- trabalho.
--
-- Separada de `furniture` porque aquilo é ANÚNCIO — tem dono, preço de venda,
-- cidade, estado de conservação e um fluxo de moderação. Isto é um ASSET: uma
-- malha com dimensões, que existe para ser posicionada dentro de uma planta.
-- Um móvel do Atelier pode virar anúncio depois; o contrário nunca acontece.
create table if not exists public.studio_moveis_autorais (
  id          uuid primary key default gen_random_uuid(),
  -- sku gerado pela camada. Único: reemissão da mesma criação (a camada pode
  -- reenviar quando o GLB fica pronto depois) atualiza em vez de duplicar.
  sku         text not null unique,
  autor_id    uuid references auth.users(id) on delete set null,
  -- o imóvel em que ele nasceu, quando havia um. Não é vínculo de posse: o
  -- móvel serve qualquer projeto do autor depois.
  property_id uuid references public.properties(id) on delete set null,
  nome        text not null,
  categoria   text,
  preco       numeric(14,2),
  -- { largura, profundidade, altura } em metros
  dimensoes   jsonb,
  loja        text,
  licenca     text,
  -- URL do GLB. Nulo enquanto o serviço de geração não respondeu — a camada
  -- emite o móvel assim que ele existe, e o arquivo chega depois.
  glb_url     text,
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_studio_moveis_autor
  on public.studio_moveis_autorais (autor_id, criado_em desc);

comment on table public.studio_moveis_autorais is
  'Móvel 3D gerado no Atelier a partir de fotos. Asset, não anúncio — ver furniture.';

-- ─────────────────────────────────────────── reconciliação no login
-- O carrinho montado ANTES do login precisa virar carrinho da conta. Sem isto,
-- quem passou meia hora mobiliando anônimo e só então deixou contato aparece no
-- painel sem nada — e o lead perde exatamente a parte que o qualificava.
--
-- Espelha `reconciliar_walkthrough_anonimo`, com uma diferença: aqui NÃO há
-- descarte. Lá a sessão é estado (dois relógios de atenção não se somam); aqui
-- são eventos, e evento anônimo do mesmo dispositivo é do mesmo dedo.
create or replace function public.reconciliar_carrinho_anonimo(p_anon_id text)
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

  update carrinho_eventos
     set usuario_id = v_usuario
   where anon_id = p_anon_id
     and usuario_id is null;
  get diagnostics v_total = row_count;

  return v_total;
end;
$$;

-- ─────────────────────────────────────────── RLS
alter table public.carrinho_eventos       enable row level security;
alter table public.studio_moveis_autorais enable row level security;

-- Escrever: qualquer visitante, inclusive anônimo — é onde o sinal nasce. O
-- `with check` impede gravar em nome de outra conta.
drop policy if exists carrinho_eventos_grava on public.carrinho_eventos;
create policy carrinho_eventos_grava on public.carrinho_eventos
  for insert with check (usuario_id is null or usuario_id = auth.uid());

-- Ler: o próprio visitante, e o dono do imóvel.
--
-- A segunda metade é o que faz o sinal servir para alguma coisa: sem ela, o
-- corretor não vê o que os visitantes do imóvel dele mobiliaram, e a tabela
-- vira coleta sem uso — que é a pior forma de guardar dado de comportamento.
drop policy if exists carrinho_eventos_leitura on public.carrinho_eventos;
create policy carrinho_eventos_leitura on public.carrinho_eventos
  for select using (
    usuario_id = auth.uid()
    or exists (
      select 1 from properties p
       where p.id = carrinho_eventos.property_id
         and p.user_id = auth.uid()
    )
  );

-- Sem update nem delete: log é log.

-- O móvel do Atelier é do autor. Leitura pública porque ele aparece dentro de
-- projetos que qualquer visitante pode abrir — esconder o asset deixaria a
-- planta com um buraco no lugar do sofá.
drop policy if exists studio_moveis_leitura on public.studio_moveis_autorais;
create policy studio_moveis_leitura on public.studio_moveis_autorais
  for select using (true);

drop policy if exists studio_moveis_grava on public.studio_moveis_autorais;
create policy studio_moveis_grava on public.studio_moveis_autorais
  for insert with check (auth.uid() is not null and autor_id = auth.uid());

-- Update só do autor, e só sobre o que ele mesmo criou: é o caminho do GLB que
-- chega depois da geração.
drop policy if exists studio_moveis_atualiza on public.studio_moveis_autorais;
create policy studio_moveis_atualiza on public.studio_moveis_autorais
  for update using (autor_id = auth.uid()) with check (autor_id = auth.uid());

-- LGPD: `carrinho_eventos` ligado a um usuário identificado é dado pessoal de
-- comportamento. Não pode trafegar em URL nem ir para log de cliente. A coleta
-- sob `anon_id` antes do login é a forma segura de medir — mesma regra de
-- `walkthrough_sessoes`.
