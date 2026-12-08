import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Navigate, Routes, Route } from "react-router-dom";
import ScrollToTop from "@/components/ScrollToTop";
import { AuthProvider } from "@/contexts/AuthContext";
import AvisoSenhaPadrao from "@/components/auth/AvisoSenhaPadrao";
import AvisoAceite from "@/components/auth/AvisoAceite";
import { ActiveRoleProvider } from "@/contexts/ActiveRoleContext";
import { PropertyModeProvider } from "@/contexts/PropertyModeContext";
import { ReferralProvider } from "@/contexts/ReferralContext";
import { Suspense } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

// Home is eager (LCP). Everything else is code-split for faster initial load.
// Usamos lazyWithRetry para auto-recarregar quando o usuário pega um chunk
// com hash antigo (após um deploy novo) — evita a tela "Algo deu errado".
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
const PropertyDetail = lazyWithRetry(() => import("./pages/PropertyDetail"));
const ContactPage = lazyWithRetry(() => import("./pages/ContactPage"));
const MarketIntelligencePage = lazyWithRetry(() => import("./pages/MarketIntelligencePage"));
const AuthPage = lazyWithRetry(() => import("./pages/AuthPage"));
const AuthCallbackPage = lazyWithRetry(() => import("./pages/AuthCallbackPage"));
const MafuzEarthPage = lazyWithRetry(() => import("./pages/MafuzEarthPage"));
const SolicitarAcessoPage = lazyWithRetry(() => import("./pages/SolicitarAcessoPage"));
const DashboardPage = lazyWithRetry(() => import("./pages/DashboardPage"));
const ConviteCorretorPage = lazyWithRetry(() => import("./pages/ConviteCorretorPage"));
const SelecaoPage = lazyWithRetry(() => import("./pages/SelecaoPage"));
const MinhaAreaPage = lazyWithRetry(() => import("./pages/MinhaAreaPage"));
const RelatorioMensalPage = lazyWithRetry(() => import("./pages/RelatorioMensalPage"));
const ApresentacaoPage = lazyWithRetry(() => import("./pages/ApresentacaoPage"));
const ResetPasswordPage = lazyWithRetry(() => import("./pages/ResetPasswordPage"));
const MapSearchPage = lazyWithRetry(() => import("./pages/MapSearchPage"));
const MarketplacePage = lazyWithRetry(() => import("./pages/MarketplacePage"));
const NeighborhoodPage = lazyWithRetry(() => import("./pages/NeighborhoodPage"));
const InstitutionalPage = lazyWithRetry(() => import("./pages/InstitutionalPage"));
const FindIn24hPage = lazyWithRetry(() => import("./pages/FindIn24hPage"));
const GuiaPage = lazyWithRetry(() => import("./pages/GuiaPage"));
const SobrePage = lazyWithRetry(() => import("./pages/SobrePage"));
const BairroEditorialPage = lazyWithRetry(() => import("./pages/BairroEditorialPage"));
const CalculatorPage = lazyWithRetry(() => import("./pages/CalculatorPage"));
const SellWithMafuzPage = lazyWithRetry(() => import("./pages/SellWithMafuzPage"));
const ListPropertyPage = lazyWithRetry(() => import("./pages/ListPropertyPage"));

// A pré-visualização local (arquivo único aberto com duplo clique) usa rotas com "#":
// um arquivo aberto do computador não tem servidor para resolver /imovel/123.
const Router = import.meta.env.VITE_ROUTER === "hash" ? HashRouter : BrowserRouter;
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import AuthErrorWatcher from "./components/AuthErrorWatcher";
import ConsentimentoCookies from "./components/ConsentimentoCookies";
import ToquesDeRolagem from "./components/ToquesDeRolagem";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <Router>
        <ScrollToTop />
        <AuthErrorWatcher />
        <ConsentimentoCookies />
        <ToquesDeRolagem />
        <AuthProvider>
          <ActiveRoleProvider>
          <PropertyModeProvider>
            <ReferralProvider>
            <Suspense fallback={<div className="min-h-[60vh]" />}>
            <Routes>
              {/* Site público */}
              <Route path="/" element={<Index />} />
              <Route path="/imoveis" element={<MarketplacePage />} />
              <Route path="/imovel/:id" element={<PropertyDetail />} />
              <Route path="/buscar" element={<MapSearchPage />} />
              <Route path="/bairro/:slug" element={<NeighborhoodPage />} />
              <Route path="/buscar-em-24h" element={<FindIn24hPage />} />
              <Route path="/venda-seu-imovel" element={<ListPropertyPage />} />
              <Route path="/avaliacao" element={<SellWithMafuzPage />} />
              <Route path="/mercado" element={<MarketIntelligencePage />} />
              <Route path="/calculadora" element={<CalculatorPage />} />
              <Route path="/guia" element={<GuiaPage />} />
              <Route path="/mundo-3d" element={<Navigate to="/buscar" replace />} />
              <Route path="/contato" element={<ContactPage />} />
              <Route path="/sobre" element={<SobrePage />} />
              <Route path="/bairros/:slug" element={<BairroEditorialPage />} />
              <Route path="/institucional/sobre" element={<Navigate to="/sobre" replace />} />
              <Route path="/institucional/:tipo" element={<InstitutionalPage />} />

              {/* Equipe MAFUZ: administradores e corretores */}
              <Route path="/login" element={<AuthPage />} />
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/acesso-corretor" element={<SolicitarAcessoPage />} />
              <Route path="/corretor/convite" element={<ConviteCorretorPage />} />
              <Route path="/painel" element={<DashboardPage />} />
              <Route path="/painel/relatorio" element={<RelatorioMensalPage />} />
              <Route path="/painel/apresentacao" element={<ApresentacaoPage />} />
              <Route path="/earth" element={<MafuzEarthPage />} />
              <Route path="/selecao" element={<SelecaoPage />} />
              <Route path="/minha-area" element={<MinhaAreaPage />} />
              <Route path="/captura-3d" element={<Navigate to="/venda-seu-imovel" replace />} />

              {/* Endereços antigos continuam funcionando */}
              <Route path="/painel" element={<Navigate to="/painel" replace />} />
              <Route path="/anunciar" element={<Navigate to="/venda-seu-imovel" replace />} />
              <Route path="/onboarding/*" element={<Navigate to="/acesso-corretor" replace />} />
              <Route path="/onboarding" element={<Navigate to="/acesso-corretor" replace />} />

              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
            <PWAInstallPrompt />
            <AvisoSenhaPadrao />
            <AvisoAceite />
            </ReferralProvider>
          </PropertyModeProvider>
          </ActiveRoleProvider>
        </AuthProvider>
      </Router>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
