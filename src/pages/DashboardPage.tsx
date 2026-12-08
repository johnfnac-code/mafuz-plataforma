import { useEffect, useState, useRef, lazy, Suspense } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutGrid, CalendarDays, FileText, Settings2, LogOut, Award,
  Bell, Users2, Target, BarChart3, Building2, Puzzle, Menu, X, Download,
  Heart, ChevronDown, ChevronUp, ShieldCheck, Megaphone, Zap, Brain, Gift, Briefcase, UserPlus, Home, Sofa, Coins, Eye, Wand2, Radar, MessageCircle
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";

import Navbar from "@/components/Navbar";
import DashboardMyProperties from "@/components/dashboard/DashboardMyProperties";
import FunilGestao from "@/components/dashboard/FunilGestao";
import ConversasWhatsApp from "@/components/dashboard/ConversasWhatsApp";
import DashboardCalendar from "@/components/dashboard/DashboardCalendar";
import DashboardDocuments from "@/components/dashboard/DashboardDocuments";
import DashboardSettings from "@/components/dashboard/DashboardSettings";
import DashboardNotifications from "@/components/dashboard/DashboardNotifications";
import GestaoPessoas from "@/components/dashboard/GestaoPessoas";
import AgencyLeadsKanban from "@/components/dashboard/AgencyLeadsKanban";
import AgencyLeadRegistry from "@/components/dashboard/AgencyLeadRegistry";
import StudioPainel from "@/components/studio/StudioPainel";
import EarthEntrada from "@/components/earth/EarthEntrada";
import CaptacoesGabi from "@/components/dashboard/CaptacoesGabi";
import NewListingsManager from "@/components/dashboard/NewListingsManager";
import PropertySearchQueue from "@/components/dashboard/PropertySearchQueue";
import PainelVisaoGeral from "@/components/dashboard/PainelVisaoGeral";
import SegundoCerebro from "@/components/dashboard/SegundoCerebro";
import BrokerPipeline from "@/components/dashboard/BrokerPipeline";
import AgencyAnalytics from "@/components/dashboard/AgencyAnalytics";
import AccessAuditPanel from "@/components/dashboard/AccessAuditPanel";
import ImoviewConnector from "@/components/dashboard/ImoviewConnector";
import ImoviewPanel from "@/components/dashboard/ImoviewPanel";
import BuyerDashboard from "@/components/dashboard/BuyerDashboard";
import BrokerDashboardView from "@/components/dashboard/BrokerDashboard";
import BrokerPropertyMatches from "@/components/dashboard/BrokerPropertyMatches";
import PredictiveCRM from "@/components/dashboard/PredictiveCRM";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAgencyId } from "@/hooks/useAgencyId";
import { useOwnedListings } from "@/hooks/useOwnedListings";
import { useActiveRole } from "@/contexts/ActiveRoleContext";
import {
  withOwnerTabs, buyerCalendarScope, isPersonalRole, personalAccountTabs,
  personalDefaultTab, personalRoleKey, PERSONAL_ROLE_LABEL,
} from "@/lib/dashboardTabs";
import { useRealtimeLeadAlerts } from "@/hooks/useRealtimeLeadAlerts";
import FocusModeToggle from "@/components/FocusModeToggle";
import { MafuzMonogram, MafuzWordmark } from "@/components/BrandLogo";
import {
  IconePainel, IconeConversa, IconeFunil, IconePipeline, IconeCalendario, IconeCarteira, IconeAprovacao,
  IconeNovo, IconeEquipe, IconeCerebro, IconeBase, IconeLeads, IconeAuditoria, IconeIntegracao, IconeConta,
  IconeSair, IconeSino, IconeSite, IconeMenu, IconeFechar, IconeFavorito, IconeStudio, IconeCaptacao, IconeEarth,
} from "@/components/icones/IconesMafuz";
import { BRAND_NAME, BRAND_KEY } from "@/lib/brand";
import { finalizarConvite, type DadosConvite } from "@/lib/conviteCorretor";

type TabKey = "controle" | "funil" | "conversas" | "properties" | "calendar" | "proposals" | "documents" | "settings" | "brokers" | "leads" | "lead_registry" | "pending_listings" | "new_listings" | "pending_agencies" | "analytics" | "access_audit" | "integrations" | "overview" | "favorites" | "broker_overview" | "broker_matches" | "predictive_crm" | "referral" | "internal_ai" | "imoview" | "furniture" | "pending_brokers" | "search_queue" | "studio" | "captacao" | "earth";

type Aba = { key: TabKey; label: string; icon: any; group?: string; hint?: string };

/*
 * Menu do painel MAFUZ. Quatro blocos que respondem a quatro perguntas:
 * o que está acontecendo (Operação), o que temos para vender (Carteira),
 * o que os dados dizem e o que a IA faz por nós (Inteligência) e quem sou eu
 * aqui (Configurações).
 */
const baseTabs: Aba[] = [
  { key: "properties", label: "Meus imóveis", icon: IconeCarteira, group: "Carteira" },
  { key: "calendar", label: "Visitas", icon: IconeCalendario, group: "Operação" },
  { key: "settings", label: "Minha conta", icon: IconeConta, group: "Configurações" },
];

const buyerTabs: Aba[] = [
  { key: "overview", label: "Painel", icon: IconePainel, group: "Operação" },
  { key: "favorites", label: "Favoritos", icon: IconeFavorito, group: "Operação" },
  { key: "calendar", label: "Visitas", icon: IconeCalendario, group: "Operação" },
  { key: "settings", label: "Minha conta", icon: IconeConta, group: "Configurações" },
];

/**
 * Abas de quem anuncia — entram no menu de QUALQUER perfil que tenha anúncio.
 * Ser dono de anúncio é fato, não papel.
 */
const ownerTabs: Aba[] = [
  { key: "properties", label: "Meus imóveis", icon: IconeCarteira, group: "Carteira" },
];

/* Administração MAFUZ (imobiliária e super admin usam o mesmo menu).
   "Aprovações" deixou de ser item solto: vive dentro de Novos imóveis. */
const menuAdministracao = (corretores: TabKey): Aba[] => [
  { key: "controle", label: "Painel", icon: IconePainel, group: "Operação" },
  { key: "leads", label: "Pipeline", icon: IconePipeline, group: "Operação" },
  { key: "calendar", label: "Visitas", icon: IconeCalendario, group: "Operação" },
  { key: "conversas", label: "Conversas", icon: IconeConversa, group: "Operação", hint: "WhatsApp · Gabi" },
  { key: corretores, label: "Pessoas", icon: IconeEquipe, group: "Operação" },
  { key: "lead_registry", label: "Leads", icon: IconeLeads, group: "Carteira" },
  { key: "properties", label: "Imóveis", icon: IconeCarteira, group: "Carteira" },
  { key: "new_listings", label: "Novos imóveis", icon: IconeNovo, group: "Carteira" },
  { key: "captacao", label: "Captações", icon: IconeCaptacao, group: "Carteira" },
  { key: "internal_ai", label: "Mafuz GPT", icon: IconeCerebro, group: "Inteligência", hint: "2º Cérebro" },
  { key: "studio", label: "Studio", icon: IconeStudio, group: "Inteligência" },
  { key: "earth", label: "Earth", icon: IconeEarth, group: "Inteligência", hint: "Acesso demo" },
  { key: "access_audit", label: "Auditoria", icon: IconeAuditoria, group: "Inteligência" },
  { key: "integrations", label: "Integrações", icon: IconeIntegracao, group: "Inteligência" },
  { key: "settings", label: "Minha conta", icon: IconeConta, group: "Configurações" },
];

const agencyTabs: Aba[] = menuAdministracao("brokers");

// Super admin MAFUZ: a mesma operação; a gestão de corretores é a mesma tela.
const superAdminTabs: Aba[] = menuAdministracao("pending_brokers");

const brokerTabs: Aba[] = [
  { key: "broker_overview", label: "Meu dia", icon: IconePainel, group: "Operação" },
  { key: "conversas", label: "Conversas", icon: IconeConversa, group: "Operação" },
  { key: "leads", label: "Pipeline", icon: IconePipeline, group: "Operação" },
  { key: "calendar", label: "Visitas", icon: IconeCalendario, group: "Operação" },
  { key: "lead_registry", label: "Leads", icon: IconeLeads, group: "Carteira" },
  { key: "properties", label: "Imóveis", icon: IconeCarteira, group: "Carteira" },
  { key: "internal_ai", label: "Mafuz GPT", icon: IconeCerebro, group: "Inteligência", hint: "2º Cérebro" },
  { key: "earth", label: "Earth", icon: IconeEarth, group: "Inteligência", hint: "Acesso demo" },
  { key: "settings", label: "Minha conta", icon: IconeConta, group: "Configurações" },
];

/**
 * "Painel" sozinho não diz de quem é o painel — e quem acumula papéis (corretor
 * que também administra a imobiliária) troca de perfil sem nenhum sinal de qual
 * está vendo. O rótulo do menu continua curto, porque a sidebar é estreita; o
 * título do cabeçalho, que tem espaço, nomeia o perfil ativo.
 */
const dashboardTitleByRole: Record<string, string> = {
  super_admin: "Administração",
  agency: "Administração",
  broker: "Corretor",
  /* Item 86: eram "Painel do Cliente" e "Painel do Proprietário" — dois nomes
     para a mesma conta, e a pessoa que acumulava os dois lia um nome diferente
     dependendo de qual metade do menu tinha aberto por último. */
  buyer_private: PERSONAL_ROLE_LABEL,
  seller_private: PERSONAL_ROLE_LABEL,
};

// Chaves aceitas no `?tab=` da URL — derivadas das próprias listas para não
// virarem uma segunda cópia da união TabKey, que sairia do ar sem avisar.
const ALL_TAB_KEYS = new Set<string>(
  [...baseTabs, ...buyerTabs, ...ownerTabs, ...agencyTabs, ...superAdminTabs, ...brokerTabs]
    .map(t => t.key),
);

// A lista `dashboardTabs` (overview / broker_overview / imoview) saiu daqui: o
// nome do perfil não depende mais de qual aba está aberta — ver `activeRoleTitle`.

interface PropertyOption {
  id: string;
  title: string;
  neighborhood: string;
}

const DashboardPage = () => {
  const { user, profile, roles, loading, rolesLoading, signOut } = useAuth();
  const { agencyId } = useAgencyId();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const isSuperAdmin = roles.includes("super_admin" as any);
  const isAgency = roles.includes("agency" as any);
  /* `isSeller` = a pessoa se cadastrou como proprietário. Vale mesmo sem anúncio
     publicado: quem escolheu "quero anunciar" e ainda não publicou também precisa
     da aba de imóveis — antes não tinha para onde ir. */
  const isSeller = roles.includes("seller_private");
  const isBroker = roles.includes("broker" as any);

  /* Item 86: "Cliente" e "Proprietário" eram duas entradas para a MESMA pessoa,
     com menus que eram metades complementares — de um lado favoritos e visitas,
     do outro os imóveis dela e o MFI. Para ver o conjunto era preciso trocar de
     perfil no meio do trabalho. Agora é uma entrada só, e o menu se monta pelo
     que é verdade sobre a conta (ver `personalAccountTabs`).

     Corretor e imobiliária seguem separados: ali o chapéu muda o que é
     PERMITIDO, não só o que aparece. */
  const contaPessoalKey = personalRoleKey(roles.map(String));
  const roleOptions = [
    ...(isSuperAdmin ? [{ key: "super_admin", label: "Super Admin", icon: ShieldCheck }] : []),
    ...(isBroker ? [{ key: "broker", label: "Corretor", icon: ShieldCheck }] : []),
    ...(isAgency ? [{ key: "agency", label: "Administrador", icon: Building2 }] : []),
  ];

  // O perfil ativo saiu daqui para o ActiveRoleContext. Como estado local ele
  // não existia fora do painel — e era por isso que a página do imóvel oferecia
  // vaga de corretor a quem estava atuando como proprietário. Agora é
  // compartilhado (e persistido, então trocar de perfil e navegar não perde a
  // escolha).
  const { activeRole, setActiveRole } = useActiveRole();
  const [profileExpanded, setProfileExpanded] = useState(false);
  const activeRoleIsSuperAdmin = activeRole === "super_admin";
  const activeRoleIsAgency = activeRole === "agency";
  const activeRoleIsBroker = activeRole === "broker";

  // The Imoview "Painel de Controle" tab is gated to the canonical
  // administration agency. Other agencies on the
  // platform don't have an Imoview integration of their own yet.
  const [isMainAgency, setIsMainAgency] = useState(false);

  useEffect(() => {
    if (!user || !agencyId) { setIsMainAgency(false); return; }
    // Compara contra o tenant resolvido (não user.id) para que co-admins da
    // também habilitem a aba Imoview.
    supabase.rpc("mafuz_main_agency_id").then(({ data, error }) => {
      if (!error && data === agencyId) setIsMainAgency(true);
    });
  }, [user, agencyId]);

  /* Anúncios do próprio usuário — decide as abas de gestão, o escopo da agenda e
     a aba de entrada da conta pessoal. Sobe até aqui porque `defaultTab`, logo
     abaixo, depende dele. */
  const owned = useOwnedListings(user);

  const defaultTab: TabKey = activeRoleIsSuperAdmin
    ? "controle"
    : activeRoleIsAgency
    ? "controle"
    : isPersonalRole(activeRole) ? personalDefaultTab(owned.hasAny) : activeRoleIsBroker ? "broker_overview" : "properties";

  /* `?tab=` abre o painel direto numa aba — é assim que o contador de créditos
     da Navbar leva para Planos e Créditos. Vale enquanto o usuário não trocar
     de perfil: a troca continua mandando para o painel do novo perfil. */
  const [searchParams] = useSearchParams();
  const tabDaUrl = searchParams.get("tab");
  const deepLink = useRef<TabKey | null>(
    tabDaUrl === "pending_listings" ? "new_listings" : tabDaUrl && ALL_TAB_KEYS.has(tabDaUrl) ? (tabDaUrl as TabKey) : null,
  );

  const [activeTab, setActiveTab] = useState<TabKey>(deepLink.current ?? defaultTab);
  const [subNovos, setSubNovos] = useState<"publicados" | "aprovacoes">(tabDaUrl === "pending_listings" ? "aprovacoes" : "publicados");
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // showTour removed — onboarding tour disabled
  const [exporting, setExporting] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useRealtimeLeadAlerts();

  // Corretor convidado que confirmou o e-mail: conclui o vínculo no primeiro login.
  const { refreshRoles } = useAuth();
  useEffect(() => {
    const convite = (user?.user_metadata as { convite_mafuz?: DadosConvite } | undefined)?.convite_mafuz;
    if (!user || rolesLoading || !convite || roles.includes("broker" as never)) return;
    finalizarConvite(user, convite).then(() => refreshRoles()).catch(() => {});
  }, [user, rolesLoading, roles, refreshRoles]);

  const [userProperties, setUserProperties] = useState<PropertyOption[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  // Solicitação de imobiliária aguardando aprovação do super admin (usuário ainda sem role).
  const [agencyRequest, setAgencyRequest] = useState<{ approval_status: string; rejection_reason: string | null } | null>(null);

  useEffect(() => {
    if (!user || roles.length > 0) { setAgencyRequest(null); return; }
    supabase.from("agency_profiles").select("approval_status, rejection_reason").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => setAgencyRequest((data as { approval_status: string; rejection_reason: string | null } | null) ?? null));
  }, [user, roles.length]);

  /* Item 86: comprador e proprietário compartilham UM menu. `wsiTab` sai de
     `baseTabs` para entrar só quando há anúncio — score de imóvel sem imóvel abre
     numa tela vazia que não explica o que deveria estar ali. */
  const contaPessoalAtiva = isPersonalRole(activeRole);
  const wsiTab = null;

  const tabsDoPerfil = activeRoleIsSuperAdmin
    ? superAdminTabs
    : activeRoleIsAgency
    ? agencyTabs.filter(t => t.key !== "imoview" || isMainAgency)
    : contaPessoalAtiva
    ? personalAccountTabs(buyerTabs, ownerTabs, wsiTab, {
        ownsListings: owned.hasAny,
        declaredOwner: isSeller,
      })
    : activeRoleIsBroker ? brokerTabs : baseTabs;

  // Quem anuncia enxerga o que anunciou, seja qual for o perfil ativo. Sem
  // isto, o comprador que usa "Anunciar" perde o imóvel de vista: ele é criado
  // com o user_id dele e não aparece em aba nenhuma do painel dele.
  const tabs = owned.hasAny ? withOwnerTabs(tabsDoPerfil, ownerTabs) : tabsDoPerfil;

  const activeTabLabel = tabs.find(t => t.key === activeTab)?.label || "Dashboard";

  /**
   * Nome do perfil ativo, SEMPRE visível no cabeçalho.
   *
   * A versão anterior só trocava o título nas abas listadas em `dashboardTabs`
   * (overview / broker_overview / imoview). O proprietário abre em "Meus
   * Imóveis" e o super admin em "Imóveis Pendentes" — nenhuma das duas estava
   * na lista, então esses dois perfis NUNCA viam o próprio nome. Era o relato:
   * "o texto referente à adição do painel do proprietário não está aparecendo".
   *
   * Agora o perfil é uma linha fixa acima do título, em toda aba. Quem acumula
   * papéis sabe com qual está atuando mesmo estando em Configurações ou Visitas
   * — que é justamente quando a dúvida aparece.
   */
  const activeRoleTitle = dashboardTitleByRole[activeRole] ?? "";

  /* A contagem de anúncios chega DEPOIS do primeiro render (é consulta). No
     primeiro render `hasAny` é false e a conta pessoal abre em "Painel"; quando o
     número chega, quem tem anúncio deveria estar em "Meus Imóveis".

     A correção acontece UMA vez e só se a pessoa ainda estiver na aba de entrada
     provisória — senão a contagem chegando derrubaria a aba que ela acabou de
     clicar, que é pior que abrir na aba errada. */
  const abaCorrigida = useRef(false);
  useEffect(() => {
    if (abaCorrigida.current || owned.loading) return;
    abaCorrigida.current = true;
    if (deepLink.current || !isPersonalRole(activeRole)) return;
    setActiveTab(prev => (prev === "overview" ? personalDefaultTab(owned.hasAny) : prev));
  }, [owned.loading, owned.hasAny, activeRole]);

  // Guarda o perfil que este efeito já viu: só a TROCA de perfil manda o
  // usuário de volta ao painel dela. `isMainAgency` chega depois do primeiro
  // render (é uma RPC) e sem isto derrubaria o deep link no meio do caminho.
  const perfilRenderizado = useRef(activeRole);

  useEffect(() => {
    const newDefault: TabKey = activeRoleIsSuperAdmin
      ? "controle"
      : activeRoleIsAgency
      ? "controle"
      : isPersonalRole(activeRole) ? personalDefaultTab(owned.hasAny) : activeRoleIsBroker ? "broker_overview" : "properties";
    const trocouPerfil = perfilRenderizado.current !== activeRole;
    perfilRenderizado.current = activeRole;
    if (deepLink.current && !trocouPerfil) return;
    deepLink.current = null;
    setActiveTab(newDefault);
  }, [activeRole, isMainAgency]);

  useEffect(() => {
    if (!loading && !user) navigate("/login");
    // Painel restrito à equipe MAFUZ: quem não é administrador nem corretor vê o aviso abaixo.
    // Welcome tour removed — was hurting mobile UX
  }, [loading, user, roles, profile, navigate]);

  useEffect(() => {
    if (!user) return;
    const fetchProps = async () => {
      const { data } = await supabase.from("properties").select("id, title, neighborhood").eq("user_id", user.id).order("created_at", { ascending: false });
      const props = (data || []) as PropertyOption[];
      setUserProperties(props);
      if (props.length > 0 && !selectedPropertyId) setSelectedPropertyId(props[0].id);
    };
    fetchProps();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const fetchNotifs = async () => {
      const { count } = await supabase.from("notifications").select("*", { count: "exact", head: true }).eq("user_id", user.id).eq("read", false);
      setUnreadNotifications(count || 0);
    };
    fetchNotifs();
    const channel = supabase.channel("notifications-count").on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, () => fetchNotifs()).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/export-report`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ format: "csv" }),
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${BRAND_KEY}-report-${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { /* silently fail */ } finally { setExporting(false); }
  };

  if (loading || (rolesLoading && roles.length === 0)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <MafuzMonogram className="h-8 w-8 animate-pulse" strokeWidth={2.4} />
      </div>
    );
  }
  if (!user) return null;

  const isStaff = isSuperAdmin || isAgency || isBroker;
  if (!isStaff) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className="mx-auto flex min-h-[80vh] max-w-xl flex-col justify-center px-6 pt-24">
          <p className="font-display text-[11px] uppercase tracking-[0.3em] text-muted-foreground">Área da equipe</p>
          <h1 className="mt-4 font-display text-4xl font-extralight uppercase tracking-[0.04em]">Acesso restrito.</h1>
          <p className="mt-4 text-muted-foreground">
            O painel é exclusivo para administradores e corretores da Mafuz. Se você faz parte da equipe, peça ao
            administrador para liberar o seu acesso ou envie sua solicitação de corretor.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button onClick={() => navigate("/acesso-corretor")} className="h-12 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.24em] text-background">
              Solicitar acesso de corretor
            </button>
            <button onClick={async () => { await signOut(); navigate("/"); }} className="h-12 border border-border px-6 font-display text-[11px] uppercase tracking-[0.24em]">
              Sair
            </button>
          </div>
        </main>
      </div>
    );
  }

  const activeRoleLabel = activeRole === "buyer_private" ? "Cliente" : activeRole === "seller_private" ? "Proprietário" : activeRole === "broker" ? "Corretor" : activeRole === "agency" ? "Administrador" : activeRole === "super_admin" ? "Super Admin" : "Dashboard";
  const roleLabel = activeRoleLabel;

  const handleSignOut = async () => { await signOut(); navigate("/"); };
  const handleTabChange = (key: TabKey) => { setActiveTab(key); if (isMobile) setSidebarOpen(false); };

  // Menu agrupado
  const groups: { label: string; items: typeof tabs }[] = [];
  tabs.forEach(tab => {
    const g = tab.group || "Configurações";
    const existing = groups.find(x => x.label === g);
    if (existing) existing.items.push(tab);
    else groups.push({ label: g, items: [tab] });
  });

  const primeiroNome = profile?.full_name?.split(" ")[0] || user.email?.split("@")[0] || "";
  const iniciais = (profile?.full_name || user.email || "M")
    .trim().split(/\s+/).slice(0, 2).map(p => p[0]).join("").toUpperCase();
  const hojeExtenso = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const grupoAtivo = tabs.find(t => t.key === activeTab)?.group || "";
  const irPara = (aba: string) => {
    // Aprovações agora é sub-aba de Novos imóveis.
    if (aba === "pending_listings") { setSubNovos("aprovacoes"); handleTabChange("new_listings"); return; }
    if (ALL_TAB_KEYS.has(aba)) { setSubNovos("publicados"); handleTabChange(aba as TabKey); }
  };

  /* Trilho do painel: tinta nos dois temas, para o painel nunca ser confundido
     com o site (nem com outro sistema). Cantos vivos, fios no lugar de cartões. */
  const trilho = (
    <div className="painel-trilho flex h-full flex-col border-r border-white/10 bg-[hsl(var(--ink))] text-[hsl(var(--paper))]">
      <div className="flex items-center gap-3 px-6 pb-6 pt-7">
        <MafuzMonogram className="h-7 w-7" strokeWidth={2.6} />
        <div className="leading-none">
          <MafuzWordmark className="h-[11px] w-auto" />
          <p className="mt-1.5 font-display text-[9px] uppercase tracking-[0.34em] text-white/45">Painel</p>
        </div>
        {isMobile && (
          <button onClick={() => setSidebarOpen(false)} aria-label="Fechar menu" className="ml-auto p-2 text-white/60 hover:text-white">
            <IconeFechar size={18} />
          </button>
        )}
      </div>

      {roleOptions.length > 1 && (
        <div className="mx-6 mb-5 flex border border-white/15" role="radiogroup" aria-label="Perfil ativo">
          {roleOptions.map(r => (
            <button
              key={r.key}
              role="radio"
              aria-checked={activeRole === r.key}
              onClick={() => setActiveRole(r.key)}
              className={`flex-1 px-2 py-2 font-display text-[9px] uppercase tracking-[0.2em] transition-colors ${activeRole === r.key ? "bg-white text-[hsl(var(--ink))]" : "text-white/55 hover:text-white"}`}
            >
              {r.key === "super_admin" ? "Admin" : r.label}
            </button>
          ))}
        </div>
      )}

      <nav className="dashboard-nav-scroll flex-1 overflow-y-auto px-3 pb-6" aria-label="Seções do painel">
        {groups.map(group => (
          <div key={group.label} className="mb-4">
            <p className="px-3 pb-2 font-display text-[9px] uppercase tracking-[0.34em] text-white/35">{group.label}</p>
            <ul>
              {group.items.map(tab => {
                const Icon = tab.icon;
                const ativo = activeTab === tab.key;
                return (
                  <li key={tab.key}>
                    <button
                      onClick={() => handleTabChange(tab.key)}
                      data-tour={tab.key}
                      aria-current={ativo ? "page" : undefined}
                      className={`group relative flex w-full items-center gap-3 px-3 py-2 text-left text-[13px] transition-colors ${ativo ? "text-white" : "text-white/55 hover:text-white"}`}
                    >
                      <span className={`absolute left-0 top-1/2 h-4 w-px -translate-y-1/2 bg-white transition-opacity ${ativo ? "opacity-100" : "opacity-0"}`} />
                      <Icon size={17} traco={1.1} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                      {tab.hint && <span className="shrink-0 font-display text-[8px] uppercase tracking-[0.18em] text-white/35">{tab.hint}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 px-6 py-5">
        <div className="flex items-center gap-3">
          {(profile as { avatar_url?: string } | null)?.avatar_url ? (
            <img src={(profile as { avatar_url?: string }).avatar_url} alt="" className="h-9 w-9 object-cover" />
          ) : (
            <span className="flex h-9 w-9 items-center justify-center border border-white/25 font-display text-[11px] tracking-[0.1em]">{iniciais}</span>
          )}
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[13px]">{profile?.full_name || primeiroNome}</p>
            <p className="font-display text-[9px] uppercase tracking-[0.24em] text-white/45">{roleLabel}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-1">
          <button onClick={() => navigate("/")} className="flex flex-1 items-center gap-2 py-1.5 text-[11px] text-white/55 hover:text-white">
            <IconeSite size={15} /> Ver o site
          </button>
          <FocusModeToggle iconOnly className="h-8 w-8 text-white/55 hover:text-white" />
          <button onClick={handleSignOut} aria-label="Sair" className="p-1.5 text-white/55 hover:text-white">
            <IconeSair size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="painel-mafuz min-h-screen bg-background text-foreground">
      {/* Trilho fixo no computador */}
      {!isMobile && (
        <aside className="fixed inset-y-0 left-0 z-40 w-[248px]">
          {trilho}
        </aside>
      )}

      {/* Trilho em gaveta no celular */}
      <AnimatePresence>
        {isMobile && sidebarOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/50" onClick={() => setSidebarOpen(false)} />
            <motion.aside initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "tween", duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-y-0 left-0 z-50 w-[82vw] max-w-[300px]">
              {trilho}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className={isMobile ? "" : "pl-[248px]"}>
        {/* Cabeçalho do painel */}
        <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-4 md:h-20 md:px-10">
            {isMobile && (
              <button onClick={() => setSidebarOpen(true)} aria-label="Abrir menu" className="-ml-1 p-2">
                <IconeMenu size={20} />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-[9px] uppercase tracking-[0.32em] text-muted-foreground">
                {activeRoleTitle}{grupoAtivo ? ` · ${grupoAtivo}` : ""}
              </p>
              <h1 className="mt-1 truncate font-display text-xl font-extralight uppercase tracking-[0.1em] md:text-[26px]">
                {activeTabLabel}
              </h1>
            </div>
            <p className="hidden font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground first-letter:uppercase xl:block">{hojeExtenso}</p>
            {activeRoleIsAgency && (
              <button onClick={handleExport} disabled={exporting} className="hidden h-10 items-center border border-border px-4 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground sm:flex">
                {exporting ? "Exportando" : "Exportar"}
              </button>
            )}
            <div className="relative" ref={notifRef}>
              <button onClick={() => setShowNotifications(!showNotifications)} aria-label="Notificações" className="relative flex h-10 w-10 items-center justify-center border border-border hover:border-foreground">
                <IconeSino size={17} />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center bg-foreground px-1 text-[9px] text-background">{unreadNotifications}</span>
                )}
              </button>
              <AnimatePresence>
                {showNotifications && (
                  <DashboardNotifications
                    onClose={() => setShowNotifications(false)}
                    onAbrir={(aba) => { if (ALL_TAB_KEYS.has(aba)) handleTabChange(aba as TabKey); }}
                  />
                )}
              </AnimatePresence>
            </div>
            <button onClick={() => handleTabChange("settings")} aria-label="Minha conta" className="flex h-10 w-10 items-center justify-center bg-foreground font-display text-[11px] tracking-[0.08em] text-background">
              {iniciais}
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-6 md:px-10 md:py-10">
          {!(!roles.length && agencyRequest) && (
            <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
              {activeTab === "controle" && <PainelVisaoGeral irPara={irPara} />}
              {activeTab === "overview" && <BuyerDashboard />}
              {activeTab === "favorites" && <BuyerDashboard />}
              {activeTab === "analytics" && (
                <div className="space-y-10">
                  <AgencyAnalytics />
                  <div className="border-t border-border pt-8"><PredictiveCRM /></div>
                </div>
              )}
              {activeTab === "access_audit" && <AccessAuditPanel />}
              {activeTab === "brokers" && <GestaoPessoas />}
              {activeTab === "funil" && !activeRoleIsBroker && <FunilGestao />}
              {activeTab === "conversas" && <ConversasWhatsApp />}
              {activeTab === "leads" && (activeRoleIsBroker ? <BrokerPipeline /> : <AgencyLeadsKanban />)}
              {activeTab === "lead_registry" && <AgencyLeadRegistry />}
              {activeTab === "search_queue" && <PropertySearchQueue />}
              {activeTab === "new_listings" && <NewListingsManager abaInicial={subNovos} />}
              {activeTab === "studio" && <StudioPainel />}
              {activeTab === "earth" && <EarthEntrada />}
              {activeTab === "captacao" && <CaptacoesGabi irPara={irPara} />}
              {activeTab === "pending_brokers" && <GestaoPessoas />}
              {activeTab === "broker_overview" && <BrokerDashboardView />}
              {activeTab === "broker_matches" && <BrokerPropertyMatches />}
              {activeTab === "properties" && <DashboardMyProperties />}
              {activeTab === "calendar" && (
                activeRoleIsBroker ? (
                  <DashboardCalendar scope="broker" />
                ) : contaPessoalAtiva ? (
                  <DashboardCalendar scope={buyerCalendarScope(owned.hasAny)} />
                ) : (
                  <DashboardCalendar scope="linked" />
                )
              )}
              {activeTab === "documents" && <DashboardDocuments />}
              {activeTab === "integrations" && <ImoviewConnector />}
              {activeTab === "imoview" && <ImoviewPanel />}
              {activeTab === "internal_ai" && <SegundoCerebro />}
              {activeTab === "settings" && <DashboardSettings />}
            </motion.div>
          )}

          {!roles.length && agencyRequest?.approval_status === "pending" && (
            <div className="mx-auto max-w-md py-16 text-center">
              <h3 className="font-display text-lg uppercase tracking-[0.1em]">Cadastro em análise</h3>
              <p className="mt-2 text-muted-foreground">
                Sua solicitação foi enviada e aguarda aprovação da {BRAND_NAME}.
              </p>
            </div>
          )}

          {!roles.length && agencyRequest?.approval_status === "rejected" && (
            <div className="mx-auto max-w-md py-16 text-center">
              <h3 className="font-display text-lg uppercase tracking-[0.1em]">Solicitação não aprovada</h3>
              {agencyRequest.rejection_reason && <p className="mt-2 text-sm text-muted-foreground">Motivo: {agencyRequest.rejection_reason}</p>}
            </div>
          )}

          {!roles.length && !agencyRequest && (
            <div className="py-16 text-center">
              <p className="mb-4 text-muted-foreground">Complete seu cadastro para acessar o painel.</p>
              <Button onClick={() => navigate("/acesso-corretor")}>Completar cadastro</Button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default DashboardPage;
