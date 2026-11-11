# mafuz.site no ar · do zero ao 100%

Tempo total: cerca de 1 hora de trabalho e até 24 horas de propagação do DNS (normalmente menos de 1 hora).

## 0 · Antes de começar

Tenha em mãos: acesso à conta onde o domínio `mafuz.site` foi registrado (GoDaddy), ao GitHub, à Netlify, à Railway, ao Supabase e ao Google Cloud. Nada do site atual sai do ar durante o processo.

## 1 · Código no GitHub (10%)

1. Crie o repositório **privado** `mafuz-site` no GitHub (ou use o existente).
2. Envie o código da versão 2.3: no computador, dentro da pasta do site, `git push origin main`. Sem terminal, descompacte `mafuz-site-v2.3.zip` e use *Add file › Upload files*, arrastando **o conteúdo** da pasta (a raiz do repositório precisa ter `package.json`, `netlify.toml`, `src/`, `public/`).

## 2 · Site na Netlify (25%)

1. [app.netlify.com](https://app.netlify.com) › **Add new site › Import an existing project › GitHub** › `mafuz-site`.
2. Branch `main`. Build command e pasta (`npm run build` e `dist`) já vêm do `netlify.toml`. **Deploy**.
3. Em 2 a 3 minutos o site abre em `https://<nome>.netlify.app`. Renomeie em *Site configuration › Change site name* para `mafuz` (fica `mafuz.netlify.app`).

## 3 · Variáveis do site (35%)

Netlify › *Site configuration › Environment variables* › **Add a variable**. As que já estão no `netlify.toml` não precisam ser repetidas.

| Variável | Valor | Obrigatória |
|---|---|---|
| `VITE_GA4_ID` | `G-…` (GA4 › Administrador › Fluxos de dados) | recomendada |
| `VITE_META_PIXEL_ID` | número do Pixel (Gerenciador de Eventos da Meta) | recomendada |
| `VITE_GOOGLE_CLIENT_ID` | ID OAuth do Google (passo 8) | para o Google Agenda no painel |

Depois de salvar: *Deploys › Trigger deploy › Deploy site*.

## 4 · Domínio na Netlify (45%)

1. *Domain management › Add a domain* › `mafuz.site` › **Verify** › **Add domain**.
2. A Netlify adiciona `www.mafuz.site` junto. Defina `mafuz.site` como **primary domain** (o `www` redireciona para ele).
3. Deixe a tela aberta: ela mostra "Awaiting External DNS". É o próximo passo.

## 5 · DNS na GoDaddy (60%)

GoDaddy › *Meus produtos* › `mafuz.site` › **DNS** (Gerenciar DNS).

1. **Desligue o encaminhamento**: em *Encaminhamento* (Forwarding), exclua qualquer redirecionamento do domínio. Ele sobrepõe o DNS.
2. Em *Registros DNS*, apague os registros **A** `@` e **CNAME** `www` que apontam para a página padrão da GoDaddy ("Parked").
3. Adicione:

| Tipo | Nome | Valor | TTL |
|---|---|---|---|
| A | `@` | `75.2.60.5` | 1 hora |
| CNAME | `www` | `mafuz.netlify.app` | 1 hora |

4. **Não mexa** nos registros MX, TXT e CNAME de e-mail (Google Workspace, Microsoft 365 ou o e-mail da própria GoDaddy).

Conferência: [dnschecker.org](https://dnschecker.org) com `mafuz.site` (tipo A) deve mostrar `75.2.60.5` na maior parte do mundo.

## 6 · HTTPS (70%)

Netlify › *Domain management › HTTPS* › **Verify DNS configuration** › **Provision certificate**. O certificado Let's Encrypt sai em minutos depois que o DNS propaga. A partir daí a Netlify redireciona todo acesso `http://` para `https://` sozinha.

Teste: `https://mafuz.site` e `https://www.mafuz.site` abrem o site com cadeado.

## 7 · Login e cadastro apontando para o domínio (80%)

Supabase › projeto do site › *Authentication › URL Configuration*:

- **Site URL**: `https://mafuz.site`
- **Redirect URLs**: `https://mafuz.site/**`, `https://www.mafuz.site/**` e `https://mafuz.netlify.app/**`

Sem isso, os e-mails de confirmação e "esqueci minha senha" levam para o endereço antigo.

## 8 · Google Agenda no painel (85%)

Google Cloud › projeto `mafuz-agenda` › *APIs e serviços*:

1. Ative a **Google Calendar API**.
2. *Tela de consentimento OAuth*: tipo Externo, nome "MAFUZ", e-mail de suporte `contato@mafuz.com.br`, escopo `calendar.events`.
3. *Credenciais › Criar › ID do cliente OAuth › Aplicativo da Web*. Em **Origens JavaScript autorizadas**: `https://mafuz.site`, `https://www.mafuz.site`, `https://mafuz.netlify.app`.
4. Copie o ID do cliente para `VITE_GOOGLE_CLIENT_ID` na Netlify (passo 3) e faça um novo deploy.

## 9 · Gabi reconhecendo o domínio (90%)

Railway › serviço `mafuz-agente` › *Variables*:

- `SITE_URL` = `https://mafuz.site`
- `SITE_CHAT_ORIGINS` = `https://mafuz.site,https://www.mafuz.site,https://mafuz.netlify.app`

A Railway reinicia sozinha. Teste: na home, escreva no chat da busca "casa em condomínio no Alphaville" e confirme que a Gabi responde com imóveis.

## 10 · Chave do Google Maps (95%)

Google Cloud › *Credenciais* › chave do Maps › **Restrições de aplicativo: Referenciadores HTTP**:

`https://mafuz.site/*`, `https://www.mafuz.site/*`, `https://mafuz.netlify.app/*`

Assim a chave que está no código só funciona no site da MAFUZ.

## 11 · Buscadores e medição (100%)

1. [Google Search Console](https://search.google.com/search-console) › *Adicionar propriedade › Domínio* › `mafuz.site`. A verificação é um registro **TXT** na GoDaddy (mesma tela do passo 5).
2. *Sitemaps* › envie `https://mafuz.site/sitemap.xml`.
3. GA4 › *Tempo real*: abra o site, aceite os cookies e confira a visita. Clique em um botão de WhatsApp e veja o evento `whatsapp`.
4. Meta › *Gerenciador de Eventos › Testar eventos*: confira `PageView` e `Lead`.

## Conferência final

| Teste | Esperado |
|---|---|
| `http://mafuz.site` | redireciona para `https://mafuz.site` |
| `https://www.mafuz.site` | redireciona para `https://mafuz.site` |
| Chat da busca na home | a Gabi responde com imóveis |
| Agendar visita em um imóvel | alerta chega no WhatsApp da equipe |
| `/login` › Esqueci minha senha | e-mail leva para `mafuz.site` |
| `/painel` › Conversas | conversas do WhatsApp aparecem |

## Se algo der errado

| Sintoma | Causa provável | Solução |
|---|---|---|
| Abre a página "Parked" da GoDaddy | registro A antigo ou encaminhamento ativo | passo 5, itens 1 e 2 |
| "Not secure" ou certificado inválido | DNS ainda propagando | aguarde e clique em *Renew certificate* no passo 6 |
| Chat da busca responde pelo WhatsApp | domínio fora de `SITE_CHAT_ORIGINS` | passo 9 |
| Mapa cinza com aviso | referenciador não autorizado | passo 10 |
| Botão Conectar Google Agenda não aparece | falta `VITE_GOOGLE_CLIENT_ID` ou novo deploy | passos 3 e 8 |
