# Asset 3D do Tour Imersivo (`apartment.glb`)

O **Walkthrough 3D** (`src/components/tour-3d/PlayCanvas3DTour.tsx`) carrega um GLB de
apartamento a partir do **Supabase Storage** (bucket `site-media`, caminho
`models/apartment.glb` — ver `src/lib/media.ts`). **Enquanto este arquivo não existir no
bucket, o tour cai automaticamente no modo procedural (cubos)** — sem erro, apenas com
qualidade visual inferior.

> O `.glb` NÃO fica mais no bundle (`/public/models/`). Mídia pesada migrou para o
> Storage/CDN — ver a seção "Instalar" abaixo.

## Asset recomendado

**Modern Apartment** — Visthétique · Sketchfab · **CC-BY 4.0**

- Página: https://sketchfab.com/3d-models/modern-apartment-1fbb649cd6624f2bb7b7d6e30c6533a5
- Autor: https://sketchfab.com/visthetique
- Licença: https://creativecommons.org/licenses/by/4.0/
- Conteúdo: open-plan (sala + cozinha + jantar) + 1 quarto + 1 banheiro + workspace,
  fotorealista, mobiliado.
- ~3 M triângulos cru / ~80–150 MB no .glb sem compressão.

A atribuição CC-BY já está implementada no rodapé do modal (link clicável para o autor +
licença) — não remover.

## Passo a passo

### 1. Baixar do Sketchfab

1. Crie uma conta gratuita em sketchfab.com (necessário para download).
2. Abra a página do modelo (link acima).
3. Clique em **Download 3D Model** → escolha **glTF (.glb)** (não o .zip de glTF
   separado, queremos o single-file `.glb`).
4. Salve como `apartment-raw.glb` em qualquer pasta local.

### 2. Instalar e publicar (otimização Draco automática)

Coloque o `.glb` cru em `media-src/models/apartment.glb` e rode o script de mídia. Ele
aplica `dedup + prune + Draco` (reduz ~3–5×, de ~80–150 MB para ~20–40 MB) e sobe para o
bucket `site-media` no Supabase Storage:

```sh
# precisa de SUPABASE_SERVICE_ROLE_KEY no ambiente/.env (publishable não escreve)
npm run upload:media
# ou só otimizar localmente (sem subir), saída em ./media-dist:
node scripts/upload-media.mjs --dry
```

> O bucket é criado pela migration `20260602120000_create_site_media_bucket.sql`
> (`npx supabase db push`). O script também o cria como fallback (idempotente).
> KTX2/Basis dá melhor compressão de textura mas requer codecs extras; o script usa
> Draco de mesh, melhor custo-benefício para web.

> Decoder Draco já vem incluso em `public/draco/` (versão 1.5.7 do gstatic da Google).
> A engine é configurada automaticamente via `pc.dracoInitialize` no `PlayCanvas3DTour`.
> Não remover essa pasta — sem ela, qualquer GLB comprimido com Draco trava o tour.

### 4. Calibrar (uma vez)

Abrir o tour 3D em qualquer imóvel → DevTools → console. Procurar:

```
[Tour3D] GLB carregado. AABB: { min: [-X, Y, -Z], max: [X, Y, Z] }
```

Esses valores indicam as dimensões reais do modelo. Se forem muito diferentes de
±5 m, ajustar em `src/components/tour-3d/tour3dConfig.ts`:

- **`scale`** — aplica fator de escala uniforme (modelos em cm: `0.01`, em mm: `0.001`)
- **`yOffset`** — sobe/desce o chão (se a câmera começa abaixo do piso, subir)
- **`rotationYDeg`** — alinha o "norte" da cena com o minimapa
- **`rooms[].position`** — coordenadas de spawn de cada cômodo (use o `pos` impresso ao
  andar pela cena)
- **`walkableZones`** — retângulos AABB onde o jogador pode se mover (impede atravessar
  paredes)
- **`furnitureNodePatterns`** — substrings que identificam mobília. Para descobrir nomes
  reais do modelo, deixe `console.info('[Tour3D] node:', e.name)` temporariamente no
  `walkEntity` interno.

## Alternativas

Se o asset acima ficar pesado demais ou se você quiser ramificar por imóvel:

- **Visthétique — Modern Living Room** (~983k tris): https://sketchfab.com/3d-models/modern-living-room-ec7179648b1e43739104994d64e95673
- **Visthétique — Modern Bedroom** (~534k tris): https://sketchfab.com/3d-models/modern-bedroom-b74c53589e334ba1ba4b43883d7c9e21
- **Katydid — Modern Apartment Interior** (~60k, com lightmap baked, leve para mobile):
  https://sketchfab.com/3d-models/modern-apartment-interior-400c9069181a4342a7142433dfa3466e

Para usar outro asset:

1. Baixar e otimizar (mesmos passos — colocar em `media-src/models/<nome>.glb`).
2. Rodar `npm run upload:media` para publicar no bucket.
3. Criar uma config nova em `tour3dConfig.ts` (use `visthetiqueApartmentConfig` como
   template) apontando `glbUrl: mediaUrl("models/<nome>.glb")`.
4. Passar essa config como prop `config={...}` ao `<PlayCanvas3DTour />`.

Por enquanto há **uma cena demo única para todos os imóveis** — exatamente como
combinado para o protótipo. Se algum dia quisermos cenas por imóvel, basta resolver a
config a partir de `propertyId` (mapa local ou coluna no banco com `tour_3d_glb_url`).

## Atribuição obrigatória (CC-BY)

A licença Creative Commons Attribution 4.0 obriga **citação visível** do autor + link.
O componente já exibe um pequeno crédito no canto inferior direito do modal:

<!-- > *Cena 3D: "Modern Apartment" por Visthétique · CC BY 4.0* -->

Mantenha esse rodapé enquanto este asset estiver em uso.
