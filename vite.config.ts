import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";

/**
 * Brand config at config time — espelha src/lib/brand.ts mas avalia
 * em build/dev (Node), não no bundle do cliente. Mantém o switch único
 * via VITE_BRAND no .env para HTML, manifest, sitemap e robots.
 */
type BrandConfig = {
  key: "mafuz";
  name: string;
  legalName: string;
  tagline: string;
  siteUrl: string;
  founder: string;
  favicon: string;
  keywords: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  pwaShortName: string;
  pwaDescription: string;
};

// Espelha src/lib/brand.ts (lido em build, no Node) para HTML, manifest, sitemap e robots.
const MAFUZ: BrandConfig = {
  key: "mafuz",
  name: "Mafuz",
  legalName: "Mafuz Imóveis de Luxo",
  tagline: "Imóveis de alto padrão em Nova Lima, BH e Lagoa Santa",
  siteUrl: "https://mafuzimoveisdeluxo.com",
  founder: "Fernando Mafuz",
  favicon: "/favicon-mafuz.svg",
  keywords:
    "Mafuz, Mafuz Imóveis, imóveis de luxo, alto padrão, Vila da Serra, Vale do Sereno, Alphaville Lagoa dos Ingleses, Nova Lima, Lagoa Santa, Gran Royalle, Belvedere, Lourdes, Savassi, Belo Horizonte, casa em condomínio, cobertura, lote, comprar imóvel de luxo, vender imóvel de luxo",
  description:
    "Mafuz Imóveis de Luxo: casas, apartamentos, coberturas e lotes de alto padrão em Nova Lima, Belo Horizonte e Lagoa Santa. Curadoria, avaliação e atendimento com corretor dedicado. CRECI MG 7035.",
  ogTitle: "Mafuz Imóveis de Luxo",
  ogDescription:
    "Imóveis de alto padrão no Vila da Serra, Alphaville Lagoa dos Ingleses, Lagoa Santa e nos melhores bairros de BH. Mais de 340 contratos assinados.",
  pwaShortName: "Mafuz",
  pwaDescription: "Imóveis de alto padrão em Nova Lima, Belo Horizonte e Lagoa Santa.",
};

const resolveBrand = (mode: string): BrandConfig => {
  loadEnv(mode, process.cwd(), "VITE_");
  return MAFUZ;
};

const SITEMAP_PATHS = [
  { loc: "/", changefreq: "daily", priority: "1.0" },
  { loc: "/buscar", changefreq: "daily", priority: "0.9" },
  { loc: "/venda-seu-imovel", changefreq: "monthly", priority: "0.8" },
  { loc: "/mercado", changefreq: "weekly", priority: "0.7" },
  { loc: "/contato", changefreq: "monthly", priority: "0.6" },
  { loc: "/institucional/sobre", changefreq: "monthly", priority: "0.7" },
  { loc: "/institucional/privacidade", changefreq: "yearly", priority: "0.4" },
  { loc: "/institucional/termos", changefreq: "yearly", priority: "0.4" },
  { loc: "/imoveis", changefreq: "daily", priority: "0.9" },
  { loc: "/buscar-em-24h", changefreq: "monthly", priority: "0.6" },
  { loc: "/calculadora", changefreq: "monthly", priority: "0.5" },
  { loc: "/guia", changefreq: "monthly", priority: "0.5" },
];

const buildSitemap = (brand: BrandConfig) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITEMAP_PATHS.map(
  (u) =>
    `  <url>\n    <loc>${brand.siteUrl}${u.loc}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
).join("\n")}
</urlset>
`;

const buildRobots = (brand: BrandConfig) =>
  `User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: Twitterbot
Allow: /

User-agent: facebookexternalhit
Allow: /

User-agent: *
Allow: /

# Páginas privadas
Disallow: /dashboard
Disallow: /painel
Disallow: /minha-area
Disallow: /login
Disallow: /onboarding
Disallow: /reset-password

Sitemap: ${brand.siteUrl}/sitemap.xml
Sitemap: ${brand.siteUrl}/sitemap-imoveis.xml
`;

const HTML_REPLACEMENTS = (brand: BrandConfig): Record<string, string> => ({
  "{{BRAND_NAME}}": brand.name,
  "{{BRAND_LEGAL_NAME}}": brand.legalName,
  "{{BRAND_TAGLINE}}": brand.tagline,
  "{{BRAND_SITE_URL}}": brand.siteUrl,
  "{{BRAND_FOUNDER}}": brand.founder,
  "{{BRAND_FAVICON}}": brand.favicon,
  "{{BRAND_KEYWORDS}}": brand.keywords,
  "{{BRAND_DESCRIPTION}}": brand.description,
  "{{BRAND_OG_TITLE}}": brand.ogTitle,
  "{{BRAND_OG_DESCRIPTION}}": brand.ogDescription,
});

const brandPlugin = (brand: BrandConfig): Plugin => {
  const replacements = HTML_REPLACEMENTS(brand);
  const applyReplacements = (input: string) =>
    Object.entries(replacements).reduce(
      (acc, [token, value]) => acc.split(token).join(value),
      input,
    );

  return {
    name: "brand-config",
    transformIndexHtml(html) {
      return applyReplacements(html);
    },
    configureServer(server) {
      // Serve brand-aware sitemap.xml e robots.txt em dev
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        if (req.url === "/sitemap.xml" || req.url.startsWith("/sitemap.xml?")) {
          res.setHeader("Content-Type", "application/xml; charset=utf-8");
          res.end(buildSitemap(brand));
          return;
        }
        if (req.url === "/robots.txt" || req.url.startsWith("/robots.txt?")) {
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end(buildRobots(brand));
          return;
        }
        next();
      });
    },
    generateBundle() {
      // Emit brand-aware sitemap.xml e robots.txt no build
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: buildSitemap(brand),
      });
      this.emitFile({
        type: "asset",
        fileName: "robots.txt",
        source: buildRobots(brand),
      });
    },
  };
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const activeBrand = resolveBrand(mode);
  // "npm run build:preview" gera preview/mafuz-preview.html: o site inteiro em um
  // arquivo que abre com duplo clique, sem servidor. Ver scripts/build-preview.mjs.
  const isLocalPreview = mode === "preview-local";
  // eslint-disable-next-line no-console
  console.log(`[brand] ${activeBrand.legalName}`);
  return {
  base: isLocalPreview ? "./" : "/",
  define: isLocalPreview ? { "import.meta.env.VITE_ROUTER": JSON.stringify("hash") } : {},
  build: isLocalPreview
    ? {
        outDir: "preview-build",
        emptyOutDir: true,
        cssCodeSplit: false,
        assetsInlineLimit: 100_000_000,
        chunkSizeWarningLimit: 100_000,
        modulePreload: false,
        rollupOptions: { output: { inlineDynamicImports: true } },
      }
    : undefined,
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    brandPlugin(activeBrand),
    !isLocalPreview && VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "favicon-mafuz.svg",
        "og-mafuz.jpg",
        "favicon.ico",
        "pwa-192.png",
        "pwa-512.png",
        "pwa-maskable-512.png",
      ],
      workbox: {
        // `/camadas/` são as experiências 3D em HTML estático (iframe).
        //
        // Sem estar no denylist, o service worker responde a navegação do
        // iframe com o fallback do SPA — a camada carrega a home dentro dela.
        // E sem o globIgnores, o HTML da camada entra no precache e passa a ser
        // servido pelo SW mesmo depois de o arquivo real mudar no deploy.
        //
        // Em produção as camadas vivem em outro host (camadas.<dominio>) e o SW
        // não tem escopo sobre elas. Isto cobre dev e a rota de contingência —
        // ver docs/walkthrough-splat-integracao.md, seções 4.2 e 4.3.
        navigateFallbackDenylist: [/^\/~oauth/, /^\/camadas\//],
        globPatterns: ["**/*.{js,css,html,ico,png,svg,jpg,webp,woff2}"],
        globIgnores: ["**/camadas/**"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.tile\..*\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "map-tiles",
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /^https:\/\/.*supabase.*\/rest\/.*/i,
            handler: "NetworkFirst",
            options: {
              cacheName: "api-cache",
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 5 },
            },
          },
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp)$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "images",
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
      manifest: {
        name: activeBrand.legalName,
        short_name: activeBrand.pwaShortName,
        description: activeBrand.pwaDescription,
        theme_color: "#111110",
        background_color: "#111110",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        scope: "/",
        lang: "pt-BR",
        dir: "ltr",
        categories: ["business", "lifestyle"],
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        screenshots: [],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  };
});
