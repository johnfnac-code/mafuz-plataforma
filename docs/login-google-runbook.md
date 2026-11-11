# Login com Google — por que aparece `gdkzyhvqyqucnbwtsryg.supabase.co`

Levantado no teste geral de pré-liberação. Três coisas diferentes estão
misturadas no mesmo sintoma:

1. **A tela de consentimento mostra o host do Supabase em vez de "White
   Stone".** Isso é *configuração*, não código. Não há nada no repositório que
   controle esse texto — ver Correções A e B abaixo.
2. **"Clico em confirmar e volto pro site sem nada."** Este era bug de código, e
   está corrigido — ver "O que já foi corrigido no código", item *Rota de
   callback fixa*. Resumo da causa: o `redirect_to` era montado com o destino
   final embutido (`/dashboard`, `/anunciar`, o que viesse no `?redirect=`), e
   **cada** variação precisava estar na allowlist do Supabase. A que não
   estivesse fazia o GoTrue devolver o usuário no *Site URL* — a home —
   deslogado; e a leitura do erro de OAuth existia só dentro da tela de login,
   uma rota onde o usuário não aterrissava. Falha silenciosa completa.
3. **Entrar pelo Google numa conta que já existe por e-mail e senha.** Ver a
   seção "Vincular Google a um cadastro existente".

---

## 1. Por que aparece o host do Supabase

O fluxo OAuth é:

```
navegador → accounts.google.com → gdkzyhvqyqucnbwtsryg.supabase.co/auth/v1/callback → whitestone.living
```

Quem conversa com o Google é o **Supabase**, não o nosso domínio. O Google
mostra na tela de consentimento o destino do `redirect_uri` registrado, e o
`redirect_uri` é o do projeto Supabase. Por isso o usuário lê "Fazer login no
serviço gdkzyhvqyqucnbwtsryg.supabase.co".

Isso passa confiança ruim num produto de imóvel de alto padrão — o usuário está
entregando a conta Google dele para um endereço que não reconhece.

### Correção A (barata, resolve parcialmente): OAuth consent screen

No **Google Cloud Console → APIs & Services → OAuth consent screen** do projeto
que emitiu o Client ID usado no Supabase:

- **App name**: `White Stone` — é este campo que o Google exibe como "para
  continuar no <App name>". Sem ele, o Google cai no host do `redirect_uri`.
- **User support email**: um e-mail do domínio.
- **App logo**: o logo da marca (dispara revisão do Google; leva alguns dias).
- **Application home page**: `https://whitestone.living`
- **Privacy policy** e **Terms of service**: URLs públicas no domínio.
- **Authorized domains**: `whitestone.living` **e** `supabase.co`.

Publicar o app (sair de "Testing" para "In production"). Enquanto estiver em
"Testing", só as contas listadas em *Test users* conseguem entrar — **esta é a
causa mais provável do "não está funcionando"**, e o erro que o Google devolve
nesse caso é `access_denied`.

> Com a Correção A o nome da empresa aparece, mas a linha pequena com o domínio
> `supabase.co` continua. Some só com a Correção B.

### Correção B (definitiva): Custom Auth Domain no Supabase

Apontar o Supabase Auth para um subdomínio nosso, ex. `auth.whitestone.living`:

1. Supabase → **Project Settings → Authentication → Custom domains** (add-on
   pago do plano Pro; confirmar custo antes).
2. Criar o CNAME que o painel indicar, apontando `auth.whitestone.living` para
   o host do projeto.
3. Aguardar a validação do certificado no painel.
4. No Google Cloud Console → **Credentials → OAuth 2.0 Client ID**, trocar o
   **Authorized redirect URI** para
   `https://auth.whitestone.living/auth/v1/callback` (manter o antigo até a
   virada, para não derrubar quem estiver logando no meio).
5. Supabase → **Authentication → URL Configuration**: conferir `Site URL` e a
   allowlist de `Redirect URLs`.

Depois disso a tela do Google passa a dizer `auth.whitestone.living`.

### Sobre "verificação do Google"

A verificação (o processo de review) só é **obrigatória** quando o app pede
escopos sensíveis. O nosso pede apenas `email`, `profile` e `openid` — escopos
não sensíveis. Ou seja:

- **Não é a falta de verificação que impede o login.** App não verificado com
  escopos básicos funciona normalmente.
- A verificação importa para remover a tela de aviso "Google hasn't verified
  this app" e para subir o limite de 100 usuários que existe no modo *Testing*
  com user type *External*.
- **O que trava hoje provavelmente NÃO é o Testing.** Nos prints do relato a
  tela de consentimento aparece inteira, com a conta do usuário listada, e ele
  consegue clicar em "Continuar". Um app em Testing recusa um não-test-user
  ANTES disso, com uma página de bloqueio do próprio Google. Chegar até o
  "Continuar" e voltar deslogado aponta para o passo seguinte do fluxo: a
  allowlist de Redirect URLs do Supabase (seção 2.1). Publicar continua sendo
  necessário para abrir ao público, mas não é o que explica este sintoma.

---

## 2. Passo a passo no painel

Valores reais deste projeto, para copiar e colar:

| | |
|---|---|
| Project ref (Supabase) | `gdkzyhvqyqucnbwtsryg` |
| Domínio de produção | `whitestone.living` |
| Porta do dev server | `8080` (fixa em `vite.config.ts`) |

### 2.0 Antes de tudo: veja o erro que já está na tela

Não precisa mexer em nada para descobrir a causa. Reproduza o login com Google
e, **quando o navegador voltar para o site, olhe a barra de endereços antes de
clicar em qualquer coisa.** O GoTrue devolve a falha ali:

```
https://whitestone.living/?error=invalid_request&error_description=requested+path+is+invalid
```

Esse parâmetro sempre esteve lá — só não havia nada na home que o lesse, e é por
isso que o login "não fazia nada". Se a barra estiver limpa mas você continuar
deslogado, veja o DevTools → Network com **Preserve log** ligado e procure a
resposta de `/auth/v1/authorize`.

O `error_description` diz qual dos passos abaixo está faltando:

| `error_description` | Onde corrigir |
|---|---|
| `requested path is invalid` | 2.1 — Redirect URLs |
| `access_denied` | 2.2 — app em *Testing* |
| `redirect_uri_mismatch` (na tela do Google) | 2.3 — redirect URI do Client ID |
| `Unsupported provider: provider is not enabled` | 2.4 — provider desligado |
| `manual_linking_disabled` | 2.5 — vinculação de contas |

### 2.1 Supabase → Authentication → URL Configuration

**Site URL**

```
https://whitestone.living
```

É o destino de fallback: tudo que o Supabase recusa aterrissa aqui. Se estiver
apontando para um domínio antigo (Lovable, preview, localhost), *toda* falha de
login vai jogar o usuário lá — e é fácil confundir isso com "o login mandou pro
lugar errado".

**Redirect URLs** — a allowlist. Adicione as duas entradas:

```
https://whitestone.living/auth/callback
http://localhost:8080/auth/callback
```

> **Esta é a causa mais provável do sintoma relatado.** Antes da correção da
> seção 3, o app pedia retorno em `/dashboard`, `/anunciar` etc. — cada um
> precisava estar liberado. Agora existe **uma URL de retorno só**, e é esta.

Duas observações que economizam tempo:

- **Testar em `localhost` sem a segunda linha** faz o Supabase mandar o
  navegador para produção. Você clica no login em `localhost:8080`, autoriza, e
  "volta pro site" — só que o site é `whitestone.living`, sem sessão nenhuma.
  Muito fácil de ler como "não funcionou".
- **Deploy preview** (`*.pages.dev`) é outra origem e precisa da própria entrada.
  A allowlist aceita curinga — `https://*.pages.dev/auth/callback` — mas prefira
  URLs exatas para produção: curinga largo aqui é superfície de ataque, porque
  quem controlar um host que casa com o padrão recebe o token da sessão.

### 2.2 Google Cloud Console → APIs & Services → OAuth consent screen

⚠️ **Confira primeiro se você está no projeto GCP certo** — o que emitiu o
Client ID que está colado no Supabase. Ter dois ou três projetos parecidos e
editar o errado é o erro mais comum aqui; nada do que você mudar terá efeito.

**Publishing status** é o campo que mais trava login:

- Em **Testing**, só as contas listadas em *Test users* conseguem entrar.
  Qualquer outra recebe `access_denied` — inclusive a sua, se ela não estiver na
  lista.
- Em Testing os **refresh tokens expiram em 7 dias**. O usuário entra hoje e é
  deslogado na semana que vem sem motivo aparente. Se alguém já relatou "me
  desloga sozinho", é isto.
- Clique em **PUBLISH APP** para sair de Testing.

Preencha também:

| Campo | Valor |
|---|---|
| App name | `White Stone` |
| User support email | um e-mail do domínio |
| App logo | logo da marca (dispara review do Google, leva dias) |
| Application home page | `https://whitestone.living` |
| Privacy policy / Terms of service | URLs públicas no domínio |
| Authorized domains | `whitestone.living` **e** `supabase.co` |
| Developer contact | e-mail de contato |

O **App name** é o que o Google exibe como "Fazer login no serviço …". Sem ele,
o Google cai no host do `redirect_uri` — que é o `gdkzyhvqyqucnbwtsryg.supabase.co`
do print. Ver Correção B (seção 1) para tirar o `supabase.co` de vez.

**Sobre publicar sem verificação:** publicar é imediato. A *verificação* (review
do Google) só é obrigatória para escopos sensíveis, e o nosso app pede apenas
`email`, `profile` e `openid`. Publicado e não verificado, o login funciona
normalmente — aparece só a tela "Google hasn't verified this app", que some
depois do review.

### 2.3 Google Cloud Console → Credentials → OAuth 2.0 Client ID

**Authorized redirect URIs** — exatamente isto, e só isto:

```
https://gdkzyhvqyqucnbwtsryg.supabase.co/auth/v1/callback
```

> **Não confunda com o item 2.1.** Agora existem duas coisas chamadas
> "callback", e elas vão em painéis diferentes:
>
> | O quê | Onde vai | Valor |
> |---|---|---|
> | Redirect URI do Google | Google Cloud → Credentials | `https://gdkzyhvqyqucnbwtsryg.supabase.co/auth/v1/callback` |
> | Redirect URL do app | Supabase → URL Configuration | `https://whitestone.living/auth/callback` |
>
> Trocar os dois de lugar dá `redirect_uri_mismatch` na tela do Google.
>
> O motivo é o desenho do fluxo: quem troca o código com o Google é o Supabase,
> não o nosso site. O Google só conhece o Supabase; o nosso domínio só aparece
> no salto seguinte.

Sem barra no final, sem `http`, sem porta. O Google compara string por string.

### 2.4 Supabase → Authentication → Providers → Google

- **Enabled** ligado (desligado → `Unsupported provider: provider is not enabled`).
- **Client ID** e **Client Secret** copiados do Client ID do passo 2.3.
  Secret errado ou vencido → `invalid_client`.

Depois de salvar, o painel mostra o *Callback URL (for OAuth)* — confira que é o
mesmo string do passo 2.3.

### 2.5 Manual linking (só para vincular conta existente)

Necessário apenas para o botão "Conectar Google" da seção 4 — o login comum não
depende disto.

No painel é o toggle **Manual Linking**, na página Authentication → Providers.
Se a UI tiver mudado de lugar, procure por "linking" nas configurações de Auth;
a chave por trás é `security_manual_linking_enabled` (via Management API), e
`[auth] enable_manual_linking = true` no `config.toml` para ambiente local.

Desligado, o servidor responde `manual_linking_disabled` e a UI mostra o aviso —
não quebra nada, só não vincula.

### 2.6 Checklist resumido

Rodar na ordem; a primeira que falhar é a causa.

| # | Verificar | Onde | Sintoma se estiver errado |
|---|-----------|------|---------------------------|
| 1 | Provider Google **habilitado** | Supabase → Authentication → Providers | `Unsupported provider: provider is not enabled` |
| 2 | Client ID e Client Secret preenchidos | idem | `invalid_client` |
| 3 | Publishing status = **In production** | Google → OAuth consent screen | `access_denied`; deslog a cada 7 dias |
| 4 | Redirect URI do Google = `https://gdkzyhvqyqucnbwtsryg.supabase.co/auth/v1/callback` | Google → Credentials | `redirect_uri_mismatch` |
| 5 | `Site URL` = `https://whitestone.living` | Supabase → Auth → URL Configuration | Falhas aterrissam no domínio errado |
| 6 | `Redirect URLs` inclui `https://whitestone.living/auth/callback` **e** `http://localhost:8080/auth/callback` | idem | Cai na home deslogado; `requested path is invalid` |
| 7 | Manual linking habilitado (só p/ vincular conta) | Supabase → Authentication → Providers | `manual_linking_disabled` |

### 2.7 Como validar que ficou de pé

1. Janela anônima em `http://localhost:8080/login`.
2. "Entrar com Google" → deve aparecer o seletor de conta (é o
   `prompt=select_account`), não um login automático.
3. Autorizar → a URL passa por `localhost:8080/auth/callback#access_token=…` e a
   tela mostra "Concluindo seu login…" por um instante.
4. Fim em `/dashboard`, logado.

Testar também o caminho com destino: abrir `/login?redirect=/anunciar` e entrar
pelo Google deve terminar em `/anunciar`, não em `/dashboard`.

E o caminho de erro: com o provider desligado no painel, o clique agora precisa
mostrar um toast vermelho explicando — se voltar a falhar em silêncio, é
regressão do `AuthErrorWatcher`.

---

## 3. O que já foi corrigido no código

### Rota de callback fixa — a correção do "volta pro site sem nada"

O retorno do provedor agora cai **sempre** em `/auth/callback`
(`src/pages/AuthCallbackPage.tsx`), e o destino real do usuário viaja no
`sessionStorage` (`src/lib/authRedirect.ts`).

Consequência prática para o painel: a allowlist de *Redirect URLs* precisa de
**uma entrada só** por ambiente, em vez de uma por destino possível:

```
https://whitestone.living/auth/callback
http://localhost:8080/auth/callback      (desenvolvimento)
```

Manter também um curinga (`https://whitestone.living/**`) não atrapalha, mas
deixou de ser o que segura o fluxo de pé.

### O erro de OAuth agora aparece em qualquer rota

`src/components/AuthErrorWatcher.tsx` está montado na raiz da aplicação. Antes a
leitura de `error`/`error_description` vivia dentro da tela de login — justamente
a rota onde o usuário **não** cai quando o GoTrue faz o fallback para o Site URL.

A URL é fotografada **uma vez, na carga do módulo**, e a limpeza só acontece
quando havia erro: com `access_token` no hash a URL fica intacta, porque é dela
que o supabase-js tira a sessão. Apagar cedo demais aqui reintroduz exatamente o
login que falha em silêncio.

### Tela de espera com prazo

`/auth/callback` mostra "Concluindo seu login…" enquanto o supabase-js lê os
tokens. Se a sessão não vier em 8 segundos, ele avisa e devolve o usuário para o
login em vez de girar para sempre.

### Outros ajustes

- **`?redirect=` respeitado no login social.** Quem clicava em "anunciar", caía
  no login e entrava pelo Google era jogado em `/dashboard`, perdendo o destino.
- **`prompt=select_account`.** O Google reusava em silêncio a última conta da
  máquina — ruim em computador compartilhado, e atrapalha quem testa o fluxo com
  mais de uma conta.
- **Mensagens traduzidas** para `provider is not enabled`,
  `redirect_uri_mismatch`, `requested path is invalid`, `access_denied`,
  `server_error`, `manual_linking_disabled` e `identity_already_exists`, no lugar
  do texto cru do provedor.
- **Destino pós-login validado.** `//evil.com` era aceito como "caminho
  interno" porque a checagem era só `startsWith("/")`.

Cobertura: `src/test/authRedirect.test.ts` e `src/test/authCallback.test.tsx`.

Nada disso substitui as correções A/B — elas são de painel, não de repositório.

---

## 4. Vincular Google a um cadastro existente

Dois caminhos, e eles resolvem casos diferentes:

### Automático — mesmo e-mail

O Supabase junta as identidades sozinho quando o e-mail devolvido pelo provedor
é **verificado** e bate com o de um usuário existente. Quem se cadastrou com
`fulano@gmail.com` e depois entra com o Google desse mesmo Gmail cai na conta
que já tinha. Não há nada a fazer no código.

Requisito: o cadastro por e-mail e senha precisa estar **confirmado**. Um
cadastro com e-mail pendente de confirmação não é candidato à vinculação.

### Manual — e-mails diferentes

É o caso de quem se registrou com um endereço e usa outro no Google. O automático
não tem como adivinhar a ligação, e ela precisa partir de uma sessão já
autenticada — é o único momento em que o servidor sabe a qual conta vincular.

Na aplicação: **Dashboard → Configurações → Segurança → Contas conectadas**
(`src/components/dashboard/LinkedAccounts.tsx`). O usuário entra por e-mail e
senha, clica em "Conectar Google", autoriza, e passa a entrar pelos dois
caminhos na mesma conta.

Depende de **Manual linking** ligado em Supabase → Authentication → Providers.
Sem isso o servidor responde `manual_linking_disabled` e a UI mostra o aviso.

Desvincular só é oferecido quando existe outra forma de acesso: tirar a última
identidade deixaria a conta sem entrada, e o servidor recusa
(`single_identity_not_deletable`).

---

## 5. Observação sobre o fluxo implícito

O cliente roda com `flowType: 'implicit'` (o padrão do supabase-js) — os tokens
voltam no *fragmento* da URL. **Não trocar para `pkce` sem antes migrar a
recuperação de senha**: `src/pages/ResetPasswordPage.tsx` identifica o fluxo
lendo `type=recovery` do hash, e no PKCE esse hash não existe — o link de
"esqueci minha senha" pararia de funcionar em silêncio.
