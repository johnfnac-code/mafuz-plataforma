# Spec — Adaptação Mobile-First do Sistema

> Sprint em duas partes: **(1) Spec** — este documento, resultado de auditoria completa em viewport 360–430px; **(2) Implementação** — correções aplicadas por área, priorizadas por severidade.
>
> Data: 23/07/2026 · Stack: React + Vite + Tailwind + shadcn/ui

---

## 1. Princípios e convenções (aplicar em TODO o código novo/alterado)

1. **CSS breakpoints antes de JS.** Preferir `sm:`/`md:`/`lg:` a `useIsMobile()`. O hook (`src/hooks/use-mobile.tsx`, breakpoint 768px) retorna `false` no 1º render — usar apenas quando a *estrutura* muda (kanban, drawer), nunca para estilo.
2. **Grids sempre colapsam.** `grid-cols-N` nunca aparece sem prefixo quando N > 2 e as células contêm texto/inputs: `grid-cols-1 sm:grid-cols-3`.
3. **Inputs lado a lado colapsam** em `<sm`: `grid-cols-1 sm:grid-cols-2`. Inputs mantêm `text-base`/16px (anti-zoom iOS — já garantido globalmente em `index.css:199`).
4. **Touch targets ≥ 40px** (ideal 44px). Botões de ícone: mínimo `p-2.5` c/ ícone 16px, ou hit-area inflada (`p-2 -m-1`).
5. **Nada de hover-only.** Ações reveladas por `group-hover` ganham `opacity-100 md:opacity-0 md:group-hover:opacity-100`.
6. **Dialogs:** margem lateral no mobile + `max-h-[90dvh] overflow-y-auto` no *base* (`ui/dialog.tsx`), consumidores herdam.
7. **`dvh` em vez de `vh`** para alturas de viewport (barra de navegador mobile).
8. **Tabelas largas:** wrapper `overflow-x-auto` (nunca `overflow-hidden`); tabelas primárias de trabalho ganham versão em cards `md:hidden`; colunas secundárias `hidden sm:table-cell`.
9. **Larguras fixas absolutas** (`w-80`, `w-96`, `w-[340px]`) sempre com teto: `w-[calc(100vw-2rem)] max-w-*` ou variante `max-sm:`.
10. **Canvas/WebGL/vídeo decorativo tem gate mobile** (`hidden md:block` + fallback estático) e pausa offscreen; respeitar `prefers-reduced-motion`.
11. **Elementos flex com texto:** `min-w-0` + `truncate`/`break-words`; listas horizontais de chips: `overflow-x-auto scrollbar-hide` (utilitário já existe).

### Padrões de referência já no código (replicar, não reinventar)
- **Navbar mobile** (drawer 280px, scroll-lock, safe-areas) — `Navbar.tsx`
- **PropertyCard** (preço em overlay mobile, CTA `hidden md:flex`) — mobile-first exemplar
- **AgencyLeadsKanban** (ramo mobile com swipe + dots) e **BrokerPipeline** (navegação por etapa)
- **LeadCaptureForm** (`grid-cols-1 sm:grid-cols-2`, `min-h-[44px]`, `inputMode`)
- **MarketplacePage** (grade responsiva + filtros em Sheet)
- Carrossel `overflow-x-auto + shrink-0 w-[N] sm:w-[M] + snap-x` — `FeaturedNeighborhoodCards`
- `AccessAuditPanel` (`YAxis width={36}`) como modelo para charts Recharts
- Base global do `index.css`: anti-zoom 16px, `safe-top/bottom`, `scrollbar-hide`, 44px em `.btn-premium`

---

## 2. Plano de implementação por área

### Área A — Infra / Shell (fundação; destrava o resto)

| Sev | Arquivo | Problema → Correção |
|-----|---------|---------------------|
| P0 | `index.html:5` | `user-scalable=no` bloqueia zoom (WCAG) e falta `viewport-fit=cover` (safe-areas retornam 0) → `width=device-width, initial-scale=1.0, viewport-fit=cover` |
| P0 | `ui/dialog.tsx:39` | DialogContent sem margem lateral nem max-h → `w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] overflow-y-auto rounded-lg` |
| P0 | `ui/scroll-expand-hero.tsx` | Hijack de scroll global (`preventDefault` em touchmove no window) prende o usuário → desativar hijack no mobile (mídia já expandida) |
| P0 | `ValuationHeatmap.tsx:70-123` | Classes inexistentes `w-30/w-22/w-18` (bolhas colapsam) + sobreposição em 360px → classes válidas com escala por breakpoint |
| P0 | `PropertyLocationMap.tsx:557,812` | Card POI `w-80` cobre o mapa; `h-[480px]` fixo → card com teto de viewport / bottom-sheet no mobile; altura `h-[360px] sm:h-[480px]` |
| P0 | `DigitalTwinStaging.tsx` | Sidebar esmaga viewport da imagem no mobile; comparador mouse-only → `max-h` na sidebar + handlers touch |
| P1 | `tailwind.config.ts:10` | Container padding fixo 2rem (18% de 360px) → `{ DEFAULT: "1rem", sm: "1.5rem", lg: "2rem" }` |
| P1 | `Navbar.tsx:163` | LanguageSwitcher inacessível no mobile → adicionar ao painel mobile |
| P1 | `ui/ruler-carousel.tsx:41` | `ITEM_WIDTH=460` > viewport → largura responsiva |
| P1 | `ui/wireframe-dotted-globe.tsx` + `InfinitosDestinosSection.tsx` | Dimensão não-reativa a resize/rotação → medir reativamente |
| P1 | `ui/cards-slider-shadcnui.tsx` | dragConstraints sem recálculo em resize; CTA hover-only → resize handler + `max-sm:opacity-100` |
| P2 | `index.css:401` | Film grain `fixed` + `mix-blend-mode` custa scroll perf → desligar `<md` |
| P2 | `index.css` | Sem kill-switch `prefers-reduced-motion` → bloco global |
| P2 | `ui/slider.tsx` | Thumb 20px pequeno p/ touch → hit-area inflada |

### Área B — Páginas públicas

| Sev | Arquivo | Problema → Correção |
|-----|---------|---------------------|
| P0 | `MapSearchPage.tsx:638,863,916` | Card `w-[340px]` fixo vira bottom-sheet no mobile; `100vh`+`pt-20` duplicado → `dvh`; `grid-cols-4` → `grid-cols-2 sm:grid-cols-4`; touch targets |
| P0 | `ListPropertyPage.tsx:447,529-652` | 5 grids de inputs sem colapso sobre ~248px úteis + `p-8` fixo → `grid-cols-1 sm:grid-cols-*` + `p-5 md:p-8` |
| P0 | `HeroSection.tsx:110-209` | 5 vídeos `preload="auto"` simultâneos; pills nowrap vazam → preload só do ativo; pills com `overflow-x-auto scrollbar-hide` |
| P1 | `GuiaPage.tsx:335,265` | Modal do player sem max-h/scroll (quebra em landscape); play hover-only |
| P1 | `NeighborhoodPage.tsx:40,109` | Thumbnails clipadas inacessíveis → `overflow-x-auto`; fallback sem wrap |
| P1 | `CalculatorPage.tsx:396` | Steppers −/+ de 24px → ≥36px |
| P1 | `MarketIntelligencePage.tsx:451,666` | Botões do chat 26-28px → ≥40px |
| P1 | `AnimatedCTASection.tsx` | WebGL 66k vértices sem gate mobile; ícones flutuantes sobrepõem card → `hidden md:block` + fallback |
| P1 | `FirstAccessGate.tsx:152` | `grid-cols-2` fixo com labels longos → colapso |
| P2 | `ServicePlacePage`, `Index` footer, `PropertyComparator` (sticky col + max-h), `AuthPage`, `CheckoutPage` (order resumo), `ContactPage`, `FurnitureDetail`, `AgencyDetail`, `NotFound`, `Marketplace*` | Micro-ajustes (wrap, touch targets, ordem) |

### Área C — Dashboard

| Sev | Arquivo | Problema → Correção |
|-----|---------|---------------------|
| P0 | `DashboardNotifications.tsx:67` | Dropdown `w-96` (384px) estoura viewport → `w-[calc(100vw-2rem)] max-w-sm sm:w-96` |
| P0 | `PropertyPhotoManager.tsx:155` + `FurnitureEditModal.tsx:250` | Ações de foto hover-only = inutilizáveis no touch → sempre visíveis `<md` com scrim |
| P0 | `ImoviewConnector.tsx:255` | Tabela 8 colunas com `overflow-hidden` clipa dados → `overflow-x-auto` |
| P0 | `SourceBarChart.tsx:23` + `ImoviewExecutiveReport/Overview/Condominiums` | `YAxis width={120-180}` come metade do card → width adaptativo (~90 mobile) + tickFormatter truncando |
| P0 | `AgencyLeadRegistry.tsx:459` | Tabela primária 560px mínimos → cards empilhados `md:hidden` + tabela `hidden md:block` |
| P1 | `BrokerPipeline.tsx:450` | Coluna única no mobile impede mover lead → botões ‹/› de etapa no card |
| P1 | `PropertyEditModal.tsx:283` | `grid-cols-3` Cidade/Bairro/CEP → colapso |
| P1 | `BrokerDashboard.tsx:356` | `grid-cols-4` sem breakpoint → `grid-cols-2 sm:grid-cols-4` |
| P1 | `IndicatorsFilterBar.tsx` | Selects de largura fixa em escada → grid 2 col no mobile |
| P1 | `DashboardCredits`, `DashboardCalendar` (`p-3 sm:p-6`), `RankingTable` (paginação 36px), `ImoviewUsers` (colunas `hidden sm:table-cell`), `AgencyLeadRegistry` toolbar, `BrokerProfileEdit`, `FurnitureEditModal` grids | Conforme auditoria |
| P2 | `DashboardPage` topbar (truncate + "Exportar" só ícone), iframe min-h, selects nativos `text-base`, gauge `-mt-20` → absolute overlay | Polish |

### Área D — Componentes compartilhados / Onboarding

| Sev | Arquivo | Problema → Correção |
|-----|---------|---------------------|
| P1 | `BrokerScheduler.tsx:420` | Telefone/E-mail `grid-cols-2` sem colapso em dialog de 360px → `grid-cols-1 sm:grid-cols-2`; remover `autoFocus` |
| P1 | `AppointmentBooking.tsx:107,138` | Idem + slots `py-2` (34px) → `py-3` |
| P1 | `FullscreenGallery.tsx:183,199` | `justify-center`+overflow corta thumbs iniciais; setas 48px comem 27% da foto → fix flexbox + `hidden sm:flex` |
| P1 | `VirtualTour.tsx:57,108` | Pan do zoom mouse-only → touch handlers; `container` → `px-4 md:px-6` |
| P1 | `WizardStepLayout.tsx:114` | Navegação não-sticky em steps longos → sticky bottom c/ safe-area; labels `text-[9px]` → 10px |
| P2 | `RegionAnalysis` banner WSI, `PhotoGate` botões sem wrap, `AIConcierge` close 22px, `RentalSimulator` tooltip→popover, `OnboardingPage` grid, `BuyerOnboarding`/`BrokerOnboarding` grids | Conforme auditoria |

---

## 3. O que NÃO tocar (já mobile-first)

`FindIn24hPage`, `ListFurniturePage`, `InstitutionalPage`, `BoostSuccessPage`, `ResetPasswordPage`, `StoriesTestimonials`, `PlansSection` (estrutura), `FeaturedNeighborhoodCards`, `RecommendedProperties`, `PropertyCard`, `UnifiedPropertyFilters`, `AIAssistant`, `FloatingWhatsApp`, `LeadCaptureForm`, `ARFurniturePreview`, `ScheduleVisitModal`, `BrokerContactDialog`, `SMSVerification`, `LinkedFurnitureSection`, `NeighborhoodScores`, painéis laterais do dashboard (`LeadDetailPanel` etc.), `AgencyLeadsKanban`, `ImoviewPanel` (estrutura), `DonutChart`, `FunnelChart`, `KpiCard`, `MonthlyPerformanceChart`, `DashboardMyProperties`, `ImoviewProperties`, `BuyerDashboard`, `AccessAuditPanel`.

Dead code identificado (não importado por ninguém — não mexer, candidato a remoção futura): `GalaxyBackground.tsx`, `ui/ethereal-beams.tsx`, `src/App.css`.

## 4. Critérios de aceite

1. Nenhum overflow horizontal de página em 360–430px.
2. Toda ação disponível via hover tem equivalente touch.
3. Inputs legíveis (nunca < ~120px de largura útil com placeholder longo).
4. Dialogs/modais sempre roláveis e dentro do viewport (incl. landscape).
5. Zoom por pinch permitido (WCAG 1.4.4).
6. `npm run build` e `npm test` verdes; zero mudança visual em desktop (≥1024px) além das intencionais.
