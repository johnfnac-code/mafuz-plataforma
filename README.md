# MAFUZ · mafuz.site

Site da **Mafuz Imóveis de Luxo** (CRECI MG 7035): vitrine da carteira de alto
padrão em Nova Lima, Belo Horizonte e Lagoa Santa, com ficha completa de cada
imóvel, Mafuz Index (MFI), busca por mapa, tour 3D, curadoria em 24 horas,
captação de proprietários, Gabi IA e painel interno para administradores e
corretores.

| | |
|---|---|
| Endereço | https://mafuz.site |
| WhatsApp (Gabi) | **+55 31 97537-7934** · `src/lib/brand.ts` |
| Carteira | Supabase `ejgoarzyolblepjgpvil`, sincronizada com o Imoview |
| Publicação | Netlify, automática a cada push na `main` |
| Versão | 2.2 · home nova, modo escuro, Anuncie na Mafuz com fotos, Google Agenda |

> Repositório **privado**. Nunca versionar `.env`, chaves de API ou `service_role`.

---

## Ver o site sem instalar nada

`npm run build:preview` gera `preview/mafuz-preview.html`: o site inteiro em um
arquivo, com os imóveis reais, que abre com duplo clique. No GitHub, o mesmo
arquivo sai pronto em *Actions › último build › Artifacts › mafuz-preview*.

## Rodar no computador

Node 20 (`.nvmrc`).

```sh
npm ci
cp .env.example .env     # já vem com os valores públicos da MAFUZ
npm run dev              # http://localhost:8080
```

| Comando | O que faz |
|---|---|
| `npm run dev` | desenvolvimento com recarga automática |
| `npm run build` | build de produção em `dist/` (o que a Netlify roda) |
| `npm run build:preview` | pré-visualização em arquivo único |
| `npm test` | 680+ testes (Vitest), incluindo as invariantes da marca |

## Publicar em mafuz.site

1. Netlify › *Add new site › Import from Git* › este repositório. Build e variáveis vêm do `netlify.toml`.
2. *Domain management › Add a domain* › `mafuz.site` e `www.mafuz.site`.
3. GoDaddy › DNS: **A** `@` → `75.2.60.5` e **CNAME** `www` → `<site>.netlify.app`. Desligar o *forwarding*.
4. Aguardar o HTTPS ativo. Depois disso, cada push na `main` publica sozinho.

Variáveis que liberam recursos (Netlify › *Site configuration › Environment variables*):

| Variável | Para quê |
|---|---|
| `VITE_GOOGLE_MAPS_API_KEY` | mapa em `/buscar` e mapas das fichas |
| `VITE_GABI_CHAT_URL` | Gabi IA do site respondendo pelo mesmo servidor do WhatsApp |
| `VITE_HERO_VIDEO_URL` | vídeo da abertura hospedado fora do site (opcional) |
| `VITE_GOOGLE_CLIENT_ID` | liga o botão Conectar Google Agenda no painel |
| `VITE_GABI_LEAD_URL` | endereço dos alertas de lead (padrão: servidor da Gabi, `/site/lead`) |
| `VITE_HERO_POSTER_URL` | imagem exibida enquanto o vídeo carrega (opcional) |
| `VITE_GABI_API_URL` | servidor da Gabi para a aba Conversas do painel (padrão: o mesmo do chat) |
| `VITE_GA4_ID` | Google Analytics 4 (`G-XXXXXXX`), carregado só após o consentimento de cookies |
| `VITE_META_PIXEL_ID` | Meta Pixel, carregado só após o consentimento |
| `VITE_BACKEND_PROPRIO` | `1` depois da migração para o Supabase próprio (liga a curadoria automática do anúncio) |

O passo a passo completo do domínio está em `docs/DOMINIO-MAFUZ-SITE.md`.

## Vídeo da abertura

O filme atual está em `public/hero-mafuz.mp4`. Para trocar, substitua o arquivo (MP4 H.264, sem áudio, até 15 MB,
1920×1080, 10 a 20 s em loop) e faça o push: a home passa a abrir com ele.
Para um arquivo maior, hospede fora (Vimeo, Cloudinary, Bunny) e informe a URL
em `VITE_HERO_VIDEO_URL`. Se o arquivo local faltar, o site usa a cópia do storage.

## Identidade visual

Monocromático derivado do logo: tinta `#111110`, grafite `#2B2A28`, pedra
`#EDEBE6`, papel `#F8F7F4`, fio `#D6D3CC`. Títulos em **Jost** fina, caixa alta e
espaçamento largo; texto em **Hanken Grotesk**; cantos retos e fios de 1 px no
lugar de sombras. O monograma M (`src/components/BrandLogo.tsx`) é o marcador
de seção. Tokens em `src/index.css` e `tailwind.config.ts`.

## Onde mudar o quê

| Quero mudar | Arquivo |
|---|---|
| WhatsApp, telefones, e-mail, unidades, números da casa | `src/lib/brand.ts` |
| SEO (título, descrição, palavras-chave), sitemap | `vite.config.ts` › `MAFUZ` |
| Home | `src/pages/Index.tsx` e `src/components/home/` |
| Abertura (vídeo) e busca avançada | `src/components/home/HeroVideo.tsx`, `src/components/home/AdvancedSearch.tsx` |
| Introdução animada | `src/components/IntroAnimation.tsx` |
| Navegação e rodapé | `src/components/Navbar.tsx`, `src/components/SiteFooter.tsx` |
| Card e ficha do imóvel | `src/components/PropertyCard.tsx`, `src/pages/PropertyDetail.tsx` |
| Anuncie na Mafuz (anúncio com fotos) | `src/pages/ListPropertyPage.tsx` |
| Avaliação sem cadastro | `src/pages/SellWithMafuzPage.tsx` |
| Tema claro/escuro | `src/lib/theme.ts`, `src/index.css` (`html.dark`) |
| Google Agenda | `src/lib/googleAgenda.ts`, `src/components/dashboard/GoogleAgendaBar.tsx` |
| Alertas de lead no WhatsApp | `src/lib/leadSite.ts` |
| Mensagens prontas para a Gabi no WhatsApp | `src/lib/mensagensGabi.ts` |
| GA4, Meta Pixel, UTMs e consentimento | `src/lib/rastreamento.ts`, `src/lib/utm.ts`, `src/components/ConsentimentoCookies.tsx` |
| Rolagem suave, fio de progresso e cursor | `src/components/ToquesDeRolagem.tsx` |
| Painel: Funil e Conversas | `src/components/dashboard/FunilGestao.tsx`, `src/components/dashboard/ConversasWhatsApp.tsx` |
| Calculadora de valor | `src/pages/CalculatorPage.tsx`, `src/components/ValuationLead.tsx` |
| Sobre, privacidade e termos | `src/data/institutional.ts` |
| Guia do comprador | `src/pages/GuiaPage.tsx` |
| Cores e tipografia | `src/index.css`, `tailwind.config.ts` |

## Rotas

Públicas: `/`, `/imoveis`, `/imovel/:id`, `/buscar`, `/bairro/:slug`, `/bairros/:slug` (Vila da Serra, Vale do Sereno, Alphaville), `/sobre`,
`/buscar-em-24h`, `/venda-seu-imovel`, `/mercado` (Gabi IA), `/calculadora`,
`/guia`, `/contato`, `/institucional/sobre|privacidade|termos`.

Equipe: `/login`, `/acesso-corretor`, `/painel` (somente administradores e
corretores), `/captura-3d`. Endereços antigos (`/dashboard`, `/anunciar`,
`/onboarding`) redirecionam.

## Backend

Hoje o site ainda lê o Supabase compartilhado com a White Stone: **não publique
funções nem migrations nele**. A separação está pronta em `supabase/mafuz-proprio/`
(projeto próprio da MAFUZ, 9 passos no `README.md` da pasta). Leia `supabase/LEIA-ANTES.md`.

## Documentação

| Arquivo | Para quê |
|---|---|
| [docs/CONECTAR-REPOSITORIOS.md](docs/CONECTAR-REPOSITORIOS.md) | versão final: repositórios novos, Netlify e Railway |
| [CHANGELOG.md](CHANGELOG.md) | o que mudou em cada versão |
| [AGENTS.md](AGENTS.md) | contexto para assistentes de código |
| [docs/](docs/) | tour 3D, walkthrough, login Google, especificação mobile |
