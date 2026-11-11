-- O pedido de captura passa a dizer O QUE foi contratado.
--
-- A tabela nasceu (20260809160000) como fila de "quero captura": nome, telefone
-- e status. Isso bastava enquanto havia um produto só e o preço era conversado
-- por telefone. Agora são dois, e eles se capturam de formas OPOSTAS —
-- WalkThru exige andar em volta do cômodo tirando dezenas de fotos, Tour 360°
-- exige ficar parado no centro tirando uma panorâmica. Sem a coluna `plano`,
-- quem atende o pedido não sabe qual instrução mandar seguir, e o erro só
-- aparece depois da visita ao imóvel, com as fotos erradas já tiradas.
--
-- `preco_centavos` e `tokens` guardam o valor VIGENTE no momento do aceite: a
-- tabela de preços muda, o que foi combinado com aquela pessoa não.
--
-- `aceite_instrucoes_em` é a prova de que as instruções de foto foram exibidas
-- e aceitas antes da contratação. É o que separa "a captura saiu ruim" de "a
-- captura saiu ruim e ninguém tinha avisado" — e o front não confirma pedido
-- sem esse aceite.
alter table public.walkthrough_solicitacoes
  add column if not exists plano                text,
  add column if not exists preco_centavos       integer,
  add column if not exists tokens               integer,
  add column if not exists aceite_instrucoes_em timestamptz;

comment on column public.walkthrough_solicitacoes.plano is
  'Produto contratado: walkthru (captura volumétrica) ou tour360 (panorâmicas). Null nos pedidos anteriores à escolha de plano.';
comment on column public.walkthrough_solicitacoes.preco_centavos is
  'Valor vigente na hora do aceite, em centavos. Histórico: não acompanha mudança de tabela.';
comment on column public.walkthrough_solicitacoes.tokens is
  'Custo em tokens vigente na hora do aceite.';
comment on column public.walkthrough_solicitacoes.aceite_instrucoes_em is
  'Quando o contratante marcou que leu as instruções de foto. Sem isto o front não confirma o pedido.';

-- Null é aceito de propósito: os pedidos gravados antes desta migration não têm
-- plano, e invalidá-los apagaria fila comercial legítima.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'walkthrough_solicitacoes_plano_valido'
  ) then
    alter table public.walkthrough_solicitacoes
      add constraint walkthrough_solicitacoes_plano_valido
      check (plano is null or plano in ('walkthru', 'tour360'));
  end if;
end $$;
