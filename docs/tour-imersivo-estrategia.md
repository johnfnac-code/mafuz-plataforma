# Tour Imersivo 3D — Estratégia técnica e roadmap

> **Última atualização:** 2026-05-14
> **Status atual:** Tour 2.5D (depth map + paralaxe) + fallback Panorama 360° implementado.
> **Decisão arquitetural:** abordagem híbrida em camadas, começando pelo que funciona com a base de dados atual e evoluindo conforme o processo de captação amadurece.

---

## 1. TL;DR

Implementamos a **opção mais pragmática e de maior ROI** dado o estado atual do sistema:
**Tour 2.5D com depth map** gerado por IA (Depth Anything v2 via Replicate),
renderizado em Three.js com displacement shader. O usuário "entra" na foto e
orbita a câmera em ±22° com paralaxe convincente — sem nenhuma mudança no
processo de captação atual.

A arquitetura já está **pronta para evoluir**: o mesmo componente
`ImmersiveTour` aceita panoramas 360° reais (quando começarmos a captá-los) e
pode ser ampliada para tours interativos estilo PlayCanvas com mudanças
incrementais.

---

## 2. Por que essa é a melhor opção para o momento

### 2.1 Restrição dura: as fotos que temos hoje não são 360°

Auditamos `property_images` no Supabase (2026-05-14) e baixamos amostras reais
do CDN do imoview (`cdn.imoview.com.br/mafuzluxo/Imoveis/...`):

| Amostra | Dimensões | Proporção | Tipo |
|---|---|---|---|
| sample1 | 1640×1250 | 1,31:1 (~4:3) | Foto retilínea |
| sample2 | 2140×1200 | 1,78:1 (16:9) | Foto retilínea |
| sample3 | 2140×1200 | 1,78:1 | Render CGI |

São **fotos planas** com FOV de ~70–90°. Panoramas equirretangulares 360° teriam
proporção 2:1 (ex. 4096×2048). O sync em
[`supabase/functions/imoview-sync/index.ts`](../supabase/functions/imoview-sync/index.ts#L196-L213)
apenas guarda `file_url` puro, sem flag de panorama.

**Implicação dura:** uma foto plana **não contém pixels** do que está fora do
quadro. Não dá para reconstruir 360° com fidelidade sem inventar conteúdo.

### 2.2 Restrição operacional: não temos processo de captação 360°

- Os corretores hoje capturam fotos normais (DSLR/mirrorless ou render CGI das
  agências), via processo já consolidado.
- O imoview é um CRM, não um sistema de captura de panoramas.
- Mudar isso exige: hardware (~R$2.500/equipe), treinamento, e tempo de
  captação extra por imóvel.

### 2.3 Restrição de produto: fidelidade é não-negociável em imóveis de luxo

Soluções de IA generativa (Skybox AI, MVDiffusion, PanFusion) **inventam**
móveis, paredes e perspectivas que não existem na propriedade. Para imóveis de
luxo:
- Risco jurídico (publicidade enganosa CDC art. 37)
- Risco de reputação ("eu vi no tour e não tem na casa")
- Quebra da promessa de marca White Stone / MAFUZ

**Por isso eliminamos** AI panorama outpainting do escopo.

### 2.4 O que o stack atual já oferece

O projeto já tinha investido pesado em:
- `three` v0.182
- `@react-three/fiber` v8.18
- `@react-three/drei` v9.122
- Um componente `ImmersiveTour` com 1.170 linhas implementando 360° + co-tour
  realtime + grafo NAV + planta isométrica + mini-mapa

**80% dessa infraestrutura era reaproveitável** — só faltava o renderer que
funciona com foto plana. Foi exatamente o que entregamos com `DepthPlane`.

### 2.5 Por que o 2.5D + Depth Anything é a opção certa para hoje

| Critério | 2.5D (Depth Anything) | 360° real | NeRF/Splatting | AI Outpainting | Matterport |
|---|---|---|---|---|---|
| Funciona nas 8 mil+ fotos existentes | ✅ | ❌ | ❌ | ⚠️ (hallucinates) | ❌ |
| Custo por imóvel | ~$0.01 (1x) | $0 + hardware | $$$ | ~$0.30 | $$$$ |
| Mudança no processo de captação | Nenhuma | Compra câmera + treino | Captura 50-100 fotos/cômodo | Nenhuma | Câmera proprietária |
| Honestidade visual | ✅ Não inventa | ✅ Foto real | ✅ Foto real | ❌ Inventa | ✅ Foto real |
| Reutiliza stack atual | ✅ 100% | ✅ 100% | ⚠️ requer WebGPU | ❌ | ❌ SaaS |
| Time-to-market | ✅ 1 dia | 🟡 2-4 sem. | ❌ meses | 🟡 dias | 🟡 semanas |
| Qualidade da experiência | ⚠️ Limitada (±22°) | ✅ Full 360° | ✅✅ Walking | ⚠️ Variável | ✅✅ Walking |

**Decisão:** começamos pelo 2.5D porque é o único que **funciona retroativamente
em toda a base** sem pedir nada de ninguém. As outras opções viram tiers
premium que evoluímos depois.

### 2.6 Arquitetura escolhida e por quê

```
property_images.tour_type ∈ { flat, panorama360, depth_2_5d }
       │
       ├── panorama360  ─► <Panorama> (esfera Three.js, look 360°)
       ├── depth_2_5d   ─► <DepthPlane> (plano com displacement shader)
       └── flat         ─► <img> simples (fallback graceful)
```

**Vantagens chave:**

1. **Detecção automática**: o classificador client-side compara aspect ratio.
   Se ≈ 2:1, marca como `panorama360` sem custo. Se chegar uma foto 360°
   amanhã, "só funciona".
2. **Lazy + cache infinito**: depth gerado uma vez por foto, guardado no
   bucket `property-depth-maps`. Próximas visualizações: instantâneas via CDN.
3. **Idempotente**: a edge function `generate-depth-map` verifica DB antes de
   chamar Replicate. Pode ser invocada N vezes, custo dispara só na primeira.
4. **Graceful degradation**: sem Replicate token / serviço down / erro de
   geração → cai em modo `flat` (galeria normal). Tour nunca quebra.
5. **Forward-compatible**: para subir para 360° real, basta começar a fazer
   upload de panoramas 2:1. Zero código novo no client.

### 2.7 Riscos cobertos

| Risco | Mitigação |
|---|---|
| Replicate fora do ar | Fallback `flat`, sem trava |
| Custo escalando | 100% lazy, cacheado, ~$0.0006/foto |
| Depth ruim em render CGI | Trocar para `depth-anything-v2-large` (3x mais caro, melhor) |
| Vazamento do token | Só na edge function via `Deno.env`, nunca no cliente |
| Quebra do RLS no bucket | Service role escreve, leitura pública (necessária para shader baixar a textura) |

---

## 3. Limitações conhecidas do tour 2.5D

Para o time entender o que o usuário **não** terá:

- ❌ **Não é 360°**. Rotação útil é de ~±22° antes de as bordas começarem a esticar
  visivelmente (parallax breakdown).
- ❌ **Não tem walking** — câmera orbita ao redor da foto, não anda dentro do
  cômodo.
- ❌ **Não passa de cômodo para cômodo espacialmente** — usuário troca de foto
  via NavStrip (thumbnails). Não há grafo de portas.
- ⚠️ **Qualidade depende do depth model**. Fotos com muitas superfícies vidradas,
  espelhos ou render CGI podem ter artefatos. Em ~90% dos casos é convincente.

Esses não são bugs — são propriedades da técnica. A solução para superar é
**evoluir o tier**, não consertar o 2.5D.

---

## 4. Roadmap de evolução — Tier 2: Tour 360° real

### 4.1 O que muda na proposta de valor

| | Hoje (2.5D) | Próximo (360°) |
|---|---|---|
| Rotação | ±22° | 360° completo |
| Experiência | "olhar dentro da foto" | "estar no centro do cômodo" |
| Navegação entre cômodos | Thumbnails | Hotspots espaciais (clica na porta) |
| Diferencial comercial | "Tour 3D" | "Visita virtual completa" |

### 4.2 Pré-requisitos operacionais

#### Hardware (escolher um)
| Opção | Custo | Qualidade | Curva de aprendizado |
|---|---|---|---|
| Ricoh Theta SC2 | ~R$2.500 | Boa (4K) | 5 min — aperta um botão |
| Insta360 X4 | ~R$3.500 | Excelente (8K) | 30 min |
| Insta360 ONE RS 1-inch 360 Edition | ~R$5.500 | Profissional | 1h |
| Smartphone + Google Street View app | Grátis (já existe) | Média (stitching automático com falhas) | 10 min |

**Recomendação MVP:** Theta SC2 + tripé barato (~R$3.000 total). Captura
profissional sem complexidade.

#### Processo
- 1 foto 360° por cômodo (sala, suítes, cozinha, varanda, área externa)
- Tripé na altura dos olhos (~1,60m), no centro do cômodo
- ~5 min por cômodo, ~30-45 min por imóvel completo
- Em paralelo às fotos planas (não substitui — convive)

#### Treinamento de captador
- 1h de onboarding mostrando posicionamento + boas práticas
- Checklist: tripé nivelado, sem pessoas no enquadramento, luzes acesas,
  cortinas fechadas se houver janela contra a luz

### 4.3 O que precisa de implementação

**Backend (estimativa: 2-3 dias)**

1. **Upload UI no dashboard do broker** ([`src/components/dashboard/PropertyPhotoManager.tsx`](../src/components/dashboard/PropertyPhotoManager.tsx) já existe)
   - Aceita aspect ratio 2:1 (já detectamos via `useMarkAsPanorama`)
   - Visualizador de preview na esfera
   - Botão "Marcar como cômodo principal"
2. **Grafo de navegação entre cômodos**
   - Edge function [`street-view-graph`](../supabase/functions/street-view-graph/index.ts)
     já existe! Usa Gemini Vision para detectar portas e inferir conexões.
     Está pronta — só não estava sendo chamada porque não tínhamos panoramas
     reais.
   - Tabela nova: `property_tour_nodes (image_id, neighbor_id, yaw_deg, label)`
3. **Hotspots espaciais** — código já existia no ImmersiveTour antigo
   (`NavHotspots`), foi removido na refatoração mas está versionado. Restaurar
   ~120 linhas.

**Frontend (estimativa: 1-2 dias)**
- Reativar `NavHotspots` para `tour_type === 'panorama360'`
- Reintroduzir mini-mapa quando houver grafo de cômodos
- Toggle no header: "Modo galeria" (NavStrip) vs "Modo cômodos" (hotspots)

**Comercial / operacional (estimativa: 1-2 semanas)**
- Comprar 1-2 câmeras para o time
- Onboarding com 2-3 corretores piloto
- Captar 5-10 imóveis flagship para teste
- Lançamento como tier "Premium Tour 360°" (diferencial nos planos Boost)

### 4.4 Custos

- Hardware: R$3.000-7.000 (uma vez)
- Treinamento: 1-2h por broker
- Captação extra: ~30 min/imóvel
- Custo de produção em runtime: **R$0** (panoramas são fotos, não geram IA)

---

## 5. Roadmap de evolução — Tier 3: Tour interativo (estilo PlayCanvas)

### 5.1 O que muda na proposta de valor

| | Tier 2 (360°) | Tier 3 (Interativo) |
|---|---|---|
| Câmera | Fixa no centro de cada cômodo | Walking livre |
| Iluminação | Foto (estática) | Real-time WebGL + sombras dinâmicas |
| Interação | Olhar, ir para outro cômodo | Andar, abrir portas, mudar mobiliário, sun-study |
| Mobília | Fixa na foto | Trocável, escala, estilos |
| Customização do comprador | Não | Sim — escolher acabamentos |
| Diferencial comercial | "Visita virtual" | "Showroom digital interativo" |

Isso é o que PlayCanvas, Sketchfab Showrooms, Lumion e Twinmotion entregam.

### 5.2 As 4 abordagens possíveis

#### Abordagem A: Modelagem manual (Blender / Maya / SketchUp → glTF)
**Como funciona:** arquiteto / 3D artist modela cada imóvel manualmente.

- ✅ Qualidade máxima, controle total
- ✅ Permite trocar acabamentos, mobiliário modular
- ❌ ~40-80h de modelagem por imóvel
- ❌ Custo: R$5.000-15.000 por imóvel (terceirizando)
- ❌ Inviável em escala (>100 imóveis)

**Quando usa:** flagships, lançamentos imobiliários onde o incorporador paga.

#### Abordagem B: Fotogrametria (50-150 fotos → modelo 3D)
**Como funciona:** captador tira muitas fotos sobrepostas; software reconstrói
mesh 3D + texturas.

Ferramentas:
- [Reality Capture](https://www.capturingreality.com/) — desktop, GPU pesada,
  ~R$1.500/ano. Output: glTF, OBJ.
- [Polycam](https://poly.cam/) — app + cloud, ~$15/mês. Output: glTF.
- [Luma AI](https://lumalabs.ai/) — app + cloud, gratuito até X scans.

Pipeline:
1. Captador: ~150 fotos/cômodo (overlap 70%)
2. Upload para cloud → processa em GPU (~30-60 min)
3. Download glTF (~30-100 MB por cômodo)
4. Servir via Three.js + react-three-fiber

- ✅ Captura em campo é "automática" (sem modelagem)
- ✅ Qualidade boa (especialmente texturas)
- ⚠️ Geometria pode ter "blobs" em superfícies lisas (vidros, espelhos)
- ⚠️ Tempo de captura: 1-2h por imóvel
- ⚠️ Tamanho do arquivo grande: ~500MB-2GB por imóvel completo
- 🟡 Custo de processamento: $1-5/imóvel via cloud
- 🟡 Bandwidth/storage: ~$0.02/imóvel/mês

#### Abordagem C: NeRF / Gaussian Splatting (mesma captura, IA reconstrói)
**Como funciona:** mesma captura da fotogrametria, mas a reconstrução usa
neural radiance fields ou gaussian splatting — significativamente melhor
qualidade visual com arquivos menores.

Ferramentas:
- [Luma AI](https://lumalabs.ai/) — cloud, gera splatting `.ply`
- [Polycam Splat](https://poly.cam/tools/gaussian-splatting)
- [Postshot](https://www.jawset.com/) — desktop, RTX 3090+
- [Niantic Scaniverse](https://scaniverse.com/) — iPhone app

Renderização no browser:
- [gsplat.js](https://github.com/dylanebert/gsplat.js) — WebGL/WebGPU
- [@playcanvas/gsplat](https://github.com/playcanvas/engine) — engine completa
- Three.js + `three-gaussian-splat`

- ✅✅ Qualidade visual **muito superior** à fotogrametria — fotorealismo
- ✅ Arquivos menores (50-200 MB por cômodo via PLY/SPZ)
- ✅ Lida bem com vidros, espelhos, reflexos
- ⚠️ Renderização exige WebGPU para fluidez (90%+ devices modernos)
- ⚠️ Splatting não tem mesh "real" — não dá para colidir/física trivialmente
- 🟡 Mesmo custo de captura que fotogrametria
- 🟡 Tecnologia emergente — APIs evoluem rápido

**Esta é a tendência 2026-2027** para real estate. Vale ficar de olho.

#### Abordagem D: Matterport Pro (câmera proprietária + plataforma)
**Como funciona:** captador opera uma câmera Matterport Pro3 (~R$25k) que faz
LiDAR + 360° em um pass; plataforma proprietária hospeda o tour.

- ✅✅ Padrão ouro do mercado — Compass, Sotheby's, Realtor.com usam
- ✅ Inclui sistema de tours, mensuração, dollhouse view
- ❌ Câmera cara, SaaS lock-in ($30-200/mês por imóvel hospedado)
- ❌ Saída é proprietária — difícil integrar com nosso showcase

**Pode ser oferecido como add-on premium** (terceirizando captura via partner
local) sem precisar comprar câmera nem implementar nada do nosso lado.

### 5.3 Stack que precisaríamos (se formos por B ou C)

#### Frontend
```
+ @react-three/rapier (física para walking + colisão)
+ @react-three/postprocessing (bloom, SSAO para realismo)
+ three-gaussian-splat OU @playcanvas/gsplat (renderização)
+ @react-three/drei (já temos) — Pointer Lock controls
```

#### Componentes a construir
- `<WalkableScene>` — first-person controls, gravidade, colisão com mesh
- `<FurnitureSwap>` — troca de mobiliário modular
- `<SunStudy>` — slider de horário simulando luz natural
- `<MeasurementTool>` — ferramenta de medição (clica 2 pontos → mostra distância)

#### Backend
- Novo bucket: `property-3d-models/` (limite Supabase = 50MB por arquivo →
  precisaremos quebrar por cômodo ou usar S3 externo)
- Edge function: `process-3d-capture` — chama Luma AI / Polycam API, recebe
  modelo, guarda no storage
- Schema: tabela `property_3d_models (id, property_id, format, file_url,
  size_mb, capture_method, processed_at)`

#### Considerações de performance
- WebGPU obrigatório para splatting fluido (Chrome 113+, Safari 18+)
- LOD (level of detail): carregar splatting de baixa resolução primeiro,
  upscale conforme o usuário se aproxima
- Pré-load do cômodo "vizinho" no idle
- Bandwidth: 100-200 MB por imóvel — CDN com cache agressivo é obrigatório

### 5.4 Estimativa de esforço (caminho B+C híbrido)

| Etapa | Esforço |
|---|---|
| POC: 1 imóvel completo com Luma AI → renderizado no nosso showcase | 2 semanas |
| Pipeline de captura + upload + processamento automático | 3-4 semanas |
| Walking controls + colisão + mensuração | 2 semanas |
| UX premium (furniture swap, sun study) | 4 semanas |
| Onboarding de captadores (treino + manuais) | 1 semana |
| **Total para tier interativo MVP** | **3-4 meses** |

---

## 6. Resumo executivo da estratégia em camadas

```
TIER 0 — Galeria flat                  [já existia]
   Custo: 0
   Captura: nenhuma extra
   Fidelidade: alta (foto)
   Experiência: ⭐⭐ básica

TIER 1 — Tour 2.5D (depth + parallax)  [✅ ENTREGUE 2026-05-14]
   Custo: ~R$0,003/foto (Replicate, lazy)
   Captura: nenhuma extra — usa fotos atuais
   Fidelidade: alta (foto + paralaxe)
   Experiência: ⭐⭐⭐ "entrei na foto"

TIER 2 — Tour 360° real                [próximo, ~1 mês]
   Custo: R$3-7k hardware + 30min/imóvel
   Captura: câmera 360° por cômodo
   Fidelidade: alta (foto 360°)
   Experiência: ⭐⭐⭐⭐ "estou no centro do cômodo"

TIER 3 — Tour interativo (PlayCanvas-like) [3-4 meses, opcional]
   Custo: ~$1-5/imóvel + bandwidth
   Captura: 100-150 fotos/cômodo OU câmera Matterport
   Fidelidade: alta (NeRF/Splatting) ou perfeita (Matterport)
   Experiência: ⭐⭐⭐⭐⭐ "estou andando dentro do imóvel"
```

**Cada camada é aditiva, não substitutiva.** Um mesmo imóvel pode ter Tier 1
(default) + Tier 2 (quando capturarmos) + Tier 3 (flagship). O componente
`ImmersiveTour` foi desenhado para isso — basta acrescentar os tipos no enum
`tour_image_type` e os renderers correspondentes.

---

## 7. Referências e leituras úteis

- **Depth Anything v2 paper** — https://arxiv.org/abs/2406.09414
- **Gaussian Splatting paper** — https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/
- **PlayCanvas Engine** — https://playcanvas.com/
- **react-three-fiber docs** — https://docs.pmnd.rs/react-three-fiber/
- **Matterport for Real Estate** — https://matterport.com/industries/real-estate
- **Luma AI** — https://lumalabs.ai/dream-machine
- **Polycam** — https://poly.cam/

---

## 8. Arquivos relevantes deste tier (Tier 1)

| Arquivo | Papel |
|---|---|
| [src/components/ImmersiveTour.tsx](../src/components/ImmersiveTour.tsx) | Componente principal — roteia entre tipos de tour |
| [src/components/tour/DepthPlane.tsx](../src/components/tour/DepthPlane.tsx) | Renderer 2.5D (vertex displacement shader) |
| [src/components/tour/Panorama.tsx](../src/components/tour/Panorama.tsx) | Renderer 360° (esfera invertida) — pronto para Tier 2 |
| [src/components/tour/NavStrip.tsx](../src/components/tour/NavStrip.tsx) | Navegação por thumbnails (Tier 1) |
| [src/hooks/useTourImages.ts](../src/hooks/useTourImages.ts) | Fetch de `property_images` com campos de tour |
| [src/hooks/useDepthMap.ts](../src/hooks/useDepthMap.ts) | Lazy resolution + cache do depth map |
| [supabase/functions/generate-depth-map/index.ts](../supabase/functions/generate-depth-map/index.ts) | Edge function que chama Replicate |
| [supabase/functions/street-view-graph/index.ts](../supabase/functions/street-view-graph/index.ts) | (Tier 2) Gera grafo de cômodos via Gemini Vision — pronto para usar |
| [supabase/migrations/20260514100000_property_images_tour_type.sql](../supabase/migrations/20260514100000_property_images_tour_type.sql) | Schema do enum `tour_image_type` + bucket |
