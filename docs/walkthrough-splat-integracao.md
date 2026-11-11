# Walkthrough em Gaussian Splat — processo de integração

> **Criado:** 2026-08-09
> **Relaciona-se com:** [tour-imersivo-estrategia.md](./tour-imersivo-estrategia.md) — este documento
> executa o **Tier 3 / Abordagem C** daquele roadmap, que estava estimado em 3-4 meses.
> **Origem do código:** pacote `WS_PLATAFORMA` (auditado e revisado em 2026-08-09,
> 227 testes verdes).

---

## 1. O que é, em um parágrafo

O `WS_MINT.html` é uma camada de experiência que renderiza ambientes em Gaussian
splat com colisor invisível: o visitante **caminha** pelo espaço em primeira
pessoa, mede distâncias reais, atravessa passagens entre cômodos e clica em pinos
de móvel que vão para um carrinho. São ~1.600 linhas de JavaScript cobertas por 44
testes. Ele já fala um protocolo de mensagens de 21 tipos com uma aplicação
hospedeira — inclusive `ws:pronto`, `ws:carregar-imovel`, `ws:carrinho` e
`ws:walkthrough-modelo` e `ws:walkthrough-sessao`.

**No vocabulário deste repositório: é o Tier 3.** O
[tour-imersivo-estrategia.md](./tour-imersivo-estrategia.md#L374) o descreve como
`TIER 3 — Tour interativo [3-4 meses, opcional]`, e a seção 5.2 discute Gaussian
Splatting como "Abordagem C … a tendência 2026-2027". Ele existe e está testado.

---

## 2. Decisões tomadas

| # | Decisão | Escolha |
|---|---|---|
| 1 | Conteúdo do card na home | **Demonstração da tecnologia, rotulada como tal** — não um imóvel do catálogo |
| 2 | Arquitetura | **Iframe agora, port condicionado a evidência** (Rota C da auditoria) |
| 3 | `PlayCanvas3DTour` | **Substituído** pelo walkthrough |

Sobre a decisão 1: os três mundos que a camada carrega hoje são **gerados por IA**.
O manifesto do pacote é explícito — *"Ambiente GERADO, não capturado. Vale para
lançamento e decorado. Nunca para representar imóvel real à venda."* O card
precisa dizer que é demonstração da experiência, e o selo de *representação
ilustrativa* que a camada já traz na tela não é suficiente sozinho: ele explica o
que a pessoa está vendo **depois** que ela entrou. O card explica **antes**.

Sobre a decisão 2: a Rota C significa que as fases 0 a 4 abaixo são idênticas às
de um port futuro. O contrato de mensagens é a fronteira, e ele não muda se um dia
o iframe virar `WalkthroughEngine`. Os três gatilhos que justificariam portar
estão na seção 9.

---

## 3. Estado do terreno — o que a auditoria do repositório encontrou

Quatro fatos que mudam o plano e precisam estar escritos:

**3.1 · `ImmersiveTour.tsx` é código morto.** São 578 linhas e **nenhum arquivo o
importa**. O [tour-imersivo-estrategia.md](./tour-imersivo-estrategia.md#L384)
diz que para acrescentar um tier *"basta acrescentar os tipos no enum
`tour_image_type` e os renderers correspondentes"* — mas o componente que faria
esse roteamento saiu de uso. A costura documentada não existe mais na prática.

**3.2 · O enum é por imagem; um walkthrough é por imóvel.**
`property_images.tour_type ∈ {flat, panorama360, depth_2_5d}` classifica **uma
foto**. Um walkthrough tem vários cômodos, um grafo de passagens entre eles e uma
calibração por ambiente. Não cabe numa coluna de `property_images`. Precisa de
tabela própria — seção 7.

**3.3 · O slot já está ocupado, e com um defeito conhecido.**
[`PropertyDetail.tsx:276`](../src/pages/PropertyDetail.tsx#L276) monta
`PlayCanvas3DTour` passando `propertyTitle={property.title}`, mas a configuração
padrão é `visthetiqueApartmentConfig` — um apartamento genérico de licença CC-BY.
**A tela mostra um apartamento qualquer sob o nome do imóvel do cliente.** É
exatamente a classe de problema que o selo de representação ilustrativa existe
para impedir, e o próprio comentário no código chama aquilo de "protótipo".
Substituir resolve isso de quebra.

**3.4 · O padrão de casa para 3D é port nativo.** O Mundo 3D foi portado:
`WorldEngine` (three.js imperativo em `src/lib/world3d/engine/`), `useWorldEngine`
como ponte e HUD em React. **O iframe desvia desse padrão** — é a escolha certa
para agora, pelas razões da seção 9, mas é um desvio consciente e deve ser
registrado como tal, não descoberto por alguém daqui a seis meses.

---

## 4. Fase 0 — Bloqueantes de plataforma

Nada abaixo funciona sem estes três. **São eles que decidem se a integração é
segura ou se ela entrega a sessão dos usuários.**

### 4.1 · O subdomínio não é higiene, é requisito

[`src/integrations/supabase/client.ts:13`](../src/integrations/supabase/client.ts#L13)
configura `storage: localStorage`. **O JWT de sessão do usuário logado vive no
`localStorage` da origem da aplicação.**

O `WsCamada.tsx` precisa de `sandbox="allow-same-origin"` — sem isso o contexto
WebGL e o `fetch` dos mundos não funcionam. Com iframe **na mesma origem** e
`allow-same-origin`, qualquer script rodando dentro da camada lê
`localStorage` e, com ele, o token de sessão.

E a camada carrega Three.js e Spark de **CDN de terceiros** (unpkg, esm.sh). Os
hashes de SRI no import map cobrem o primeiro salto; o segundo salto do esm.sh
não é coberto. O cenário concreto:

> Um módulo comprometido no CDN → executa dentro do iframe → lê `localStorage` →
> exfiltra o JWT de **todo usuário logado que abrir o tour**.

Com origem separada, a política de mesma origem do navegador barra isso na raiz:
o script simplesmente não alcança o `localStorage` da aplicação. A diferença entre
as duas topologias é a diferença entre "um incidente de CDN degrada uma vista 3D"
e "um incidente de CDN entrega contas de usuário".

**Ação — e ela NÃO exige DNS próprio.**

A propriedade de que precisamos é *outra origem*, não *um subdomínio da marca*.
No Cloudflare Pages isso sai de graça: publique as camadas num **segundo
projeto** e use o `<projeto>.pages.dev` que ele já ganha.

```
Projeto 1 (aplicação)   build: npm run build           saída: dist
Projeto 2 (camadas)     build: npm run build:camadas   saída: dist-camadas

ORIGEM_APP     = https://whitestone.living     # e https://mafuz.com.br
ORIGEM_CAMADAS = https://ws-camadas.pages.dev  # VITE_ORIGEM_CAMADAS
```

`ws-camadas.pages.dev` é uma origem distinta de `whitestone.living` — o
`localStorage` da aplicação fica fora de alcance, que era o ponto inteiro. E
como `pages.dev` é sufixo público, dois projetos Pages nem compartilham "site"
para efeito de cookies: o isolamento é mais forte que o de um subdomínio da
própria marca, não mais fraco.

Trocar depois para `camadas.whitestone.living` é adicionar o domínio no painel
do projeto 2 e mudar **uma** variável de ambiente. Nada no código muda.

> **Preview deploys.** Cada preview da aplicação ganha uma origem nova
> (`<hash>.<projeto>.pages.dev`) que não está no `frame-ancestors` — o iframe
> será bloqueado ali. É deliberado: liberar `*.pages.dev` deixaria qualquer
> conta Cloudflare embutir e comandar a camada. Para testar em preview, publique
> um projeto de camadas de staging com aquela origem na lista.

#### O que está no ar hoje (2026-08-09)

| | Origem | Serve |
|---|---|---|
| Aplicação | `https://white-stone.pages.dev` | o SPA |
| Camadas | `https://worker-tour3d.pages.dev` | `WS_MINT`, `WS_MUNDO`, `WS_REAL`, `WS_STUDIO`, `WS_ATELIER` na raiz |

São dois projetos Pages distintos, que é a propriedade de que a §4.1 precisa: o
`localStorage` da aplicação está fora do alcance da camada. Os domínios de marca
(`whitestone.living`, `mafuz.com.br`) resolvem no DNS mas ainda não respondem em
HTTPS — enquanto isso, `white-stone.pages.dev` é a origem real e precisa estar
nas duas listas.

**São duas listas, e errar uma só troca o sintoma.** As duas moram no pacote das
camadas (`ws-exp`), e **nenhuma das duas fica no arquivo que vai ao ar**:

| Lista | Fonte a editar | Artefato gerado | O que decide | Sintoma se faltar |
|---|---|---|---|---|
| `frame-ancestors` | `07-referencia/publicar-camadas.mjs` | `publicar-camadas/_headers` | se o iframe **carrega** | erro de CSP no console, tela vazia |
| `ORIGENS_APP` | `02-camadas/walkthrough/WS_MINT.html` | `publicar-camadas/WS_MINT.html` | se as mensagens são **entregues** | carrega e trava em "preparando a experiência" — sem erro, até o aviso de 20 s |

`publicar-camadas/` inteiro é saída de `npm run publicar:camadas`: o `_headers` é
reescrito a cada execução a partir da constante `ORIGENS_APP` do script, e os
HTML são copiados da árvore-fonte. **Editar o artefato não sobrevive à próxima
publicação** — e é uma edição que some sem reclamar, porque o script sobrescreve
em silêncio.

O script confere se as duas listas concordam, mas historicamente só num sentido:
origem no cabeçalho que a camada recusa (o caso que trava em "carregando").
O sentido inverso — origem na camada que o cabeçalho não libera — agora emite
aviso. Ele não reprova, porque staging pode estar ali de propósito; é o sentido
que passou despercebido em 2026-08-09 e custou dois deploys.

> **Desenvolvimento não entra nessas listas.** Acrescentar `http://localhost:8080`
> ao `frame-ancestors` de produção afrouxaria a produção para sempre por causa de
> uma conveniência local. O caminho é o `.env.development` do app, que deixa
> `VITE_ORIGEM_CAMADAS` vazio: as camadas passam a sair de `public/camadas/`, na
> mesma origem, e a moldura mostra o aviso âmbar. `vite build` não lê aquele
> arquivo, então a produção continua vindo do `.env`.

Do lado da camada, `WS_MINT.html` já valida origem contra uma lista constante no
código (`ORIGENS_APP`) — basta incluir os domínios das duas marcas. Do lado da
aplicação, `WsBridge` exige a origem exata e falha ruidosamente sem ela.

E o cabeçalho precisa acompanhar: `X-Frame-Options: SAMEORIGIN` **deixa de valer**
quando as origens divergem. Trocar por:

```
Content-Security-Policy: frame-ancestors https://whitestone.living https://mafuz.com.br
```

### 4.2 · O catch-all do SPA engole o HTML da camada

`public/_redirects` é:

```
/*  /index.html  200
```

Se as camadas forem servidas por este mesmo domínio (rota de contingência, caso o
subdomínio demore), **qualquer caminho devolve o shell do SPA** — o iframe carrega
a home dentro dele mesmo. A regra precisa vir **antes** do catch-all:

```
/camadas/*  /camadas/:splat  200
/*          /index.html      200
```

Com subdomínio próprio (4.1), o problema desaparece: outro host, outro
`_redirects`.

### 4.3 · O service worker também intercepta

[`vite.config.ts`](../vite.config.ts) tem `VitePWA` com
`navigateFallbackDenylist: [/^\/~oauth/]` — só o oauth escapa do fallback — e
`globPatterns: ["**/*.{js,css,html,...}"]`, que **pré-cacheia todo HTML**. Uma
camada servida do mesmo domínio seria pré-cacheada e servida pelo SW com o
fallback do SPA, inclusive offline, inclusive depois de o arquivo real mudar.

Com subdomínio, o SW não tem escopo sobre a camada e nada disso se aplica. Se por
qualquer razão a camada ficar no mesmo domínio, é obrigatório:

```ts
workbox: {
  navigateFallbackDenylist: [/^\/~oauth/, /^\/camadas\//],
  globIgnores: ["camadas/**"],
}
```

### 4.4 · Os mundos precisam sair do CDN da Mint

Hoje os três `.rad` vêm de `cdn.mint.gg`, ~42 MB cada, com o `Access-Control-Allow-Origin`
do fornecedor. Para produção eles vão para object storage próprio (Supabase Storage
ou R2), com hash no nome e `immutable` — o
[MANIFESTO-MUNDOS.md](../../ws-exp/06-assets/MANIFESTO-MUNDOS.md) do pacote traz
os cabeçalhos. Enquanto forem servidos pela Mint, a camada depende de um
fornecedor para existir, e o CORS precisa liberar `camadas.whitestone.living`.

> **Atenção ao limite do Supabase Storage: 50 MB por arquivo.** Um `.rad` de 42 MB
> passa, mas por pouco. R2 ou S3 são a escolha mais segura para os mundos.

**Critério de pronto da Fase 0:** a camada abre em `camadas.whitestone.living`
dentro de um iframe na aplicação; uma mensagem forjada de outra origem é ignorada;
um `console.log(localStorage)` dentro da camada não enxerga a sessão do app.

---

## 5. Fase 1 — O card de prévia na home

### 5.1 · A regra que decide o desenho

**A prévia não pode ser WebGL.** Três razões, todas verificadas:

1. A home é a página de LCP do site. Um contexto WebGL no primeiro dobra custa
   segundos no carregamento.
2. A auditoria mediu: um iframe com 1,2 M de gaussianas encosta no teto de memória
   de aba do Safari iOS. Na home, com o resto da página junto, é pior.
3. Navegadores limitam contextos WebGL e descartam o mais antigo **sem avisar** —
   a camada volta em tela preta depois. Um preview vivo na home consome esse
   orçamento sem entregar nada.

A prévia é **imagem**. O 3D só existe depois do clique.

### 5.2 · Os assets já existem

Cada ambiente do `WS_MINT.html` já declara uma capa:

```js
capa: 'https://cdn.mint.gg/worlds/sao-paulo-living-room-thumbnail-e749499dd08d423f.webp'
```

São `.webp` de thumbnail. Para a home, o ideal é um **vídeo curto** (4-6 s, loop,
`muted`, `playsInline`, `preload="none"`, com `poster`) gravado percorrendo o
ambiente — o botão "Render" da própria camada exporta quadros em alta resolução.
Isso comunica "isto anda" de um jeito que a imagem estática não comunica.

Ordem de esforço: começar com a capa `.webp` (zero produção), trocar por vídeo
quando houver.

### 5.3 · Componentes a construir

```
src/components/walkthrough/
├── WalkthroughPreviewCard.tsx     o card — imagem/vídeo, sem WebGL
├── WalkthroughExperience.tsx      o full-screen que monta o iframe
├── WalkthroughProvider.tsx        contexto: UMA experiência montada por vez
├── useWalkthrough.ts              hook de abertura a partir de qualquer seção
└── ws-bridge.ts                   barramento (portado de 03-contrato/ws-bridge.js)
```

O `WsCamada.tsx` do pacote entra como base do `WalkthroughExperience`, adaptado
aos componentes de UI do repo (shadcn `Dialog`, `sonner` para toast) em vez dos
placeholders que ele traz.

### 5.4 · Onde entra na home

[`src/pages/Index.tsx`](../src/pages/Index.tsx) tem as seções em sequência. O lugar
natural é **depois de `<RecommendedProperties />`** — abaixo da dobra, sem
competir com o hero nem com a grade de imóveis, e antes de `<PlansSection />`:

```tsx
<RecommendedProperties />

{/* Tier 3 — walkthrough em splat. Demonstração da experiência, não do catálogo. */}
<WalkthroughShowcaseSection />

<PlansSection />
```

### 5.5 · O texto do card — e por que ele importa

O card **não pode** sugerir que aquilo é um imóvel à venda. Proposta:

> **EXPERIÊNCIA IMERSIVA**
> Caminhe pelo imóvel, sem sair daqui
> Ambiente de demonstração em captura volumétrica. Ande em primeira pessoa, meça
> distâncias reais e passe de um cômodo a outro.
> `[ Entrar na experiência ]`
> *Ambiente de demonstração gerado — não representa imóvel do catálogo.*

A última linha é obrigatória enquanto o conteúdo for gerado (decisão 1). No dia em
que o card apontar para um imóvel real capturado, ela é substituída pelo selo de
representação ilustrativa comum.

---

## 6. Fase 2 — Reuso em diferentes seções

O pedido é que isso sirva na home agora e em outros lugares depois. Duas coisas
resolvem, e elas resolvem também um problema de GPU.

### 6.1 · Um provider, uma instância

`WalkthroughProvider` fica em `App.tsx`, ao lado dos outros providers. Ele mantém
**no máximo uma** experiência montada — a regra dos contextos WebGL da seção 5.1
não é só sobre a home, é global. Qualquer seção pede a abertura pelo hook:

```tsx
// em qualquer lugar da aplicação
const { abrir } = useWalkthrough();

<WalkthroughPreviewCard
  ambiente="penthouse-marmore"
  onClick={() => abrir({ ambiente: "penthouse-marmore", origem: "home" })}
/>
```

O `origem` alimenta `property_access_events` — é o que permite saber de onde veio
o interesse sem instrumentar cada chamada.

### 6.2 · Os pontos de reuso previstos

| Seção | Card mostra | Ao clicar |
|---|---|---|
| Home | ambiente de demonstração | experiência em tela cheia |
| `PropertyDetail` | o walkthrough **daquele imóvel**; sem captura, a demonstração rotulada | tour do imóvel real, ou a demonstração (Fase 4) |
| `MapSearchPage` | badge no card do imóvel com walkthrough | idem |
| `ListPropertyPage` (anunciar) | a demonstração, compacta, como oferta de serviço | experiência por cima do formulário; fechar volta ao passo (8.2) |
| `DashboardPage` (corretor) | os walkthroughs dos imóveis dele | modo autoria: criar passagens e pinos |
| `MarketplacePage` | filtro "com walkthrough" | idem |

O mesmo par card + experiência serve os cinco. A diferença é só o que se passa em
`ws:carregar-imovel`.

---

## 7. Fase 3 — Reuso entre sessões do usuário

Duas coisas diferentes precisam sobreviver, e elas têm donos diferentes.

### 7.1 · A autoria — o que o corretor construiu

Passagens entre cômodos, pinos de móvel com preço, e a calibração de escala de
cada ambiente. É trabalho humano e **não se recupera se for perdido**. A camada
emite em `ws:walkthrough-modelo`, com debounce de 1,5 s.

```sql
create table walkthrough_modelos (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid references properties(id) on delete cascade,
  autor_id    uuid references auth.users(id),
  versao      integer not null default 1,
  -- { v, ambientes[], passagens[{de,para,x,y,z}], pinos[{ambiente,x,y,z,movel}] }
  modelo      jsonb not null,
  criado_em   timestamptz not null default now(),
  unique (property_id, versao)
);
create index on walkthrough_modelos (property_id, versao desc);
```

Versionado, nunca sobrescrito — mesma disciplina que o doc de tiers já aplica a
`property_images`.

O formato é **achatado de propósito**: cada passagem carrega o ambiente de origem
em `de`, em vez de ficar aninhada dentro dele. É assim que o grafo de cômodos vira
linha de tabela e fica consultável ("quantos imóveis têm mais de 3 cômodos
ligados?").

### 7.2 · A visita — onde o visitante parou

Diferente da autoria: é descartável, mas é o que faz a segunda visita parecer
continuação e não recomeço.

```sql
create table walkthrough_sessoes (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid references properties(id) on delete cascade,
  usuario_id    uuid references auth.users(id),      -- nulo = anônimo
  anon_id       text,                                 -- id de dispositivo
  ambiente_id   text,                                 -- onde parou
  camera        jsonb,                                -- posição e orientação
  atencao       jsonb,                                -- { "sala": 88, "cozinha": 41 }
  carrinho      jsonb,
  duracao_s     integer,
  atualizado_em timestamptz not null default now()
);
```

Anônimo grava em `localStorage` com um `anon_id`; ao logar, a linha é reconciliada
pelo `anon_id`. É o mesmo padrão que o repo já usa em `RecommendedProperties` para
recomendar a quem não está logado.

**`atencao` é o campo que vale dinheiro.** Quanto tempo a pessoa passou em cada
cômodo é sinal de intenção que nenhum portal do mercado tem, e é matéria-prima
direta para o WSI e para a qualificação de lead. Hoje o `WS_MINT.html` **não mede
isso** — o Tour 360 mede (`PANO.atencao`), o walkthrough não. É trabalho pequeno e
está listado na seção 10.

> **LGPD.** `atencao` e `carrinho` associados a um usuário identificado são dado
> pessoal de comportamento. Não podem trafegar em URL nem ir para log de cliente,
> e o consentimento precisa estar registrado antes de associar ao `usuario_id`.
> Anônimo com `anon_id` de dispositivo é a forma segura de coletar antes do login.

### 7.3 · A telemetria de atenção — feita

O Tour 360 media atenção por estação desde sempre; o walkthrough não media nada.
Era a lacuna mais cara do sistema, porque o walkthrough é justamente a camada
onde a pessoa **passa tempo**. Está implementado e emitido em
`ws:walkthrough-sessao`, a cada ~15 s, ao mudar o carrinho e ao sair da página.

```json
{ "atencao": { "Sala": 88, "Cozinha": 41 },
  "tempoTotalS": 192,
  "ambienteId": "cozinha",
  "camera": { "x": 1.4, "y": 1.6, "z": -2.2, "yaw": 0.8, "pitch": -0.1 } }
```

**São segundos de atenção *ativa*, e é isso que os torna comparáveis entre
imóveis.** Duas travas fazem essa diferença, e as duas têm teste que executa o
cronômetro com relógio controlado:

1. **O relógio para quando a aba some.** Sem isso, uma aba esquecida aberta a
   noite inteira grava oito horas na sala e inutiliza a comparação para toda a
   base — o imóvel com o visitante mais distraído viraria o mais desejado.
2. **O relógio para depois de 45 s sem interação.** Presença não é atenção. Quem
   levanta para atender o telefone com o tour aberto viraria o lead mais quente
   da base.

Uma decisão que não é óbvia: ao fechar por ociosidade, o trecho é creditado até
**o último input mais a carência**, não até o último input seco. Entrar num
cômodo e olhar em volta por vinte segundos sem tocar em nada *é* atenção —
cortar no último clique jogaria fora justamente a observação parada, que num
tour é o comportamento mais valioso que existe. A primeira implementação
creditava até *agora*, o que fazia dez minutos de ausência entrarem como
atenção; foi o teste comportamental que pegou.

`camera` é o que permite retomar a visita onde parou. `ws:pedir-sessao` força a
emissão antes de desmontar o iframe — sem ele perdem-se até 15 s do último
trecho, que é exatamente o que a pessoa estava vendo quando decidiu sair.

### 7.4 · O que já está pronto do lado da camada

`ws:walkthrough-modelo` e `ws:pedir-walkthrough` já existem e estão no schema
JSON. `ws:carregar-imovel` aceita o modelo salvo de volta no campo `walkthrough` e
restaura passagens, pinos e calibração. Há teste que executa o ciclo completo
salvar → zerar → restaurar. **Falta só o lado do banco.**

---

## 8. Fase 4 — Substituir o `PlayCanvas3DTour`

Decisão 3. O que sai e o que entra:

| Sai | Entra |
|---|---|
| `src/components/tour-3d/PlayCanvas3DTour.tsx` (36 KB) | `WalkthroughExperience` |
| `tour3dConfig.ts` + `sceneLayout.ts` | `ws:carregar-imovel` com a mídia do imóvel |
| dependência `playcanvas` | nenhuma (a camada é iframe) |
| apartamento genérico CC-BY sob o nome do imóvel | o imóvel real, ou uma recusa explícita |

O gatilho `showWalkthrough3D` e a chamada
`trackPropertyAccess(property.id, "tour_3d")` em
[`PropertyDetail.tsx:192`](../src/pages/PropertyDetail.tsx#L192) **permanecem** —
a telemetria já está no lugar certo.

**O comportamento quando não há captura muda, e é uma melhoria:** hoje abre um
apartamento genérico. A camada revisada, ao receber `ws:carregar-imovel` sem
mídia, diz na tela que o imóvel não tem walkthrough capturado, em vez de mostrar
outro espaço. Do lado do React, a consequência é que o botão de tour 3D só deve
aparecer para imóveis que **têm** walkthrough — o que é uma consulta a mais e uma
promessa a menos.

### 8.1 · A seção na página, e o que ela faz sem captura

Os botões sozinhos deixavam o recurso invisível: enquanto `walkthrough_ambientes`
estiver vazia, eles não aparecem em imóvel nenhum, e ninguém no site descobre que
a experiência existe. [`WalkthroughImovelSection`](../src/components/walkthrough/WalkthroughImovelSection.tsx)
é o lugar onde ela se explica, entre "Sobre o Imóvel" e os diferenciais.

| | Card mostra | Ao entrar | Telemetria |
|---|---|---|---|
| Com captura | os cômodos do imóvel, o peso da visita, se dá para medir | `imovel` real, `demonstracao: false` | `tour_3d` pelo provider |
| Sem captura | ambiente gerado, com selo e ressalva **antes** do clique | `IMOVEL_PADRAO`, `demonstracao: true` | `tour_3d` do imóvel da página, `demonstracao: true` |

A linha de baixo é a que precisa de cuidado, e ela **não** contraria a seção 11.
O ambiente gerado nunca aparece sob o nome do imóvel: o card não usa o título do
imóvel, a ressalva diz que aquilo não representa este imóvel, e a abertura manda
`IMOVEL_PADRAO` — é essa flag que faz a moldura da experiência repetir o aviso lá
dentro. Há teste que falha se o nome do imóvel vazar para o card ou para o
`title` do iframe da demonstração.

O evento extra existe porque o provider registra pelo id do que foi **aberto**, e
o da demonstração não é UUID — sem a chamada à parte, "quem estava vendo este
imóvel quis ver como o tour funciona" se perderia. É o número que responde quais
imóveis capturar primeiro.

> Para desligar a demonstração e voltar ao critério estrito da fase 4 — sem
> captura, nada aparece — basta a seção retornar `null` quando `temCaptura` for
> falso. É uma linha, e é decisão de produto, não de arquitetura.

### 8.2 · A oferta no fluxo de anunciar

Nas telas do visitante o walkthrough é conteúdo. Em
[`/anunciar`](../src/pages/ListPropertyPage.tsx) ele é **serviço**: quem está
cadastrando não tem captura, e o que decide se ele quer uma é ver a experiência
andando. Por isso a demonstração vem junto da oferta, em
[`WalkthroughOfertaCaptura`](../src/components/walkthrough/WalkthroughOfertaCaptura.tsx),
num passo próprio entre **Fotos** e **Revisão** — é a mesma pergunta das fotos,
como o imóvel vai ser mostrado.

O passo é opcional por construção: `validateStep` cai no `default: return true`,
então nada bloqueia o Continuar. O card usa a variante `compacto` do
`WalkthroughPreviewCard` — uma faixa horizontal, não o painel 21/9 da home. Num
formulário, um painel de meia tela empurra o botão de continuar para fora da
vista, e um passo que parece uma parede parece obrigatório.

**Abrir a demonstração não pode custar o formulário.** É a regra que manda no
desenho, e ela decide contra a rota: a experiência é uma camada `fixed` montada
pelo provider, que vive acima das `Routes` em `App.tsx`. A página por baixo
continua montada, com passo, campos e fotos onde estavam; fechar devolve a
pessoa ao mesmo ponto. Navegar para `/walkthrough` desmontaria tudo. Há teste que
preenche um campo, abre, fecha e confere o campo — ele falha se alguém trocar a
camada por uma navegação.

Uma coisa a mais era necessária para o "volta exatamente para onde estava": a
camada cobre a tela, mas a página continuava rolando atrás dela. `WalkthroughExperience`
agora trava `body.overflow` enquanto está aberta e devolve o valor anterior ao
desmontar — sem isso, um scroll de trackpad durante o tour fazia quem fechava
voltar em outro ponto do formulário. Vale para todas as telas, não só esta.

**O opt-in vira linha de tabela.** Sem isso a oferta é decoração: ninguém é
procurado depois. `walkthrough_solicitacoes` ([migração](../supabase/migrations/20260809160000_walkthrough_solicitacoes.sql))
é fila comercial, não atributo do imóvel — uma coluna `quer_captura` em
`properties` responde "quer?" e não responde "já foi procurado?", que é a única
pergunta que a equipe faz a partir do segundo dia. O índice parcial impede dois
pedidos abertos para o mesmo imóvel, e o contato é **copiado** do formulário:
quem anuncia costuma ser o proprietário, e o telefone que ele deixou no anúncio
é o que ele quer que toque.

A gravação é best-effort e vem depois do `insert` do imóvel — perder o anúncio
inteiro porque a fila comercial falhou seria trocar o essencial pelo acessório.
O aviso no Slack leva `wants_walkthrough`; é ele que faz alguém olhar a fila no
mesmo dia.

> Ver o tour **não** marca o pedido. São duas decisões, e há teste para isso:
> curiosidade não é contratação.

Enquanto os 8 mil imóveis sem captura existirem, eles continuam com Tier 1 (2.5D)
e Tier 0 (galeria), que é exatamente o que o roadmap de tiers prevê: camadas
aditivas, não substitutivas.

---

## 9. Por que iframe agora, e o que faria mudar de ideia

**A favor do iframe, hoje:**

- Os 220 testes do pacote continuam válidos **sem alteração**. Eles são a
  especificação executável de comportamento que nenhum documento descreve —
  física de caminhada, ordem de carregamento das páginas de LOD, o vigia de tela
  preta.
- Isolamento de falha: um erro de JavaScript dentro da camada não derruba a
  aplicação. Hoje, no `PlayCanvas3DTour`, derrubaria.
- Isolamento de versão: a camada usa `three@0.184` + Spark 2.1; o repositório usa
  `three@0.182`. São compatíveis no papel (o Spark exige ≥ 0.180), mas "compatível
  no papel" e "testado" são coisas diferentes, e o iframe torna a pergunta
  irrelevante.
- Esforço: uma fração do port, porque não há tradução de código — só a casca
  React e a fronteira de mensagens, que precisariam existir de qualquer jeito.

**Os três gatilhos que justificariam portar** — nenhum é verdade hoje:

1. O contrato passar de ~30 tipos de mensagem. São 21.
2. A latência de ida e volta aparecer no perfil de performance como gargalo real.
   A interação é episódica: abrir, carregar, salvar, sair.
3. Ser necessário compartilhar estado **a cada quadro** — sincronizar câmera ou
   seleção em tempo real com a UI React.

Se algum virar verdade, o port é para o padrão `WorldEngine` já estabelecido em
`src/lib/world3d/`, e **os testes precisam ser portados antes, não depois**.

---

## 10. Sequência e critérios de pronto

**Estado em 2026-08-09: fases 1 a 4 implementadas, 60 testes verdes.** A fase 0
depende de DNS e de cabeçalhos no provedor — a parte em código está pronta e
travada por teste; a entrada de DNS é o que falta.

| Fase | Entrega | Pronto quando |
|---|---|---|
| **0** ⏳ | Subdomínio, CSP, SW, mundos em storage próprio | a camada abre em `camadas.…` dentro do app; mensagem forjada é ignorada; a camada não enxerga o `localStorage` do app |
| **1** ✅ | Card na home + experiência em tela cheia | o card carrega sem WebGL; o clique abre o tour; o Lighthouse da home não regride |
| **2** ✅ | Provider + hook reutilizáveis | duas seções diferentes abrem a mesma experiência; nunca há dois iframes montados |
| **3** ✅ | Persistência de autoria e de visita | passagens criadas sobrevivem ao F5 **e** a trocar de dispositivo; visitante volta onde parou |
| **4** ✅ | Substituição do PlayCanvas no PropertyDetail | imóvel com captura abre o walkthrough; sem captura, o botão não aparece |

As fases são sequenciais por dependência, não por calendário: a 1 precisa da
origem resolvida na 0, a 3 precisa do card da 1 para ter o que medir, e a 4
precisa da 3 para não perder a autoria dos imóveis que já tiverem captura.

**A 0 é a única bloqueante de verdade.** Enquanto a camada estiver na mesma
origem da aplicação, nada disso deveria ir ao ar — pelo motivo da seção 4.1.

### Trabalho pequeno que não cabe nas fases mas precisa acontecer

- ~~**Telemetria de atenção por cômodo no walkthrough.**~~ **Feito.** A camada
  agora mede segundos de atenção **ativa** por cômodo e emite em
  `ws:walkthrough-sessao`. O relógio para com a aba oculta e com 45 s sem
  interação — sem as duas travas o número não seria comparável entre imóveis.
  Ver seção 7.3.
- **`ws:lead` no walkthrough.** Quem emite hoje é o Studio. O walkthrough é onde a
  pessoa passa tempo — é lá que o formulário de contato faz mais sentido.
- **Origem validada nas outras quatro camadas.** Mundo, Studio, Tour e Atelier
  ainda fazem `postMessage(carga, '*')`. O padrão está no `WS_MINT.html`. Só vira
  urgente quando alguma delas for embutida.

---

## 11. O que NÃO fazer

- **Não** montar preview WebGL na home. Seção 5.1.
- **Não** servir a camada da mesma origem da aplicação. Seção 4.1 — é a sessão do
  usuário que está em jogo.
- **Não** esconder a camada com `display:none` ao trocar de rota. O contexto WebGL
  continua vivo e o navegador descarta o mais antigo sem avisar. Desmontar de
  verdade.
- **Não** desligar `enableLod` no renderer de splats. Num arquivo `.rad` paginado
  o LOD é o **mecanismo de entrega**, não um filtro de qualidade: desligá-lo
  esvazia a cena e deixa a tela preta enquanto o colisor continua desenhando. Há
  teste que proíbe.
- **Não** apresentar ambiente gerado como imóvel à venda, em nenhuma tela.
- **Não** portar para React antes de um dos três gatilhos da seção 9 acontecer.
```


---

## 12. O que foi construído

| Arquivo | Papel |
|---|---|
| [`src/components/walkthrough/wsBridge.ts`](../src/components/walkthrough/wsBridge.ts) | barramento: valida origem e fonte, enfileira comandos, timeout explícito |
| [`src/components/walkthrough/WalkthroughExperience.tsx`](../src/components/walkthrough/WalkthroughExperience.tsx) | a tela cheia; único ponto de contato com o mundo Three.js |
| [`src/components/walkthrough/WalkthroughPreviewCard.tsx`](../src/components/walkthrough/WalkthroughPreviewCard.tsx) | o card — imagem/vídeo, nenhum WebGL |
| [`src/components/walkthrough/WalkthroughProvider.tsx`](../src/components/walkthrough/WalkthroughProvider.tsx) | dono único da experiência + `useWalkthrough()` |
| [`src/components/walkthrough/WalkthroughShowcaseSection.tsx`](../src/components/walkthrough/WalkthroughShowcaseSection.tsx) | a seção da home |
| [`src/components/walkthrough/WalkthroughImovelSection.tsx`](../src/components/walkthrough/WalkthroughImovelSection.tsx) | a seção da página do imóvel — captura real ou demonstração rotulada (8.1) |
| [`src/components/walkthrough/WalkthroughOfertaCaptura.tsx`](../src/components/walkthrough/WalkthroughOfertaCaptura.tsx) | a oferta do serviço no fluxo de anunciar + card compacto (8.2) |
| [`supabase/migrations/20260809160000_walkthrough_solicitacoes.sql`](../supabase/migrations/20260809160000_walkthrough_solicitacoes.sql) | a fila de pedidos de captura |
| [`src/lib/walkthrough/padrao.ts`](../src/lib/walkthrough/padrao.ts) | o imóvel padrão e seus cômodos |
| [`src/lib/walkthrough/persistencia.ts`](../src/lib/walkthrough/persistencia.ts) | autoria e visita, local + Supabase |
| [`src/hooks/useWalkthroughImovel.ts`](../src/hooks/useWalkthroughImovel.ts) | "este imóvel tem walkthrough?" |
| [`supabase/migrations/20260809120000_walkthrough_splat.sql`](../supabase/migrations/20260809120000_walkthrough_splat.sql) | 3 tabelas, RLS e a reconciliação anônimo → conta |
| [`scripts/sync-camadas.mjs`](../scripts/sync-camadas.mjs) | copia as camadas do pacote para `public/camadas/` |

Testes: `walkthroughBridge` (15), `walkthroughProvider` (11), `walkthroughPadrao`
(9), `walkthroughPlataforma` (7), `walkthroughImovelSection` (10),
`walkthroughOfertaCaptura` (7). Os de plataforma existem porque `_redirects` e
o service worker regridem sem sintoma visível — o iframe passa a carregar a home
dentro dele mesmo, sem erro no console.

### O que ainda não existe

- **A entrada de DNS de `camadas.<dominio>`** e o `Content-Security-Policy:
  frame-ancestors` no provedor. Sem isso, publicar expõe a sessão dos usuários.
- **Os mundos ainda vêm do `cdn.mint.gg`.** Seção 4.4.
- **Nenhum imóvel do catálogo tem captura.** A tabela `walkthrough_ambientes`
  está vazia, então os botões de walkthrough não aparecem em nenhum imóvel — que
  é o comportamento correto, e não um bug. A seção da página do imóvel (8.1)
  cobre esse vazio com a demonstração rotulada; é ela que faz o recurso existir
  em tela antes da primeira captura.
- **A UI de captura no dashboard do corretor.** Hoje popular
  `walkthrough_ambientes` é trabalho de SQL.
