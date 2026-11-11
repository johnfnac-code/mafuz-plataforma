# WS Studio 3D — integração

> Irmão de [`walkthrough-splat-integracao.md`](walkthrough-splat-integracao.md).
> O que já está explicado lá — por que a camada vive em outra origem, como o
> barramento funciona, por que um contexto WebGL por vez — vale igual aqui e
> não se repete. Este documento cobre o que é **diferente no Studio**.

---

## 1 · A diferença que organiza tudo

| | Walkthrough | Studio |
|---|---|---|
| O imóvel | **consome** uma captura | **produz** um projeto |
| Motor | three 0.184 + Spark | three 0.170 |
| Peso | 84 KB + dezenas de MB por streaming | 731 KB, sem asset pesado |
| Evento que importa | `ws:walkthrough-sessao` (atenção) | `ws:space-model` (autoria) |
| Se o dado se perder | a próxima visita reconstrói | **não se recupera** |

A última linha é a que muda as decisões de engenharia. A atenção medida numa
visita perdida volta na visita seguinte; uma planta desenhada e não gravada
está perdida para sempre. Por isso o Studio tem autosave, gravação versionada,
e um fechamento que espera pela última versão antes de desmontar o iframe.

---

## 2 · O fluxo

```
whitestone.living                        ws-camadas.pages.dev
(React + Supabase)                       (WS_STUDIO.html + three 0.170)
      │
      │  useStudio().abrir({ imovel, space })
      ├─► monta <iframe>
      │                       ◄── ws:pronto            "estou de pé"  (camada: studio)
      ├─► ws:carregar-imovel ──►                       imóvel + projeto salvo
      │
      │        … o usuário desenha …
      │                       ◄── ws:space-model       a cada 2,5 s de edição
      ├─ grava versão (estrangulado a 1 por 30 s)
      │                       ◄── ws:carrinho          → carrinho_eventos
      │                       ◄── ws:atelier-movel     → studio_moveis_autorais
      │                       ◄── ws:lead              → create_attributed_lead
      │
      │  usuário fecha
      ├─► ws:pedir-space ─────►                        "feche a conta antes de eu sair"
      │                       ◄── ws:space-model       (a versão final, sempre gravada)
      └─ desmonta o iframe
```

**Sem `space` no `ws:carregar-imovel`, a camada gera a planta a partir da ficha
do anúncio** — quartos, suítes, área, preço. É coerente com o que está
publicado, mas **não é a planta cadastrada do imóvel**, e tanto a camada quanto
a moldura declaram isso na tela. Ver a seção 6.

---

## 3 · As duas portas

O mesmo editor entra por dois lugares, e a diferença entre eles é quem está do
outro lado:

| | Página do imóvel | Painel → Inteligência → Studio |
|---|---|---|
| Quem entra | o visitante | quem anuncia |
| O que vê | um imóvel — aquele | a carteira inteira, com e sem projeto |
| O convite | "veja como ficaria do seu jeito" | "desenhe a planta que o anúncio não tem" |
| Arquivo | [`StudioImovelSection`](../src/components/studio/StudioImovelSection.tsx) | [`WSStudio`](../src/components/dashboard/WSStudio.tsx) |
| `origem` | `imovel` | `dashboard` |

**A seção do imóvel aparece SEMPRE**, e é aí que ela difere da irmã do
walkthrough. Aquela se esconde sem captura, porque abrir o tour de outro imóvel
sob este nome seria mentir. Esta não precisa se esconder: sem projeto salvo a
camada gera a planta a partir da ficha, e isso está dito antes do clique (a
ressalva do card) e depois dele (o selo da camada). Ver a seção 6.

Duas coisas que a seção **não** faz, e ambas são deliberadas:

- **Não aparece para imóvel fora do catálogo** (id que não é UUID).
  `gravarSpaceModel` recusa gravar sem linha para referenciar, e convidar
  alguém a desenhar meia hora num lugar onde o projeto só existe no navegador
  dele é pior do que não convidar.
- **Não renderiza nada enquanto a consulta não responde.** O verbo do botão
  depende da resposta, e trocá-lo depois de renderizado é dizer à pessoa que
  ela não tinha projeto para desdizer em seguida.

O botão no herói e o da barra lateral só existem para quem **já tem projeto** —
"continue de onde parou" se explica sozinho; "personalizar" sem a ressalva ao
lado prometeria a planta do imóvel.

De qualquer outro lugar, a chamada direta continua valendo:

```tsx
import { useStudio } from "@/components/studio/StudioProvider";
import { lerSpaceModel } from "@/lib/studio/persistencia";

const { abrir } = useStudio();

const personalizar = async () => {
  const space = await lerSpaceModel(imovel.id);   // null = a camada gera
  abrir({ imovel, space, origem: "imovel" });
};
```

O provider fica em [`App.tsx`](../src/App.tsx), **dentro** do
`WalkthroughProvider` — e isso não é arrumação de árvore. Abrir o Studio
**fecha o walkthrough**: são duas versões de Three.js em dois contextos WebGL,
e a de baixo continua consumindo GPU enquanto ninguém a olha. O
`StudioProvider` faz isso chamando `useWalkthrough().fechar()`, o que só é
possível se ele estiver abaixo na árvore.

`abrir()` sem `imovel` abre em tela vazia — projeto novo, do zero. É um estado
de trabalho legítimo, e é por isso que o Studio embutido **não** trava
esperando imóvel como o walkthrough faz. Ele registra uma linha no console após
20 s e segue.

---

## 4 · Persistência

`studio_space_models` — ver
[a migration](../supabase/migrations/20260812120000_studio_space_models.sql).
Versionado, nunca sobrescrito, mesmo tratamento de `walkthrough_modelos`.

Três decisões que o tamanho do payload forçou:

**A gravação é estrangulada, não o autosave.** A camada emite a cada 2,5 s de
edição — desenhar uma planta produz dezenas de emissões por minuto. O provider
grava no máximo uma versão a cada 30 s, e deixa passar direto a que vem do
fechamento. Meio minuto é o máximo de trabalho que se perde, e é menos do que o
usuário leva para perceber.

**O `localStorage` guarda um ponteiro, não o projeto.** Um Space Model grande
sozinho já se aproxima da cota do domínio, e estourar leva junto o que outras
partes do app gravaram ali — inclusive o espelho de visita do walkthrough.

**O `space` é `jsonb` opaco.** A aplicação não interpreta a geometria: ela
guarda, versiona e devolve. Espalhar o formato do Studio em colunas criaria um
segundo lugar onde ele está escrito, e os dois divergiriam a cada versão da
camada sem nada quebrar até alguém abrir um projeto antigo.

Projeto de imóvel que não é do catálogo (id não-UUID) não é gravado: não há
linha para referenciar. Ele continua no armazenamento local da própria camada.

---

## 4b · Os outros três sinais

O Space Model é o que foi **desenhado**. A experiência produz mais três coisas,
e até agora as três atravessavam a fronteira do iframe e morriam ali. Ver
[a migration](../supabase/migrations/20260812130000_studio_sinais.sql) e
[`lib/studio/sinais.ts`](../src/lib/studio/sinais.ts).

**`ws:lead` → `create_attributed_lead`**, a mesma RPC de todo lead do site — não
uma tabela própria. Um lead do Studio precisa cair no mesmo funil, com a mesma
atribuição do link do corretor, que um lead do formulário de contato; uma tabela
paralela criaria um segundo funil que ninguém olha. O que ele tem de diferente —
atenção por cômodo, tempo no 3D, carrinho — vai nas observações, que é onde o
painel já mostra. É o único sinal que devolve `ok`: a pessoa preencheu um
formulário esperando ser chamada de volta, e a camada já confirmou o recebimento
lá dentro. Se não chegou aqui, quem confirmou mentiu sem querer — daí o toast.

**`ws:carrinho` → `carrinho_eventos`**, log e não estado. Guardar só "o que está
no carrinho agora" perderia que a pessoa pôs o sofá, tirou e pôs de novo — e
intenção é a sequência, não o saldo. O provider descarta a reemissão idêntica: a
camada repete o estado em algumas trocas de tela, e um evento que não
corresponde a gesto nenhum é ruído no sinal. **Este é o sinal que mais muda o
que se sabe**: antes o carrinho só viajava dentro do `ws:lead`, ou seja, quem
não deixava contato não produzia sinal nenhum.

**`ws:atelier-movel` → `studio_moveis_autorais`**, com `upsert` pelo `sku`. A
camada emite duas vezes — quando o móvel passa a existir e quando o GLB fica
pronto — e duas linhas seriam duas cobranças aparentes de uma geração paga uma
vez. Separada de `furniture` porque aquilo é **anúncio** (dono, preço de venda,
moderação) e isto é **asset** (uma malha com dimensões, para ser posicionada
numa planta). Um móvel do Atelier pode virar anúncio depois; o contrário nunca.

LGPD: `carrinho_eventos` ligado a usuário identificado é dado pessoal de
comportamento — nunca em URL, nunca em log de cliente. A coleta sob `anon_id`
antes do login é a forma segura de medir, e `reconciliar_carrinho_anonimo`
adota os eventos quando a pessoa loga.

---

## 5 · O que mudou na camada, e por quê

O `WS_STUDIO.html` estava no estado anterior ao endurecimento do walkthrough.
As correções, no repositório `ws-exp`:

| O que era | O que é |
|---|---|
| `postMessage(carga, '*')` | origem exata, via `enviarAoApp()` |
| listener sem checagem | `origemPermitida(ev.origin)` + `ev.source === parent` |
| sem `v` nas mensagens | `v: 1` e `camada: 'studio'` em todas |
| só `ws:studio-pronto` | `ws:pronto` **e** o legado, por um release |
| projeto só saía no botão publicar | autosave com debounce de 2,5 s |
| carrinho só dentro do `ws:lead` | `ws:carrinho` a cada mudança |
| móvel do Atelier não saía | `ws:atelier-movel` |
| lead gravado no `localStorage` | embutido, vai só para a aplicação (LGPD) |

A última merece nota: a origem das camadas é **compartilhada por todas as
marcas**. Um lead da White Stone gravado no `localStorage` de lá é legível por
qualquer camada que a Mafuz embuta depois.

`ORIGENS_APP` agora existe em duas camadas (`WS_MINT.html` e `WS_STUDIO.html`)
e precisa concordar com o `frame-ancestors` de `publicar-camadas.mjs`. O script
de publicação confere as duas e reprova o build quando divergem; `npm run
test:contrato` também.

---

## 6 · A regra de produto

**Todo ambiente 3D gerado precisa aparecer na tela declarado como representação
ilustrativa.**

No Studio isso tem um caso específico: quando o imóvel chega **sem** Space
Model salvo, a camada gera uma planta a partir da ficha. Ela é compatível com o
anúncio, mas não é a planta do imóvel. Dizem isso, os dois:

- a camada, na ficha do imóvel dentro do 3D (`ib-selo`);
- a moldura da aplicação, no rodapé e no chip do topo.

O corolário vale igual ao do walkthrough: **nunca exibir um ambiente sob o nome
de um imóvel que ele não representa.** O selo existe para impedir o
mal-entendido, não para legitimá-lo.

---

## 7 · O que ainda não está ligado

- **O Atelier dentro do Studio roda em modo demonstração.** Ele lê
  `window.WS_MESHY_ENDPOINT`, e a aplicação **não consegue** definir isso num
  iframe de outra origem. O caminho é um `ws-config.json` servido junto das
  camadas (o mesmo mecanismo que o `WS_MUNDO.html` já usa para a chave do
  Google), apontando para uma Edge Function `ws-atelier` — não uma variável do
  app. A Edge Function ainda não existe neste repositório; o modelo dela está em
  `ws-exp/04-servidor/ws-atelier-edge-function.ts`. Ligar isso é decidir também
  a cobrança: cada geração custa tokens, e a tabela de custo já está na camada.
- **O fluxo de anunciar não tem porta.** Foi avaliado e ficou de fora: durante o
  cadastro o imóvel ainda não tem id, e `gravarSpaceModel` exige `property_id`
  existente. Desenhar antes de existir imóvel exigiria gravar o projeto em algum
  lugar provisório e migrá-lo depois — trabalho que só se justifica se o passo
  provar valer no fluxo já publicado.
- **`carrinho_eventos` não tem tela.** O RLS já deixa o dono do imóvel ler os
  eventos dele; falta o painel que mostra isso ao corretor. Coleta sem uso é a
  pior forma de guardar dado de comportamento — se não virar tela, a tabela
  precisa ser reavaliada, não mantida por inércia.
