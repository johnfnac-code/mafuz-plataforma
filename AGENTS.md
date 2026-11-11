# Contexto para assistentes de código

Site da **Mafuz Imóveis de Luxo** (mafuz.site). Imobiliária boutique, não marketplace.

## Regras de produto
- Uma marca só: MAFUZ. Nada de White Stone, WS, WSI, vitrine, planos, créditos ou comissão de plataforma.
  O teste `src/test/mafuzMarca.test.ts` falha se algum desses termos voltar ao código.
- WhatsApp e contatos vêm de `src/lib/brand.ts` / `src/lib/contact.ts`. Nunca escreva número em componente.
- A assistente se chama **Gabi IA**. Nada de índice, nota ou score de imóvel no site nem no painel.
- Mundo 3D / Google Earth é exclusivo da White Stone: não volta para a MAFUZ.
- Painel próprio (trilho em tinta, cabeçalho próprio, sem navbar do site). Inteligência › **2º Cérebro** (`SegundoCerebro.tsx` + `lib/cerebro.ts`).
- Painel (`/painel`) só para `super_admin`, `agency` (administração MAFUZ) e `broker`.
- Nunca inventar números, depoimentos ou dados de mercado.

## Design
- Tokens em `src/index.css`: `--ink`, `--graphite`, `--stone`, `--paper`, `--line`. Sem dourado.
- Títulos: `font-display` (Jost) fina, caixa alta, tracking largo. Texto: Hanken Grotesk.
- Cantos retos (`--radius: 2px`), fios em vez de sombras, monograma `MafuzMonogram` como marcador.
- Cabeçalho de seção padrão: `SectionHeader` em `src/components/home/Sections.tsx`.

## Stack
React 18 · Vite 5 · TypeScript · Tailwind + shadcn/ui · TanStack Query · react-router 6 ·
Three.js/PlayCanvas (3D) · Supabase (compartilhado; ver `supabase/LEIA-ANTES.md`).

## Antes de abrir PR
```sh
npm test
npm run build
npm run build:preview
```
