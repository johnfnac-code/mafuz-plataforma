# MAFUZ · Curadoria, segurança e novidades (21/10/2026)

Site **2.8.0** e Gabi **2.9.0**. Testes: site 606 de 606, Gabi 46 de 46, build de produção OK.

## 1. Para subir amanhã (ordem recomendada)

Faça até as 12h para sobrar tempo de conferir antes das 15h.

1. **Gabi (Railway).** Suba o `mafuz-agente-2.9.0` no repositório da Gabi. Antes do deploy, em *Variables*:
   - `DIRETORIA` = `5531987277000=Fernando Mafuz,5531983470779=Thiago Britto,5531994099755=Ana Flávia`
     (se a variável já existir com o Sabino, ela manda mais que o código);
   - confira `META_APP_SECRET` (sem ele, os leads da Meta passam a ser recusados);
   - `SITE_CHAT_ORIGINS` com o endereço de homologação, se usar.
   Depois do deploy, abra `https://<gabi>.up.railway.app/health`: deve mostrar `"versao": "2.9.0"`.
2. **Site (Netlify).** Suba o `mafuz-site-2.8.0` na branch `main`. A Netlify publica sozinha.
3. **Conta adm@mafuz.com.br** (seção 3).
4. **Conferência rápida** (10 minutos): busca por "cód 15778" acha 1 imóvel; busca sem resultado mostra
   "Semelhantes ao que você buscou"; rodapé com "Sala 1101, Torre B"; login da equipe abre o painel; conversas
   do WhatsApp aparecem no painel; painel > Visão geral > "Apresentação para cliente" abre e gera o PDF.
5. **Google Maps.** No Google Cloud, restrinja a chave `AIzaSyADWm…` a `mafuz.site/*` e `*.netlify.app/*`. A chave
   vai no site de qualquer forma; sem restrição, qualquer um usa a sua cota.

**Não rode** `supabase functions deploy` nem `supabase db push` no projeto compartilhado com a White Stone
(`gdkzyhvqyqucnbwtsryg`). As correções do banco e das funções entram quando a MAFUZ for para o projeto próprio
(`supabase/mafuz-proprio/README.md`). O site e a Gabi já sobem protegidos amanhã sem isso.

## 2. O que foi corrigido na segurança

**Já vale amanhã (site e Gabi):**

- O painel de conversas da Gabi deixou de abrir para qualquer conta com papel de corretor. Agora exige vínculo ativo
  com a MAFUZ (ou ser administração).
- Teto global no envio do código da área do cliente e nos leads do site: impede usar o site para disparar
  WhatsApp em massa (o que derrubou o número antigo).
- IP do visitante lido do jeito certo (não dá mais para driblar o limite trocando um cabeçalho).
- Webhook da Meta recusa aviso sem assinatura; tokens comparados em tempo constante; `/health` público enxuto.
- Cabeçalhos de segurança no site: HTTPS obrigatório (HSTS), proteção contra embutir o site em outra página,
  permissões de câmera, microfone e localização só para o próprio site, e política de conteúdo (CSP) em modo de
  observação: ela só avisa no console, não quebra nada. Depois de uma semana sem avisos, dá para ativar de vez.
- Busca livre não quebra mais com vírgula ou parênteses.
- `react-router-dom` atualizado para 6.30.6. O que sobra no `npm audit` é ferramenta de build e teste
  (Vite, Vitest, Tailwind), que não vai para o navegador do cliente.

**Entra com o projeto Supabase próprio (já está no código):**

- `assign-role`: o papel de corretor só sai para quem foi convidado por imobiliária aprovada. Antes qualquer conta se
  dava esse papel e passava a ler leads e pedidos de busca.
- `imoview` (proxy): o catálogo continua aberto a contas logadas, mas clientes, atendimentos, agenda e movimentos do
  CRM só para a equipe da MAFUZ. Antes qualquer conta logada lia o CRM inteiro.
- `imoview-sync` e `imoview-leads-sync`: só rotina agendada (novo `CRON_SECRET`), outra função ou administração.
  Os imóveis ficam sempre com a MAFUZ, nunca com quem disparou.
- `calculate-wsi`, `calculate-wsi-basic` e `enhance-photo`: só quem administra o imóvel; aprimorar foto não busca
  mais endereço externo e tem limite por pessoa.
- Migração `20261021120000_mafuz_endurecimento_seguranca.sql` (testada num Postgres local com todas as migrações):
  leads sem dono só para corretor aprovado; fotos e documentos de imóvel só gravados por quem administra o imóvel;
  visitante sem login não lê e-mail nem telefone dos corretores; anúncio do site entra sempre pendente; funções
  internas fora do alcance de visitantes; tabela de segredos para as rotinas.
- Funções que saem da publicação: `send-sms-otp` (devolvia o código na resposta), `notify-seller`,
  `street-view-graph` e `auth-email-hook`.
- Depois de aplicar, rode a consulta de conferência que está no fim da migração: ela lista contas que se deram o
  papel de corretor sem convite.

**Para decidir com a White Stone:** desligar o cadastro aberto (*Authentication › Sign In / Providers › Allow new
users to sign up*) fecharia de vez a porta, mas vale para as duas marcas enquanto o projeto for compartilhado.

## 3. Conta adm@mafuz.com.br e saída do Bruno Sabino

A senha não fica em nenhum arquivo nem no código.

**Amanhã, no projeto atual (compartilhado):**

1. Supabase › *Authentication › Users › Add user › Create new user*: e-mail `adm@mafuz.com.br`, a senha combinada,
   marque *Auto Confirm User*.
2. *SQL Editor*, rode:

```sql
-- Administração da MAFUZ. Não use super_admin aqui: no projeto compartilhado ele vale para a White Stone também.
insert into public.user_roles (user_id, role)
select id, 'agency' from auth.users where lower(email) = 'adm@mafuz.com.br'
on conflict (user_id, role) do nothing;

insert into public.agency_members (agency_user_id, member_user_id, invited_email, status, joined_at)
select public.mafuz_main_agency_id(), id, lower(email), 'active', now()
from auth.users where lower(email) = 'adm@mafuz.com.br'
on conflict do nothing;
```

3. **Troque a senha depois da apresentação**: ela foi escrita numa conversa. Use "Esqueci minha senha" na tela de login da
   equipe (chega um link no e-mail) ou troque direto no Supabase › *Authentication › Users*.
4. **Bruno Sabino**: tire o acesso dele (troque `<email-do-bruno>`):

```sql
update public.agency_members set status = 'removed' where lower(invited_email) = lower('<email-do-bruno>');
```

   Se ele tinha a senha da conta principal da MAFUZ, troque essa senha também. Ele saiu da lista do resumo da
   diretoria (WhatsApp) e entrou a Ana Flávia.

**No projeto próprio:** `node supabase/mafuz-proprio/criar-conta-equipe.mjs` (pede a senha na hora). Os passos já
citam adm@mafuz.com.br no lugar do Sabino.

## 4. Os 12 pedidos

| # | Pedido | Situação |
| --- | --- | --- |
| 1 | Endereço Torre B | Feito: site, dados do Google, página institucional e conhecimento da Gabi. |
| 2 | Bruno Sabino → adm@mafuz.com.br | Feito no código e na documentação. Falta o SQL da seção 3 e a variável `DIRETORIA` na Railway. |
| 3 | Ana Flávia no relatório | Feito com o número **5531994099755**, que já era o dela na equipe de locação. A mensagem dizia só "31": confirme o número. |
| 4 | Leads por unidade | Feito na Gabi: o lead vai para o WhatsApp da unidade (Vila da Serra, Alphaville ou Lagoa Santa), que escolhe o corretor. A unidade sai do código do imóvel (unidade no Imoview), do bairro ou da cidade; sem pista, a sede. Lembrete se ficar sem corretor; depois, a gestão é avisada. |
| 5 | Usuário admin | Seção 3. A senha não foi gravada em lugar nenhum. |
| 6 | Busca por código | Feito na busca do site, no mapa, em Meus imóveis e na lista de leads. Aceita "4521", "cód 4521", "#4521", "ref 4521". |
| 7 | Gabi no Instagram | Viável. Plano na seção 5. |
| 8 | Semelhantes e envio pelo corretor | Feito: "Semelhantes ao que você buscou" na página de imóveis; na página do imóvel, a equipe marca semelhantes e envia a seleção pelo WhatsApp. |
| 9 | Pausar agendamento automático | Feito: a Gabi registra o pedido e a preferência; o corretor confirma. Religa com `AGENDAMENTO_AUTOMATICO=true`. O site já não reservava horário sozinho. |
| 10 | Apresentação PDF premium | Feito em `/painel/apresentacao`: capa, mapa, uma página por imóvel, contato da unidade. Salva em PDF pelo navegador. |
| 11 | Apresentação personalizada (mapa, informações, tour) | Feito junto com o 10: mensagem de abertura, escolha de seções, ordem dos imóveis, link do tour virtual. **Mundo 3D ficou de fora**: a decisão anterior é que ele é exclusivo da White Stone. Se isso mudou, é uma conversa de sócios antes de ser código. |
| 12 | Disparo para proprietários | Feito e **desligado**. Envio lento, só em dia útil, com SAIR e pausa automática. Ligue só com número dedicado ou a API oficial da Meta. Detalhes em `ATUALIZACAO-2.9.md` da Gabi. |

## 5. Gabi no Instagram (plano)

É possível usar a mesma Gabi, com o mesmo prompt e as mesmas ferramentas, nas mensagens diretas do Instagram.

- **Caminho**: API oficial da Meta para mensagens do Instagram (conta profissional do Instagram ligada à página
  do Facebook da MAFUZ, app da Meta com a permissão de mensagens do Instagram e webhook de mensagens). A Gabi já
  tem um app e um webhook da Meta para os leads, então a base existe.
- **Trabalho**: uma rota `/webhook/instagram` na Gabi que recebe a mensagem, chama o mesmo atendimento e responde
  pela API. As diferenças de canal: sem cartões de imóvel com botão (vira texto com link), sem áudio no começo,
  e a janela de 24 horas da Meta para responder.
- **Prazo**: cerca de 2 dias de desenvolvimento e teste, mais a revisão do app pela Meta, que costuma levar de
  alguns dias a 2 semanas.
- **O que a MAFUZ precisa fazer**: confirmar que o Instagram é conta profissional ligada à página, me dar acesso de
  administrador ao app da Meta e escrever a política de privacidade que a Meta pede (podemos usar a do site).
- **Cuidado**: as respostas automáticas da Gabi e as manuais da equipe no app do Instagram precisam de regra clara
  (como já existe no WhatsApp: quando alguém da equipe responde, a Gabi fica em silêncio).

## 6. Roteiro sugerido para a apresentação (15h)

1. **Abertura (2 min).** O site e a Gabi passaram por uma curadoria de segurança antes de crescer: o que mudou e
   por que isso protege a MAFUZ e os clientes.
2. **Busca (3 min).** Buscar por código ("cód 15778"). Buscar algo que não existe e mostrar os semelhantes.
3. **Corretor (5 min).** Na página de um imóvel, entrar com conta de corretor, montar uma seleção com 3
   semelhantes e enviar pelo WhatsApp. Abrir "Montar apresentação em PDF" e salvar o PDF ao vivo.
4. **Gabi (4 min).** Mostrar um pedido de visita: ela registra a preferência e passa para o corretor. Explicar a
   distribuição por unidade.
5. **Gestão (3 min).** Relatório do mês e o resumo diário da diretoria (Fernando, Thiago e Ana Flávia).
6. **Próximos passos (3 min).** Projeto Supabase próprio, Instagram, confirmação de disponibilidade com número
   dedicado.

## 7. Pontos de atenção

- O número da Ana Flávia foi deduzido da configuração existente.
- O PDF usa a impressão do navegador. No Chrome: *Destino › Salvar como PDF*, margens *Nenhuma*, marque *Gráficos
  de segundo plano*.
- O mapa da apresentação usa a chave do Google Maps. Se ela estiver restrita a outros domínios, o mapa não
  aparece (o resto do PDF sai normal).
- Distribuição por unidade: os telefones das unidades são os do site. Para outro número (do gerente da unidade,
  por exemplo), use `UNIDADES_JSON` na Railway.
- Um erro de tipagem já existente em `PendingBrokersManager.tsx` não afeta o build. Fica para a próxima rodada.
