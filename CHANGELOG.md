# Changelog

## 2.12.0 (em andamento) · 08/12/2026 · Senha padrão, Imoview, segurança, Studio e Earth

- Quem é da equipe entra com o próprio e-mail e a senha padrão geral. A senha fica no cofre (Vault) do Supabase, nunca no código.
- No primeiro acesso, o painel convida a pessoa a criar uma senha própria (pode adiar). Quando ela cria, a senha padrão deixa de abrir aquela conta: não existe senha-mestra.
- Minha conta › Segurança: trocar senha (antes não havia).
- Pessoas: selo "Senha padrão" em quem ainda não trocou; "Voltar à senha padrão" para quem esqueceu (a pessoa recebe aviso no painel); "Criar acesso" para convidado sem conta, já com o tipo de acesso.
- `migrar-usuarios.mjs --senha-padrao --criar-faltantes`: importa as contas com a senha padrão e cria o login de quem está no pré-cadastro ou na lista de corretores e ainda não tinha conta.
- Migração `20261208120000_mafuz_senha_padrao.sql`, aplicada no projeto da MAFUZ e testada em Postgres real e no login real do Supabase (entra com a padrão, troca, a padrão deixa de valer, admin restaura).

- **Imoview no painel:** grupos Visão estratégica, Estoque e Equipe & agenda lidos do espelho real; dados fixos e telas sem fonte saíram. Lead mostra o atendimento completo do Imoview (perfil de busca, imóveis visitados, proposta e negócio, agenda, interações). Migração `20261208131000_mafuz_espelho_etapa.sql` aplicada.
- **Segurança:** limite de chamadas nas funções públicas (IP real via cf-connecting-ip), eventos de auditoria só pelo servidor, aceite versionado de Termos e Privacidade (hash do texto, no cadastro e no primeiro acesso de quem já tem conta). Migração `20261208140000_mafuz_seguranca.sql` aplicada.
- **Studio:** o MAFUZ Studio (fluxo da Windoor) com imagem real pela IA de fotos, biblioteca no navegador e "Publicar no anúncio". Vídeo, 360 e planta seguem como prévia até a chave do Higgsfield.
- **MAFUZ Earth (acesso demo):** o 3D do mundo real com o estoque publicado como pins (sem nota de qualidade nem preço justo). Só com login, em /earth e pela aba Earth do painel. Função `earth-api` publicada.
- **Mafuz GPT:** o 2º Cérebro ganhou os modos Operação, Imóveis, Mercado e Anúncio.
- **CRM:** colunas do Pipeline rolam por dentro, em lotes de 20; a página não cresce sem fim.
- **Rodapé:** logo centralizada com WhatsApp e Instagram em ícones discretos.
- **Estoque no mapa e no Earth:** os 2.225 imóveis ganharam coordenadas do Google (954 exatas, as demais marcadas como aproximadas). O mapa do site deixou de mostrar só endereço exato; o Earth carrega o estoque inteiro.
- **Filtros:** lista de bairros completa (era cortada em 1.000 linhas), área pela construída (889 imóveis sem área total ficavam de fora), tipos iguais aos do banco (entrou Rural), "Maior MFI" removido, "Menor preço" sem "Sob consulta" na frente, mapa sem cortar imóveis acima de R$ 15 mi ou 3.000 m², busca do mapa sem diferenciar acentos, fotos sem corte de 1.000 linhas.
- **Gabi IA do site:** um card por imóvel (cadastros repetidos no Imoview saíam duas vezes), cobertura e lote pedidos casam com o tipo do banco, bairro e cidade escritos certo, nunca indica corretor.
- **MAFUZ Earth:** logo na intro e no painel, busca de local fixa no topo e visível, entrada não trava mais esperando a permissão de localização.
- Guia de publicação: `docs/PUBLICAR-2.12.md` (Netlify, variáveis, Railway e ManyChat).
- **Primeiro acesso sem espera:** quem se cadastra e informa nome e WhatsApp entra no painel na hora, como corretor. Não existe mais "aguardando aprovação". Migração `20261208150000_mafuz_acesso_imediato.sql` aplicada.
- **Gabi no servidor novo:** o site aponta para `mafuz-gabi-railway-production.up.railway.app`.
- **Refino da Gabi IA:** fechado por padrão, numa linha "Refinar a busca" que abre e fecha; respostas em texto curto.
- **Mapa:** pins e grupos em verde vivo; o filtro cinza do mapa vale só para o fundo, não para os pins. Nota MFI saiu do pin.
- **Refino da Gabi IA:** só refaz a busca quando as 3 perguntas têm resposta (envio automático) ou no "Aplicar"; diferenciais aceitam várias opções.
- **Login:** abre sempre em "Equipe MAFUZ"; o modo cliente entra com código enviado pela equipe.
- **Navbar:** Imóveis · Anunciar · Calculadora · Mapa · logo · Gabi IA · Sobre nós · Minha conta · tema.
- **Home:** chat da Gabi no hero limpo, sem ícone genérico; frases em serifada Cormorant Garamond; saíram a rolagem lenta e o cursor customizado.
- **Títulos:** Imóveis centralizado; Calculadora e Anunciar com título curto em uma linha no topo.
- **Imóveis:** filtros rápidos abaixo da busca (Comprar, Alugar, tipos, Valor, Quartos, Mais filtros).
- **Página do imóvel:** galeria com setas, miniaturas e faixa de medidas; ficha técnica, valores e "Agendar visita" pelo WhatsApp.
- **Agendamento só pelo WhatsApp:** saiu o seletor de data e hora em todos os pontos. Comparador restaura a seleção e sugere imóveis parecidos.
- **Calculadora e Anunciar:** cabem numa tela, com etapas na lateral.
- **Sobre nós:** página estática e limpa (trajetória, atendimento, missão, visão e valores), sem animações.
- **MAFUZ Earth:** aba privada da equipe (admin, imobiliária e corretor); cliente e visitante não abrem /earth. Pins dos imóveis em verde.
- **Studio:** camada de passeio (tour 360 e tour 3D) desativada temporariamente; imagem e vídeo seguem.

## 2.11.0 · 27/11/2026 · Leads do Imoview com corretor, domínio principal e banco próprio pronto

**Leads e corretores**
- Todo lead do Imoview entra no painel já com o corretor responsável: e-mail do corretor no Imoview, nome igual ao da equipe, apelido vinculado pela administração ou primeiro nome sem ambiguidade. Nunca liga a corretor de outra imobiliária.
- Lead do Imoview aberto e sem corretor entra no rodízio (quem tem menos leads abertos nas últimas 24 h recebe primeiro), com equipe por unidade (ex.: Alphaville). Histórico antigo e fechado não entra no rodízio.
- Troca de corretor no Imoview reatribui no painel; atribuição feita à mão pela administração ou pela Gabi é respeitada.
- Aviso de lead novo no sino: a administração da MAFUZ recebe todos (Imoview, site, WhatsApp, Meta Ads) e o corretor recebe o dele. Clicar abre a lista de leads. A varredura do histórico não gera aviso.
- Integrações › **Corretores do Imoview**: nomes do Imoview, quem está sem vínculo, vincular com um clique (leads abertos passam na hora), ignorar nome genérico, reprocessar leads sem corretor, editar o rodízio e ligar ou desligar o aviso.
- Lista de leads mostra como o lead chegou ao corretor (pelo Imoview, pelo rodízio, pela Gabi, no painel) e o nome do Imoview quando ainda não há vínculo.
- Integrações: botões **Carga completa** (a carteira inteira em lotes de 500) e **Sincronizar leads**; o selo do automático agora diz a verdade (a cada 15 min).
- Função `imoview-leads-sync`: grava corretor, unidade e a data real de entrada; a etapa do lead só avança (antes, cada sincronização desfazia o que o corretor moveu no Pipeline).
- Migração `20261127120000_mafuz_corretor_imoview_e_alertas.sql`, testada em Postgres real (17 cenários, `npm run test:banco`).

**Domínio e SEO**
- Domínio principal `mafuzimoveisdeluxo.com` em canonical, Open Graph, sitemap, robots e links gerados pelo site. Era o `canonical` apontando para mafuz.site que fazia o Google mostrar o endereço antigo.
- 301 de mafuz.site, www.mafuz.site e www.mafuzimoveisdeluxo.com para o domínio principal, no topo de `public/_redirects` (a Netlify lê esse arquivo antes do netlify.toml).
- Novo `/sitemap-imoveis.xml` com a ficha de cada imóvel publicado; robots fecha painel, login e área do cliente.

**Banco próprio e contas**
- `migrar-usuarios.mjs` também encontra (só lendo o projeto atual) todos os corretores vinculados e membros da administração da MAFUZ, e leva perfil e papéis. Mesmas senhas: testado de ponta a ponta com hash bcrypt.
- `trocar-projeto.mjs` troca também o banco das funções da Netlify (Gabi do site e sitemap); antes a Gabi do site continuaria lendo o projeto antigo.
- WhatsApp das funções de e-mail corrigido para o oficial (31) 3157-8732.

**Gabi IA do site**
- Entende o pedido (OpenAI) e pontua a carteira INTEIRA, sem limite de consulta: os 5 mais compatíveis aparecem com o % de combinação, com crédito parcial (um pouco acima do valor, um quarto a menos, bairro da mesma cidade) e os motivos.
- Busca semântica com pgvector (`20261127130000_mafuz_busca_semantica.sql`, função `indexar-imoveis` a cada 20 min): "cara de fazenda", "pé-direito alto", "pronto para morar" encontram o imóvel pelo significado da descrição.
- 3 cartões de refino com respostas prontas (finalidade, região, valor, tipo, quartos, diferenciais...), sempre com opções que existem na carteira; clicar refaz a seleção. "Entendi" mostra o que a Gabi leu do pedido.
- Testado com as 2.192 propriedades reais do Imoview e a OpenAI real (`src/test/gabiBusca.test.tsx` e `supabase/testes/busca-semantica.test.mjs`).

**Carteira completa**
- Rotina `mafuz-imoview-rotativo` (`20261127140000`): sincroniza 300 imóveis a cada 10 min em rodízio e cobre a carteira inteira em pouco mais de 1 hora. Antes, a rotina de 15 min relia só os 100 primeiros ("só sobem 100 imóveis").

**Visual**
- Tokens de estado (ok, atenção, informação) com contraste AA nos dois temas; 225 cores soltas do painel trocadas (as antigas ficavam entre 3,2:1 e 3,8:1).

## 2.9.1 · 11/11/2026 · Gabi IA do site direto na OpenAI

- Nova função `netlify/functions/gabi-chat.mts`: a busca por conversa lê o pedido com a OpenAI, consulta a carteira publicada e responde com os imóveis mais compatíveis (cartões abaixo da mensagem). Não depende mais do servidor da Railway.
- A página da Gabi IA tenta primeiro a função do site e, se ela não estiver configurada, o servidor da Gabi.
- Configuração: `OPENAI_API_KEY` (obrigatória) e `OPENAI_MODEL` (opcional) nas variáveis da Netlify.

## 2.9.0 · 11/11/2026 · Pessoas e acessos

- Login abre direto na Equipe MAFUZ; o perfil (administração ou corretor) é detectado sozinho, sem escolher antes.
- Equipe pré-cadastrada entra direto: no primeiro login (e-mail e senha ou Google) o acesso é aplicado sem código.
- Aba "Corretores" virou "Pessoas": convidar por e-mail com tipo de acesso; administrador muda qualquer pessoa para corretor, administrador ou os dois; remover acesso; desempenho dos corretores numa sub-aba.
- Pedido de acesso (/acesso-corretor) só com nome, WhatsApp e CRECI opcional. Nunca pede CPF.
- Link de convite já abre o cadastro com o e-mail preenchido.
- Migração `20261111120000_mafuz_pessoas_e_acessos.sql`: pré-cadastro, funções de convite, troca de papel, remoção e listagem; equipe inicial cadastrada (sem senhas).


## 2.8.2 · 22 de outubro de 2026 (manuais da equipe)

- **Adicionar imóvel (corretor)**: quando o banco ainda não libera a publicação direta da equipe, o imóvel não se
  perde mais com "Erro ao enviar". Ele entra em Novos imóveis › Aprovações e a tela mostra "Captação registrada".
- **Nova senha**: a tela de redefinição mostra o logo da MAFUZ (saiu o monograma antigo).

## 2.8.1 · 22 de outubro de 2026

- **WhatsApp da Gabi**: novo número (31) 3157-8732 em todos os botões, nos dados do Google e no contexto da IA.
- **IA do site**: conversa como a Gabi do WhatsApp, sem formulário de briefing. Responde sempre com os imóveis da
  carteira inteira em ordem de compatibilidade. A função reserva compartilhada (market-ai), que devolvia o briefing,
  saiu do site.

## 2.8.0 · 21 de outubro de 2026 (curadoria e segurança)

- **Endereço da sede**: R. Min. Orozimbo Nonato, 102, Sala 1101, Torre B (rodapé, institucional, dados do Google e Gabi).
- **Busca por código**: "4521", "cód 4521", "#4521" ou "AP-4521" acham o imóvel exato no site, no mapa e no painel
  (Meus imóveis). A busca livre deixa de quebrar com vírgula ou parênteses.
- **Semelhantes à busca**: quando a busca volta vazia ou com menos de 4 imóveis, a página mostra opções parecidas,
  afrouxando bairro e faixa de preço sem mudar compra/aluguel.
- **Seleção do corretor**: na página do imóvel, a equipe marca semelhantes, gera o link /selecao e envia no WhatsApp.
- **Apresentação em PDF** (/painel/apresentacao): capa, mapa numerado, uma página por imóvel e contato da unidade.
- **Segurança**: papel de corretor só com convite de imobiliária aprovada; catálogo do Imoview aberto a contas
  logadas, mas o CRM só para a equipe da MAFUZ; sincronização do Imoview só por rotina, serviço ou administração;
  WSI e aprimorar foto só para quem administra o imóvel (aprimorar foto não busca mais endereço externo);
  migração de endurecimento (leads, fotos e documentos, e-mails de corretor, anúncios do site, funções internas);
  HSTS, Permissions-Policy, COOP e CSP em modo de observação; react-router 6.30.6.
- Funções fora da publicação: send-sms-otp, notify-seller, street-view-graph, auth-email-hook.

## 2.7.0 · 29 de setembro de 2026

- **Login**: volta a tela original, com o vídeo à esquerda. No topo, "Sou cliente | Equipe MAFUZ". Cliente entra pelo
  WhatsApp (código de 6 dígitos, sem senha) e cai na Minha área. Equipe escolhe "Administração" ou "Corretor" e entra
  com e-mail e senha; o painel abre no papel escolhido.
- **Leads**: filtro de período (7, 30, 90, 365 dias ou tudo) aplicado a indicadores, gráficos, tabela e CSV. Gráficos
  de volume por dia (por semana acima de 62 dias) empilhados por origem, divisão por origem clicável (filtra a tela)
  e onde os leads do período estão hoje no funil. Tabela compacta, sem rolagem lateral, só com a origem principal.
  Leitura em lotes de 1.000 (passa do limite do Supabase) e aviso quando a conta não é da agência principal.
- **Gabi IA (site)**: sem o bloco de briefing. Com a descrição completa ela devolve na hora os 10 imóveis de maior
  afinidade, com a porcentagem de compatibilidade; se falta algo crucial (comprar ou alugar, região, quartos, área ou
  valor), pergunta só o que falta. Requer o servidor da Gabi 2.8.0.
- **Studio**: filtros retráteis idênticos aos de Painel › Estoque no topo da tela (agora um componente único usado
  nas duas telas); lista lateral com foto de referência pequena e paginação; várias fotos marcadas e aprimoradas em
  sequência, com status por foto, grade do lote (antes e depois) e "Publicar todas".
- **Vídeo da abertura**: 1920×1080 (antes 1024×576), com redução de ruído, nitidez, correção de cor, grão fino e
  emenda suave no loop. Pôster atualizado para o primeiro quadro.
- **Ficha do imóvel**: título e preço menores; o título corrige vícios que vêm do Imoview ("àpara").

## 2.6.0 · 28 de setembro de 2026

Versão final com as melhorias aprovadas (itens 1 a 11, 14 a 16, 18 a 20, 23, 24, 25 e 29).

- **Monitor de sincronização** (1): aviso no topo do Painel quando a carteira, o índice do site, os leads ou o WhatsApp
  param. O mesmo aviso vai para o WhatsApp do suporte técnico (servidor da Gabi 2.7.0).
- **Leads do Imoview pelo webhook** (2): o aviso do Imoview também puxa os leads na hora.
- **Rotinas na base própria** (3): `supabase/migrations/20260929120000_mafuz_rotinas_completas.sql` com leads a cada
  5 minutos pelas duas pontas, varredura noturna, limpeza semanal e `mafuz_rotinas_atrasadas()`. A função
  `imoview-leads-sync` passou a ler venda e locação com orçamento próprio e aceita `from_end`. Só para o projeto próprio.
- **Cliente único entre origens** (4): contagem de clientes únicos e chips "também veio por" nos Leads e no Pipeline.
- **Histórico e Visão 360** (5 e 16): no painel do lead, a linha do tempo junta entradas por todas as origens, mudanças
  de etapa, corretor e prioridade (gravadas no histórico), notas, formulários do site, visitas e a conversa com a Gabi,
  com a memória dela (perfil, favoritos, descartados e objeções).
- **Homologação e backups** (6): contexto `homologacao` na Netlify, `noindex` em endereços `*.netlify.app`, backup
  diário criptografado do banco próprio (`.github/workflows/backup-banco.yml`) e `docs/HOMOLOGACAO-E-BACKUP.md`.
- **Imagens otimizadas** (7): fotos do Imoview e do Storage em WebP na largura certa pela CDN de imagens da Netlify,
  com volta automática para a foto original se a CDN falhar.
- **Seleção personalizada** (9): página `/selecao` com os imóveis que a Gabi escolheu para o cliente.
- **Sugestão de resposta** (11): botão Sugerir nas Conversas. Se já houver texto, ele vira a instrução para a IA.
- **Qualidade das conversas** (14): funil da conversa, onde as conversas param, objeções, bairros e faixas mais pedidos.
- **Funil com valores** (18): VGV em aberto, comissão potencial, previsão ponderada por etapa e VGV fechado, com a
  comissão ajustável.
- **Relatório mensal** (19): `/painel/relatorio`, pronto para imprimir ou salvar em PDF.
- **Relatório para o proprietário** (20): em Imóveis, PDF e texto para WhatsApp com visualizações, visitantes, fotos
  abertas, contatos, visitas, o que a Gabi fez com o imóvel e a comparação com a carteira do bairro.
- **Área do cliente** (23): `/minha-area` com login pelo WhatsApp (código de 6 dígitos): favoritos, alerta de imóveis,
  visitas e seleções. "Minha conta" leva o visitante para lá; a equipe entra pelo link do painel.
- **Semelhantes e preço reduzido** (24): semelhantes priorizam o mesmo tipo, bairro e preço ±30%; selo de preço
  reduzido nos cartões e na ficha com o valor anterior do Imoview.
- **Vídeo na ficha** (25): vídeo vertical gerado pela Gabi, quando existe.
- **Meta Lead Ads** (29): origem "Meta Ads" nos filtros, chips e relatórios.

## 2.5.0 · 28 de setembro de 2026

- **Menu do painel reorganizado.** Operação: Painel, Pipeline, Visitas, Conversas (WhatsApp · Gabi), Corretores.
  Carteira: Leads, Imóveis, Novos imóveis, Captações. Inteligência: 2º Cérebro, Studio, Auditoria, Integrações.
  Configurações: Minha conta.
- **Painel com três fontes:** Imoview · CRM, Site · mafuz.site e WhatsApp · Gabi (conversas, ativas hoje, leads no
  pipeline, qualificados, visitas e captações da Gabi).
- **Leads:** tabela completa com origem (Imoview, Site, WhatsApp · Gabi), canal, contato, interesse, orçamento, corretor,
  etapa, prontidão, temperatura, urgência e data e hora de entrada. Leads do WhatsApp entram no Pipeline e na lista.
- **Pipeline:** filtro por origem, chip de origem e barra de prontidão em cada cartão; colunas ordenadas por prontidão.
- **Novos imóveis:** "Imóveis que foram publicados recentemente", com data e hora de entrada no sistema, filtro de
  período e origem, atualização em tempo real. **Aprovações** virou sub-aba, com borda âmbar nos anúncios do site.
- **Imóveis › Adicionar imóvel:** abre o fluxo de anúncio; corretor ou administração publica direto no site (sem
  aprovação) e o imóvel conta como captação de quem cadastrou (Corretores › Performance e Carteira › Captações).
- **Captações:** funil de proprietários pela Gabi no WhatsApp, pela calculadora e pelo Anuncie, com valor potencial.
- **Corretores:** gestão completa (editar, liberar, pausar, remover, reenviar convite), convite com link + código de
  6 caracteres (página `/corretor/convite`), equipe do Imoview sem acesso com convite em um clique e performance por
  corretor (leads, visitas, captações e vendas). Migração `20260928120000_convite_corretor.sql` para a base própria.
- **2º Cérebro** minimalista, no espírito da Gabi IA: histórico de conversas com busca, fixar e exportar; projetos com
  instruções próprias; memória da equipe em painel lateral; copiar, refazer e guardar respostas.
- **Studio:** fotos aprimoradas com IA (presets e pedido livre), antes e depois, versões, refinar e **Publicá-la**: a
  foto nova vale para o site inteiro e sobrevive à sincronização do Imoview (manifesto no storage).
- **Gabi IA:** marca minimalista (só o monograma), no lugar do emblema com molduras.
- WhatsApp da Gabi no site: (31) 3157-3741 (troca sem código por `VITE_WHATSAPP_GABI`).

## 2.4.2 · 27 de setembro de 2026

- Ficha do imóvel também abre pelo código do Imoview: `mafuz.site/imovel/12345`. É o link que a Gabi manda quando o
  imóvel acabou de entrar no CRM; se a ficha ainda não estiver no site, a página oferece receber as fotos pelo WhatsApp.

## 2.4.1 · 27 de setembro de 2026

- Agendar visita só com a MAFUZ: sem vitrine de corretores, sem "+" e sem "quero esta vaga". O cliente escolhe dia e
  horário, o pedido entra nos leads do painel, a equipe recebe o alerta e a confirmação sai pelo WhatsApp.
- Painel de controle = espelho do Imoview + dados do site, separados: cartões "Imoview · CRM" e "Site · mafuz.site";
  o site mostra leads por canal e por campanha (UTM), anúncios recebidos, buscas ativas, agenda e aprovações.
- Menu do painel: saíram Funil e Imoview (o Imoview agora é o próprio painel); fica o Pipeline.
- Removido o card "Verifique sua identidade" e a biometria para confirmar visita: o corretor confirma direto
  (migração `20260927120000_mafuz_confirmacao_direta.sql` no Supabase próprio).
- Espelho do Imoview conta locação e venda pelo `listing_type` real (`rent`/`sale`).
- Navbar com "Sobre nós" à direita. Rodapé abre com o logo da MAFUZ. Saiu a seção "As casas em movimento".
- Toda troca de página volta ao topo, também com a rolagem suave ligada.

## 2.4.0 · 27 de setembro de 2026

### Painel próprio da MAFUZ
- Visual novo, sem parentesco com a White Stone: trilho em tinta com os ícones da marca, cabeçalho próprio,
  blocos em fio. Menu em Operação, Carteira, Inteligência e Conta.
- Painel de controle: leads, visitas de hoje, captações, aprovações, carteira, buscas ativas em gráfico,
  agenda do dia, pendentes, leads recentes, ranking de corretores e origem dos leads.
- **2º Cérebro** (Inteligência): chat da IA da MAFUZ que responde com os dados do painel (captações da semana,
  melhor corretor, visitas não concluídas, origem dos leads, aprovações) e aprende com anotações da equipe.
- Minha conta redesenhada como cartão de identidade. Saíram MFI Score, "Verifique sua imobiliária" e a aba Buscas Ativas.
- Carregamento sem o aviso de "Acesso restrito" piscando enquanto os papéis do usuário são lidos.

### Site
- Página do imóvel nova: mosaico de fotos, galeria em tela cheia com gestos (arrastar, pinçar, tocar duas vezes),
  medidas com ícones, a casa em texto, destaques, ficha, mapa, cartão fixo de visita e WhatsApp, modo apresentação
  para o corretor e comparar. Sem índice, sem nota, sem Mundo 3D e sem bloqueio de fotos.
- Card que vira ficha (View Transitions) nos destaques e nas listagens.
- Comparador lado a lado (até 3 imóveis) com envio da comparação para a Gabi.
- Filtros da busca recomendam nos "Imóveis em destaque" ("Selecionados para você").
- Página **Nossa história** (`/sobre`) com a trajetória de Fernando Mafuz, atendimento, missão, visão e valores.
- Três páginas editoriais de bairro (`/bairros/vila-da-serra`, `/bairros/vale-do-sereno`,
  `/bairros/alphaville-lagoa-dos-ingleses`) com números e fontes.
- Instagram @mafuzimoveisdeluxo: seção de vídeos (via servidor da Gabi) na home e em Sobre, atalhos no rodapé e na ficha.
- Unidades como cartões de visita que viram; logo MAFUZ no lugar de "Onde estamos".
- Banner da casa ao fundo de "Anuncie na Mafuz"; conversa mais longa no celular da Gabi, sem "Exemplo de conversa".
- Frases da abertura em Bodoni Moda itálico. Emblema da Gabi (M desenhado) no lugar da esfera colorida.
- Rodapé novo em três andares. Mapas na paleta monocromática da MAFUZ.
- Removidos: Mapa 3D / Mundo 3D, "Aprimorar com IA" no envio de fotos.
- Ícones desenhados para a marca (`src/components/icones/IconesMafuz.tsx`).

## 2.3.0 · 27 de setembro de 2026

### Home
- Frases da abertura no alto do vídeo, logo abaixo do menu, em itálico Cormorant Garamond. Sem fios nem tracinhos.
- Imóveis em destaque: sempre 9 cards do mesmo tamanho (3 × 3; carrossel no celular), sem repetir foto.
- "Onde a Mafuz conhece cada rua": carrossel de 12 regiões com foto da carteira, contagem real, setas e teclado.
- Seção nova "Cada imóvel, um olhar pessoal." com o retrato recortado de Mafuz e o MAFUZ vazado em paralaxe.
- "Atendimento a qualquer hora" com mockup de celular (WhatsApp da Gabi) e trocada de ordem com "Anuncie na Mafuz".
- Filtros em duas linhas, sem texto cortado em nenhuma largura; placeholder curto no celular.
- O chat da busca envia a pergunta direto para a Gabi IA (`/mercado?describe=`), com reserva pelo WhatsApp se o servidor falhar.
- Rolagem suave (Lenis), fio de progresso no topo e cursor MAFUZ com "Ver" sobre imóveis e regiões.

### Menu
- Ordem: Minha conta, Gabi IA, Mapa, Calculadora, logo, Anuncie, Imóveis, claro/escuro.

### Calculadora e anúncios
- Calculadora "Quanto vale o seu imóvel?" com referência FipeZap BH, captura de lead (vira lead de captação)
  e, no fim, "Anunciar este imóvel na Mafuz" já preenchido.
- Todo anúncio entra como pendente e só vai ao ar com aprovação do administrador no painel.

### Painel
- Aba **Conversas**: WhatsApp ao vivo da Gabi; corretores e administradores veem e respondem pelo número da MAFUZ,
  pausam e devolvem a conversa para a Gabi.
- Aba **Funil** (administração): origem dos leads, etapas, conversão e 1ª resposta por corretor em 7, 30 ou 90 dias.
- Corretores veem só o que é deles (leads atribuídos, próprios imóveis, conversas); aprovação e funil são da administração.

### WhatsApp e medição
- Mensagens prontas para a Gabi em todos os botões do site: imóvel com código e link, visita com data e hora,
  busca, bairro, avaliação e anúncio.
- GA4 e Meta Pixel com eventos lead, visita, whatsapp, anuncio e avaliacao, só após consentimento (LGPD).
- UTMs guardadas na sessão e gravadas em cada lead.

### Infraestrutura
- Kit do Supabase próprio da MAFUZ em `supabase/mafuz-proprio/` (migração, publicação das funções, cópia de mídia,
  contas da equipe e troca de projeto no site). Funções só com a marca MAFUZ; Slack e indicações da White Stone removidos.

## 2.2.0 · 26 de setembro de 2026

### Home nova
- Abertura com o filme da casa em tela cheia e as frases "Mais do que vender imóveis",
  "Nós interpretamos desejos" e "Um cardápio de sonhos" trocando com desfoque. Sem botões nem textos de apoio.
- Console de busca que sobe sobre o vídeo: a Gabi IA se apresenta digitando, o campo mostra exemplos
  que se escrevem sozinhos e o envio abre a conversa com a Gabi. Filtros em uma barra só (compra ou aluguel,
  tipo, onde com busca inteligente, valor, área, cômodos) com a contagem ao vivo.
- Imóveis em destaque em composição editorial (carrossel no celular), faixa com as regiões em letra vazada,
  índice de regiões com foto que segue o cursor, Anuncie na Mafuz com as etapas desenhadas na rolagem e
  conversa de exemplo da Gabi que se escreve sozinha.
- Nenhum título de seção tem mais texto de apoio embaixo.

### Menu, conta e tema
- Menu: Agendar visita, Gabi IA, Mapa, Anuncie na Mafuz e Login. O logo central é o botão de início.
- Modo claro e escuro para o site inteiro (botão no menu; segue o sistema até o visitante escolher).
- Tela de login nova: Entrar, Criar conta, Esqueci minha senha e Google.

### Anuncie na Mafuz
- `/venda-seu-imovel` agora é o fluxo completo de anúncio: dados, localização, detalhes, diferenciais,
  fotos (upload) e revisão, com rascunho salvo. A avaliação sem cadastro foi para `/avaliacao`.

### Integrações
- Leads do site avisam a equipe no WhatsApp na hora (servidor da Gabi, `/site/lead`).
- Google Agenda no painel: conectar, sincronizar e envio automático das visitas (precisa de `VITE_GOOGLE_CLIENT_ID`).
- Google Maps e Mundo 3D ligados (chave em `netlify.toml`).

### Removido
- Walkthrough 3D, Studio, captura 3D, tokens, vitrine paga com créditos e portal de pagamento.

## 2.1.0 · 26 de setembro de 2026

### Home
- **Abertura em vídeo** em tela cheia, com título centralizado e dois atalhos (buscar e falar com a Gabi).
  O filme entra em `public/hero-mafuz.mp4` (ou pela variável `VITE_HERO_VIDEO_URL`). Sem o arquivo,
  o mesmo enquadramento mostra fotos reais da carteira em fusão lenta.
- **Busca avançada** no lugar da faixa de números: compra ou aluguel, tipo, região com busca
  inteligente ("casa 4 quartos Alphaville até 5 mi" preenche os filtros sozinha), faixa de valor,
  área, quartos e banheiros, com a contagem de imóveis ao vivo.
- **Chat com a Gabi IA** na própria busca: escreveu e apertou Enter, a conversa abre na Gabi.
- Texto de apoio de "Imóveis em destaque" removido.
- **Todos os títulos de seção centralizados**; Venda com a Mafuz e Gabi IA reorganizadas.
- **Introdução animada nova**: fundo preto, o M se desenha com um brilho que percorre o traço,
  as letras MAFUZ surgem uma a uma e a cortina sobe. Clique ou tecla pulam; uma vez por visita.

### Menu
- Logo centralizado, com o M e o nome MAFUZ logo abaixo.
- Esquerda: Imóveis, Mapa, Venda seu imóvel e **Sobre nós** (antes "A Mafuz").
- Direita: **Entrar** (vira "Minha conta" quando logado e leva ao painel interno),
  Agendar visita e Falar com a Gabi.

## 2.0.0 · 25 de setembro de 2026

Nova base, remodelada a partir da plataforma de origem, com identidade própria da MAFUZ.

### Identidade
- Visual monocromático derivado do logo: tinta, grafite, pedra e papel; sem dourado.
- Tipografia Jost (títulos finos em caixa alta) e Hanken Grotesk (texto).
- Cantos retos, fios de 1 px, monograma M em vetor como marcador de seção.
- Logo, favicon, ícones PWA e imagem de compartilhamento redesenhados.
- Abertura com o monograma sendo desenhado.

### Home nova
- Hero dividido: painel tinta com busca e fotos reais da carteira, com código e bairro.
- Números da casa, imóveis em destaque, índice de regiões com contagem real,
  Venda com a Mafuz, Gabi IA, tour 3D e as três unidades.
- Rodapé institucional com unidades, CRECI e razão social.

### Conteúdo
- Sobre, privacidade e termos reescritos para a MAFUZ.
- Guia do comprador reescrito (roteiro de compra em sete etapas).
- "Anunciar" virou **Venda seu imóvel com a MAFUZ** (captação e avaliação).
- Assistente renomeada para **Gabi IA**; índice passa a ser **MFI · Mafuz Index**.

### Removido
- Vitrine de corretores, créditos, planos, checkout e Stripe.
- Service Place, marketplace de móveis, imobiliárias parceiras, indicação.
- Claims de comissão de plataforma, depoimentos e pessoas fictícias.
- Área do cliente: o painel agora é exclusivo de administradores e corretores.

### Integrações preservadas
- Carteira, fotos, bairros, leads e agendamentos no Supabase.
- Sincronização Imoview, tour 3D, Mundo 3D, busca em 24 horas, calculadora.
- WhatsApp +55 31 97537-7934 em todos os botões, com `Código:` do imóvel na mensagem.

### Projeto
- `npm run build:preview` (arquivo único navegável), `netlify.toml`, CI no GitHub Actions.
- Teste de invariantes da marca (`src/test/mafuzMarca.test.ts`).

## 1.1.0 · 24 de setembro de 2026
- WhatsApp +55 31 97537-7934, domínio mafuz.site, pré-visualização em arquivo único.
