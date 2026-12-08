import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useActiveRole } from "@/contexts/ActiveRoleContext";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Home, Eye, Share2, MapPin, Bed, Car, Maximize, ChevronLeft, ChevronRight, Bath, DollarSign, ExternalLink, CheckCircle2, Pause, Clock, Key, Filter, X as XIcon, Loader2, SlidersHorizontal, Search, ShieldCheck, XCircle, Sparkles, ArrowLeft, Box } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import PropertyEditModal from "./PropertyEditModal";
import { fetchCoverImagesByPropertyIds } from "@/lib/dbProperty";
import PropertyDetailPanel from "./PropertyDetailPanel";
import BrokerPropertyMatches from "./BrokerPropertyMatches";
import RelatorioProprietario from "./RelatorioProprietario";
import { filtroBuscaImoveis } from "@/lib/buscaCodigo";

interface Property {
  id: string;
  title: string;
  neighborhood: string;
  city: string;
  state?: string | null;
  price: number;
  bedrooms: number;
  suites: number;
  bathrooms: number;
  parking_spots: number;
  area_total: number;
  area_built: number;
  status: string;
  views_count: number;
  shares_count: number;
  property_type: string;
  listing_type: string;
  created_at: string;
  description: string;
  amenities: string[];
  condominium_fee: number;
  iptu: number;
  address: string;
  cep?: string | null;
  condo_name?: string | null;
  user_id?: string;
  listing_broker_id?: string | null;
  published_at?: string | null;
}

const listingTypeMap: Record<string, { label: string; className: string }> = {
  sale: { label: "Venda", className: "bg-atencao/10 text-atencao border-atencao/20" },
  rent: { label: "Aluguel", className: "bg-sky-500/10 text-sky-700 border-sky-500/20" },
  season: { label: "Temporada", className: "bg-violet-500/10 text-violet-700 border-violet-500/20" },
  launch: { label: "Lançamento", className: "bg-ok/10 text-ok border-ok/20" },
};

const statusMap: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive"; icon: React.ElementType }> = {
  draft: { label: "Rascunho", variant: "secondary", icon: Clock },
  pending_approval: { label: "Em aprovação", variant: "outline", icon: ShieldCheck },
  published: { label: "Ativo", variant: "default", icon: CheckCircle2 },
  rejected: { label: "Rejeitado", variant: "destructive", icon: XCircle },
  reserved: { label: "Reservado", variant: "outline", icon: Key },
  sold: { label: "Vendido", variant: "outline", icon: DollarSign },
  rented: { label: "Alugado", variant: "outline", icon: Home },
  paused: { label: "Pausado", variant: "destructive", icon: Pause },
};

const propertyTypeMap: Record<string, string> = {
  house: "Casa",
  penthouse: "Cobertura",
  apartment: "Apartamento",
  land: "Terreno",
  commercial: "Comercial",
  rural: "Rural",
};

const PAGE_SIZE = 24;

/**
 * As três frentes do corretor sobre imóveis, na mesma tela.
 *
 * Antes eram três lugares: "Novo Imóvel" aqui, "Match de Imóveis" numa aba
 * própria do menu e captação em lugar nenhum. Reunir tudo em Imóveis é o que
 * evita a plataforma virar um menu de páginas de item único — cadastrar, captar
 * e disputar vaga são o mesmo trabalho visto de três ângulos.
 */
type PropertyView = "list" | "match";

const DashboardMyProperties = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  /* Item 85: era `roles.includes("broker")` — o CONJUNTO de papéis da conta, não
     o perfil em uso. Quem é corretor e também anuncia imóvel próprio (o caso
     comum) via o "Match de Imóveis" dentro do painel de Proprietário, onde ele
     não significa nada: o match é sobre COMPRAR vaga na vitrine de imóvel de
     terceiro com crédito de corretor. Pior, a tela por trás depende de um
     `broker_profiles` aprovado — o proprietário clicava e caía num "complete seu
     perfil de corretor" que não tem a ver com o que ele estava fazendo.

     `useActiveRole` é a mesma correção do item 69: a interface responde ao
     chapéu que a pessoa está usando, não a tudo que ela pode ser. */
  /* Segunda parte do item 85: o Match é de corretor E de imobiliária. A
     imobiliária usa para pôr corretores DA EQUIPE na vitrine dos imóveis da
     carteira, com os créditos que recebe pelo plano. Proprietário e comprador
     continuam fora — não ocupam vitrine. */
  const { isBroker, isAgency } = useActiveRole();
  const temMatch = false; // vitrine paga e créditos não existem na MAFUZ
  const [view, setView] = useState<PropertyView>("list");
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const [properties, setProperties] = useState<Property[]>([]);
  // Capa por id do imóvel: a lista era texto puro e dois anúncios do mesmo
  // condomínio têm títulos quase idênticos — a foto é o que distingue.
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [totalCount, setTotalCount] = useState(0);
  const [totalUnfiltered, setTotalUnfiltered] = useState(0);
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [propertyTypes, setPropertyTypes] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);

  // ----- Filtros -----
  const [filterSearch, setFilterSearch] = useState<string>("");
  const [filterNeighborhood, setFilterNeighborhood] = useState<string>("all");
  const [filterCity, setFilterCity] = useState<string>("all");
  const [filterPropertyType, setFilterPropertyType] = useState<string>("all");
  const [filterListingType, setFilterListingType] = useState<string>("all");
  const [filterMinPrice, setFilterMinPrice] = useState<string>("");
  const [filterMaxPrice, setFilterMaxPrice] = useState<string>("");
  const [filterMinCondo, setFilterMinCondo] = useState<string>("");
  const [filterMaxCondo, setFilterMaxCondo] = useState<string>("");
  const [filterBedrooms, setFilterBedrooms] = useState<string>("any");
  const [filterSuites, setFilterSuites] = useState<string>("any");
  const [filterBathrooms, setFilterBathrooms] = useState<string>("any");
  const [filterParking, setFilterParking] = useState<string>("any");
  const [filterMinArea, setFilterMinArea] = useState<string>("");
  const [filterMaxArea, setFilterMaxArea] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [showFilters, setShowFilters] = useState(false);

  // Meta: lista de bairros/cidades/tipos + total geral (uma vez por user)
  useEffect(() => {
    if (!user) return;
    const fetchMeta = async () => {
      const { data, count } = await supabase
        .from("properties")
        .select("neighborhood, city, property_type", { count: "exact" })
        .eq("user_id", user.id)
        .range(0, 9999);
      const nSet = new Set<string>();
      const cSet = new Set<string>();
      const tSet = new Set<string>();
      (data || []).forEach((r: { neighborhood: string | null; city: string | null; property_type: string | null }) => {
        if (r.neighborhood) nSet.add(r.neighborhood);
        if (r.city) cSet.add(r.city);
        if (r.property_type) tSet.add(r.property_type);
      });
      setNeighborhoods(Array.from(nSet).sort());
      setCities(Array.from(cSet).sort());
      setPropertyTypes(Array.from(tSet).sort());
      setTotalUnfiltered(count ?? 0);
    };
    fetchMeta();
  }, [user]);

  // Reset para página 0 quando qualquer filtro muda
  useEffect(() => {
    setCurrentPage(0);
  }, [
    filterSearch,
    filterNeighborhood, filterCity, filterPropertyType, filterListingType, filterStatus,
    filterMinPrice, filterMaxPrice, filterMinCondo, filterMaxCondo,
    filterBedrooms, filterSuites, filterBathrooms, filterParking,
    filterMinArea, filterMaxArea,
  ]);

  // Fetch paginado + filtrado (debounced 400ms para inputs numéricos)
  useEffect(() => {
    if (!user) return;
    const timeout = setTimeout(async () => {
      setFetching(true);
      let query = supabase
        .from("properties")
        .select("*", { count: "exact" })
        .eq("user_id", user.id);

      const filtroBusca = filtroBuscaImoveis(filterSearch, ["title", "neighborhood", "city", "address"]);
      if (filtroBusca) query = query.or(filtroBusca);
      if (filterNeighborhood !== "all") query = query.eq("neighborhood", filterNeighborhood);
      if (filterCity !== "all") query = query.eq("city", filterCity);
      if (filterPropertyType !== "all") query = query.eq("property_type", filterPropertyType);
      if (filterListingType !== "all") query = query.eq("listing_type", filterListingType);
      if (filterStatus !== "all") query = query.eq("status", filterStatus);
      const minP = parseFloat(filterMinPrice);
      const maxP = parseFloat(filterMaxPrice);
      if (!isNaN(minP)) query = query.gte("price", minP);
      if (!isNaN(maxP)) query = query.lte("price", maxP);
      const minC = parseFloat(filterMinCondo);
      const maxC = parseFloat(filterMaxCondo);
      if (!isNaN(minC)) query = query.gte("condominium_fee", minC);
      if (!isNaN(maxC)) query = query.lte("condominium_fee", maxC);
      if (filterBedrooms !== "any") query = query.gte("bedrooms", parseInt(filterBedrooms));
      if (filterSuites !== "any") query = query.gte("suites", parseInt(filterSuites));
      if (filterBathrooms !== "any") query = query.gte("bathrooms", parseInt(filterBathrooms));
      if (filterParking !== "any") query = query.gte("parking_spots", parseInt(filterParking));
      const minA = parseFloat(filterMinArea);
      const maxA = parseFloat(filterMaxArea);
      // Área construída (a do card); sem ela, a total.
      if (!isNaN(minA) || !isNaN(maxA)) {
        const faixa = (c: string) => [!isNaN(minA) ? `${c}.gte.${minA}` : null, !isNaN(maxA) ? `${c}.lte.${maxA}` : null].filter(Boolean).join(",");
        query = query.or(`and(${faixa("area_built")}),and(area_built.is.null,${faixa("area_total")})`);
      }

      const from = currentPage * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      const rows = (data as Property[]) || [];
      setProperties(rows);
      setTotalCount(count ?? 0);
      setLoading(false);

      // Capas da página atual. Best-effort: falhando, o card cai no
      // placeholder e continua clicável — melhor que segurar a lista.
      if (rows.length) {
        fetchCoverImagesByPropertyIds(rows.map(r => r.id))
          .then(setCovers)
          .catch(() => setCovers({}));
      } else {
        setCovers({});
      }
      setFetching(false);
    }, 400);
    return () => clearTimeout(timeout);
  }, [
    user, currentPage,
    filterSearch,
    filterNeighborhood, filterCity, filterPropertyType, filterListingType, filterStatus,
    filterMinPrice, filterMaxPrice, filterMinCondo, filterMaxCondo,
    filterBedrooms, filterSuites, filterBathrooms, filterParking,
    filterMinArea, filterMaxArea,
  ]);

  const handleStatusChange = async (propertyId: string, newStatus: string) => {
    /* Publicar não é status que o dono escolhe: quem publica é a curadoria (a
       análise do MFI ou o aprovador via approve_pending_listing). O que o dono
       faz é RE-publicar o que já esteve no ar — daí a régua ser published_at.
       O banco recusa do mesmo jeito; esta guarda evita o round-trip e explica o
       motivo em vez de devolver um erro cru. */
    const alvo = properties.find(p => p.id === propertyId);
    if (newStatus === "published" && alvo && !alvo.published_at) {
      toast.error("Este imóvel ainda está na curadoria", {
        description: "A publicação acontece quando a análise for aprovada.",
      });
      return;
    }

    const { error } = await supabase
      .from("properties")
      .update({ status: newStatus })
      .eq("id", propertyId);

    if (error) {
      toast.error("Erro ao alterar status");
      return;
    }

    setProperties(prev => prev.map(p => p.id === propertyId ? { ...p, status: newStatus } : p));
    setSelectedProperty(prev => prev && prev.id === propertyId ? { ...prev, status: newStatus } : prev);
    toast.success(`Status alterado para ${statusMap[newStatus]?.label || newStatus}`);
  };

  const handlePropertySaved = (updated: Property) => {
    setProperties(prev => prev.map(p => p.id === updated.id ? updated : p));
    setSelectedProperty(prev => prev && prev.id === updated.id ? updated : prev);
  };

  const formatPrice = (v: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v);

  const clearFilters = () => {
    setFilterSearch("");
    setFilterNeighborhood("all"); setFilterCity("all");
    setFilterPropertyType("all"); setFilterListingType("all"); setFilterStatus("all");
    setFilterMinPrice(""); setFilterMaxPrice("");
    setFilterMinCondo(""); setFilterMaxCondo("");
    setFilterBedrooms("any"); setFilterSuites("any"); setFilterBathrooms("any"); setFilterParking("any");
    setFilterMinArea(""); setFilterMaxArea("");
  };

  const activeFiltersCount = [
    filterSearch.trim() !== "",
    filterNeighborhood !== "all", filterCity !== "all",
    filterPropertyType !== "all", filterListingType !== "all", filterStatus !== "all",
    filterMinPrice !== "", filterMaxPrice !== "",
    filterMinCondo !== "", filterMaxCondo !== "",
    filterBedrooms !== "any", filterSuites !== "any", filterBathrooms !== "any", filterParking !== "any",
    filterMinArea !== "", filterMaxArea !== "",
  ].filter(Boolean).length;

  // Cadastrar sai da tela (vai para /anunciar); o match abre no próprio painel.
  const actions = [
    { key: "new" as const, icon: Plus, title: "Adicionar imóvel", desc: "Anuncie e publique no site na hora. Conta como sua captação.", badge: null as number | null },
    {
      key: "match" as const, icon: Sparkles, title: "Match de Imóveis",
      desc: isAgency
        ? "Coloque corretores da sua equipe na vitrine dos imóveis da carteira."
        : "Vagas na vitrine que a IA recomenda para você.",
      badge: null,
    },
  ];

  const actionCards = temMatch ? (
    <div className="grid gap-3 sm:grid-cols-2">
      {actions.map(a => {
        const active = a.key !== "new" && view === a.key;
        return (
          <button
            key={a.key}
            type="button"
            aria-pressed={a.key === "new" ? undefined : active}
            onClick={() => a.key === "new" ? navigate("/venda-seu-imovel?origem=painel") : setView(active ? "list" : a.key)}
            className={`text-left p-5 rounded-2xl border transition-all ${
              active ? "border-primary bg-primary/[0.06]" : "border-border/50 bg-card hover:border-primary/30"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <a.icon className={`w-5 h-5 ${active ? "text-primary" : "text-muted-foreground"}`} />
              {a.badge != null && a.badge > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{a.badge}</Badge>
              )}
            </div>
            <h3 className="font-display text-base font-semibold text-foreground">{a.title}</h3>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{a.desc}</p>
          </button>
        );
      })}
    </div>
  ) : null;

  /* `&& isBroker` não é redundância: `view` é estado, e trocar de perfil sem sair
     da aba deixaria a tela de match montada para um proprietário — sem nem o card
     para voltar, porque `actionCards` já teria virado null. */
  if (view !== "list" && temMatch) {
    return (
      <div className="space-y-6">
        {actionCards}
        <Button variant="ghost" size="sm" onClick={() => setView("list")} className="rounded-xl gap-2 -ml-2 text-muted-foreground">
          <ArrowLeft className="w-4 h-4" /> Voltar aos meus imóveis
        </Button>
        <BrokerPropertyMatches perfil={isAgency ? "agency" : "broker"} />
      </div>
    );
  }

  if (loading) return <div className="py-12 text-center text-muted-foreground">Carregando...</div>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const goToPage = (page: number) => {
    setCurrentPage(Math.max(0, Math.min(totalPages - 1, page)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-6">
      {relatorioAberto && <RelatorioProprietario onFechar={() => setRelatorioAberto(false)} />}
      {actionCards}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground">Meus Imóveis</h2>
          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
            {activeFiltersCount === 0
              ? `${totalUnfiltered} imóvel(is) cadastrado(s)`
              : `${totalCount} de ${totalUnfiltered} imóveis (filtros ativos)`}
            {fetching && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground/60" />}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setShowFilters(s => !s)}
            className="rounded-xl gap-2"
          >
            <Filter className="w-4 h-4" />
            Filtros
            {activeFiltersCount > 0 && (
              <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-[10px]">{activeFiltersCount}</Badge>
            )}
          </Button>
          {isAgency && (
            <Button variant="outline" onClick={() => setRelatorioAberto(true)} className="h-10 gap-2 rounded-none px-4 font-display text-[10px] uppercase tracking-[0.22em]">
              Relatório do proprietário
            </Button>
          )}
          {/* Adicionar: fluxo de anúncio; para a equipe publica direto no site e conta como captação. */}
          <Button onClick={() => navigate("/venda-seu-imovel?origem=painel")} className="h-10 gap-2 rounded-none bg-foreground px-5 font-display text-[10px] uppercase tracking-[0.22em] text-background hover:bg-foreground/90">
            <Plus className="w-4 h-4" /> Adicionar imóvel
          </Button>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/70 pointer-events-none" />
        <Input
          type="search"
          value={filterSearch}
          onChange={e => setFilterSearch(e.target.value)}
          placeholder="Buscar por código, título, bairro, cidade ou endereço..."
          className="pl-10 pr-10 h-11 rounded-xl bg-card border-border/60 focus-visible:ring-1 focus-visible:ring-[#a8a49c]/40"
        />
        {filterSearch && (
          <button
            type="button"
            onClick={() => setFilterSearch("")}
            aria-label="Limpar busca"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/70 hover:text-foreground transition-colors"
          >
            <XIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Painel de Filtros — estilo Imoview, organizado em seções */}
      <AnimatePresence>
        {showFilters && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-2xl border border-border/60 bg-card overflow-hidden">
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-3 border-b border-border/50 bg-muted/30">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <SlidersHorizontal className="w-4 h-4 text-[#a8a49c]" />
                  Filtros
                </div>
                <span className="text-xs text-muted-foreground">
                  {activeFiltersCount > 0 ? `${activeFiltersCount} filtro(s) ativo(s)` : "Refine seus imóveis"}
                </span>
              </div>

              {/* Seção 1 — Identificação & Tipo */}
              <div className="px-5 py-4 border-b border-border/40">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Finalidade</label>
                    <Select value={filterListingType} onValueChange={setFilterListingType}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas finalidades</SelectItem>
                        {Object.entries(listingTypeMap).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Status</label>
                    <Select value={filterStatus} onValueChange={setFilterStatus}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos</SelectItem>
                        {Object.entries(statusMap).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Tipo de imóvel</label>
                    <Select value={filterPropertyType} onValueChange={setFilterPropertyType}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos tipos</SelectItem>
                        {propertyTypes.map(t => (
                          <SelectItem key={t} value={t}>{propertyTypeMap[t] ?? t}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Seção 2 — Localização */}
              <div className="px-5 py-4 border-b border-border/40">
                <h5 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Localização</h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Cidade</label>
                    <Select value={filterCity} onValueChange={setFilterCity}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas cidades</SelectItem>
                        {cities.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Bairro</label>
                    <Select value={filterNeighborhood} onValueChange={setFilterNeighborhood}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos bairros</SelectItem>
                        {neighborhoods.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Seção 3 — Características */}
              <div className="px-5 py-4">
                <h5 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Características</h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Valor imóvel (R$)</label>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground">De</span>
                      <Input type="number" inputMode="numeric" placeholder="0" value={filterMinPrice}
                        onChange={e => setFilterMinPrice(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
                      <span className="text-[11px] text-muted-foreground">até</span>
                      <Input type="number" inputMode="numeric" placeholder="∞" value={filterMaxPrice}
                        onChange={e => setFilterMaxPrice(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Valor condomínio (R$)</label>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground">De</span>
                      <Input type="number" inputMode="numeric" placeholder="0" value={filterMinCondo}
                        onChange={e => setFilterMinCondo(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
                      <span className="text-[11px] text-muted-foreground">até</span>
                      <Input type="number" inputMode="numeric" placeholder="∞" value={filterMaxCondo}
                        onChange={e => setFilterMaxCondo(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Área (m²)</label>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground">De</span>
                      <Input type="number" inputMode="numeric" placeholder="0" value={filterMinArea}
                        onChange={e => setFilterMinArea(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
                      <span className="text-[11px] text-muted-foreground">até</span>
                      <Input type="number" inputMode="numeric" placeholder="∞" value={filterMaxArea}
                        onChange={e => setFilterMaxArea(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Quartos (mín)</label>
                    <Select value={filterBedrooms} onValueChange={setFilterBedrooms}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Qualquer</SelectItem>
                        {[1, 2, 3, 4, 5].map(n => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Suítes (mín)</label>
                    <Select value={filterSuites} onValueChange={setFilterSuites}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Qualquer</SelectItem>
                        {[1, 2, 3, 4, 5].map(n => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Banheiros (mín)</label>
                    <Select value={filterBathrooms} onValueChange={setFilterBathrooms}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Qualquer</SelectItem>
                        {[1, 2, 3, 4, 5].map(n => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">Vagas (mín)</label>
                    <Select value={filterParking} onValueChange={setFilterParking}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Qualquer</SelectItem>
                        {[1, 2, 3, 4, 5].map(n => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Footer ações */}
              <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border/40 bg-muted/20">
                <Button variant="ghost" size="sm" onClick={clearFilters} disabled={activeFiltersCount === 0} className="gap-2 text-muted-foreground">
                  <XIcon className="w-3.5 h-3.5" /> Limpar
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {totalUnfiltered === 0 ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-20 border border-dashed border-border rounded-2xl">
          <Home className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
          <h3 className="font-display text-lg font-semibold text-foreground mb-2">Nenhum imóvel cadastrado</h3>
          <p className="text-sm text-muted-foreground mb-6">Cadastre seu primeiro imóvel para começar a receber visitas e propostas.</p>
          <Button onClick={() => navigate("/venda-seu-imovel?origem=painel")} className="btn-premium rounded-xl gap-2">
            <Plus className="w-4 h-4" /> Adicionar imóvel
          </Button>
        </motion.div>
      ) : totalCount === 0 ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-20 border border-dashed border-border rounded-2xl">
          <Filter className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
          <h3 className="font-display text-lg font-semibold text-foreground mb-2">Nenhum imóvel corresponde aos filtros</h3>
          <p className="text-sm text-muted-foreground mb-6">Ajuste os filtros para ver mais resultados.</p>
          <Button variant="outline" onClick={clearFilters} className="rounded-xl gap-2">
            <XIcon className="w-4 h-4" /> Limpar filtros
          </Button>
        </motion.div>
      ) : (
        <div className="space-y-4">
          {properties.map((p, i) => {
            const StatusIcon = statusMap[p.status]?.icon || Clock;
            return (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="rounded-2xl border border-border/50 bg-card hover:border-primary/20 transition-all overflow-hidden"
              >
                <button onClick={() => setSelectedProperty(p)} className="w-full p-6 text-left">
                  <div className="flex items-start justify-between gap-4">
                    {/* Miniatura: a lista era texto puro, e dois anúncios do
                        mesmo condomínio geram títulos quase idênticos ("CASA EM
                        CONDOMÍNIO À VENDA, 4 QUARTOS, 3 SUÍTES...") — sem a foto
                        o dono não distingue qual é qual. */}
                    <div className="w-24 h-20 sm:w-28 sm:h-24 rounded-xl overflow-hidden bg-secondary/40 shrink-0 flex items-center justify-center">
                      {covers[p.id] ? (
                        <img
                          src={covers[p.id]}
                          alt={p.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Home className="w-6 h-6 text-muted-foreground/40" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-2 flex-wrap">
                        <h3 className="font-display text-lg font-semibold text-foreground truncate">{p.title}</h3>
                        <Badge variant={statusMap[p.status]?.variant || "secondary"} className="gap-1">
                          <StatusIcon className="w-3 h-3" />
                          {statusMap[p.status]?.label || p.status}
                        </Badge>
                        {p.listing_type && (
                          <Badge variant="outline" className={listingTypeMap[p.listing_type]?.className}>
                            {listingTypeMap[p.listing_type]?.label || p.listing_type}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{p.neighborhood}, {p.city}</span>
                      </div>
                      <div className="flex items-center gap-5 text-sm text-muted-foreground">
                        {p.bedrooms > 0 && <span className="flex items-center gap-1.5"><Bed className="w-3.5 h-3.5" />{p.bedrooms} quartos</span>}
                        {p.bathrooms > 0 && <span className="flex items-center gap-1.5"><Bath className="w-3.5 h-3.5" />{p.bathrooms} banheiros</span>}
                        {p.parking_spots > 0 && <span className="flex items-center gap-1.5"><Car className="w-3.5 h-3.5" />{p.parking_spots} vagas</span>}
                        {p.area_total > 0 && <span className="flex items-center gap-1.5"><Maximize className="w-3.5 h-3.5" />{p.area_total}m²</span>}
                      </div>
                    </div>
                    <div className="text-right shrink-0 flex flex-col items-end gap-2">
                      <p className="font-display text-xl font-semibold text-foreground">{formatPrice(p.price)}</p>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><Eye className="w-3 h-3" />{p.views_count}</span>
                        <span className="flex items-center gap-1"><Share2 className="w-3 h-3" />{p.shares_count}</span>
                      </div>
                    </div>
                  </div>
                </button>
                {/* O corpo do card abre o painel de detalhes; a página pública do
                    anúncio é outro destino e precisa de alvo próprio — o ícone que
                    ficava aqui era só decorativo e não levava a lugar nenhum.
                    Fora do <button> do card porque botão dentro de botão é HTML
                    inválido. Imóvel não publicado abre mesmo assim: a página deixa
                    o dono ver a prévia, e só imóvel dele aparece nesta lista. */}
                <div className="flex items-center justify-end gap-1 border-t border-border/40 px-4 py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate(`/imovel/${p.id}`)}
                    className="rounded-xl gap-1.5 text-xs text-muted-foreground hover:text-primary"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {p.status === "published" ? "Ver anúncio" : "Ver prévia do anúncio"}
                  </Button>
                </div>
              </motion.div>
            );
          })}

          {/* Paginação */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4 border-t border-border/40">
              <Button
                variant="outline"
                size="sm"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 0 || fetching}
                className="rounded-xl gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" /> Anterior
              </Button>
              <span className="text-sm text-muted-foreground px-3">
                Página <strong className="text-foreground">{currentPage + 1}</strong> de <strong className="text-foreground">{totalPages}</strong>
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage >= totalPages - 1 || fetching}
                className="rounded-xl gap-1.5"
              >
                Próxima <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Edit Modal */}
      {editingProperty && (
        <PropertyEditModal
          property={editingProperty}
          isOpen={!!editingProperty}
          onClose={() => setEditingProperty(null)}
          onSaved={handlePropertySaved}
        />
      )}


      {/* Property Detail Side-Panel */}
      <AnimatePresence>
        {selectedProperty && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40"
              onClick={() => setSelectedProperty(null)}
            />
            <PropertyDetailPanel
              property={selectedProperty}
              onClose={() => setSelectedProperty(null)}
              onStatusChange={handleStatusChange}
              onEdit={(p) => { setEditingProperty(p as Property); setSelectedProperty(null); }}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DashboardMyProperties;
