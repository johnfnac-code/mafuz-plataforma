import { useEffect, useState, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Phone, Mail, Search, X, Download, User as UserIcon, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { PROPERTY_TYPE_OPTIONS, REGION_OPTIONS, BUDGET_OPTIONS } from "@/data/leadOptions";
import { getLeadScore, getSLAStatus, LEAD_SCORES, SLA_TONE_CLASS } from "@/lib/leadHelpers";
import { FAIXA_INFO, prontidaoDe, useProntidaoGabi } from "@/lib/prontidao";
import LeadDetailPanel from "./LeadDetailPanel";
import GraficosLeads from "./GraficosLeads";
import { usePipelineStages } from "@/hooks/usePipelineStages";
import { stageColor, stageLabelMap } from "@/lib/pipelineStages";
import { origemDoLead, ORIGEM_INFO, canalDetalhado, aplicarFiltroOrigem, dataHora, type OrigemLead } from "@/lib/origemLead";
import { limparBusca } from "@/lib/buscaCodigo";

interface Lead {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  source: string;
  property_interest: string | null;
  budget_range: string | null;
  stage: string;
  priority: string;
  notes: string | null;
  assigned_broker_id: string | null;
  assignment_origin?: string | null;
  external_broker_name?: string | null;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  lost_reason: string | null;
  created_at: string;
  updated_at: string;
}

/** Como o lead chegou ao corretor (coluna assignment_origin, migração 2.11). */
const ORIGEM_ATRIBUICAO: Record<string, string> = {
  imoview: "pelo Imoview",
  rodizio: "pelo rodízio",
  gabi: "pela Gabi",
  manual: "atribuído no painel",
};

interface Broker {
  id: string;
  broker_name: string;
}

type KpiLead = Pick<Lead, "id" | "stage" | "created_at" | "source" | "assigned_broker_id">;

const PERIODOS: [number, string][] = [[7, "7 dias"], [30, "30 dias"], [90, "90 dias"], [365, "12 meses"], [0, "Tudo"]];

const PAGE_SIZE = 25;

const AgencyLeadRegistry = () => {
  const gabiAoVivo = useProntidaoGabi();
  const { user, roles } = useAuth();
  const { agencyId } = useAgencyId();
  const { toast } = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [kpiLeads, setKpiLeads] = useState<KpiLead[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [brokerFilter, setBrokerFilter] = useState<string>("all");
  const [origemFilter, setOrigemFilter] = useState<OrigemLead | "all">("all");
  const [periodo, setPeriodo] = useState<number>(30);
  const desde = useMemo(() => (periodo ? new Date(Date.now() - periodo * 86400000).toISOString() : null), [periodo]);
  const [agenciaPrincipal, setAgenciaPrincipal] = useState<string | null>(null);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [form, setForm] = useState({
    name: "", phone: "", email: "",
    property_type: "", region: "", property_interest: "",
    budget_range: "", priority: "medium", notes: "", source: "manual",
  });

  // Scope: um usuário pode alcançar um lead por três caminhos INDEPENDENTES —
  // ser o dono da agência, ter o lead atribuído a um dos seus registros de
  // agency_brokers, ou ter sido o corretor escolhido na vitrine do imóvel.
  // Eles se somam (OR), não se excluem: o usuário híbrido (agência + corretor)
  // antes caía só no ramo da agência e perdia de vista os próprios leads de
  // vitrine, cujo agency_user_id é o da imobiliária-mãe, não o dele.
  const isAgencyOwner = roles.includes("agency" as any) || roles.includes("super_admin" as any);
  const isBroker = roles.includes("broker" as any);
  // Só para o formulário "Novo Lead": quem também é dono de agência cria o lead
  // como agência (comportamento original), não como corretor.
  const isBrokerOnly = !isAgencyOwner && isBroker;

  // Resolve os agency_brokers do usuário (para quem tiver vínculo) antes de
  // consultar os leads. Lista vazia após resolver = sem vínculo com agência —
  // o que não zera mais o escopo, porque a vitrine é um caminho próprio.
  const [brokerScope, setBrokerScope] = useState<{
    resolved: boolean;
    brokerIds: string[];
    primaryBrokerId: string | null;
    primaryAgencyId: string | null;
  }>({ resolved: false, brokerIds: [], primaryBrokerId: null, primaryAgencyId: null });

  useEffect(() => {
    if (!user) {
      setBrokerScope({ resolved: false, brokerIds: [], primaryBrokerId: null, primaryAgencyId: null });
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("agency_brokers")
        .select("id, agency_user_id")
        .eq("broker_user_id", user.id)
        .eq("status", "active");
      if (cancelled) return;
      const recs = data || [];
      setBrokerScope({
        resolved: true,
        brokerIds: recs.map(r => r.id),
        primaryBrokerId: recs[0]?.id ?? null,
        primaryAgencyId: recs[0]?.agency_user_id ?? null,
      });
    })();
    return () => { cancelled = true; };
  }, [user]);

  // Apply the scope filter to any agency_leads query.
  // Returns null when the user has no scope at all (nenhum caminho aplicável).
  // A RLS continua sendo a fronteira real — isto só evita puxar linha demais.
  const applyScope = useCallback(
    (q: any): any | null => {
      if (!user) return null;
      const clauses: string[] = [];
      if (isAgencyOwner && agencyId) clauses.push(`agency_user_id.eq.${agencyId}`);
      if (brokerScope.brokerIds.length > 0) clauses.push(`assigned_broker_id.in.(${brokerScope.brokerIds.join(",")})`);
      if (isBroker) clauses.push(`vitrine_broker_user_id.eq.${user.id}`);
      if (clauses.length === 0) return null;
      return q.or(clauses.join(","));
    },
    [isAgencyOwner, isBroker, agencyId, brokerScope.brokerIds, user]
  );

  // Aplica o filtro por corretor (separado do escopo RLS).
  const applyBrokerFilter = useCallback((q: any) => {
    if (brokerFilter === "all") return q;
    if (brokerFilter === "unassigned") return q.is("assigned_broker_id", null);
    return q.eq("assigned_broker_id", brokerFilter);
  }, [brokerFilter]);

  // Agência cuja configuração de etapas / lista de corretores usamos.
  const scopeAgencyId = isAgencyOwner ? agencyId : brokerScope.primaryAgencyId;
  const { stages } = usePipelineStages(scopeAgencyId);
  const stageLabels = stageLabelMap(stages);
  const stageByKey = Object.fromEntries(stages.map(s => [s.key, s] as const));
  const brokerById = Object.fromEntries(brokers.map(b => [b.id, b] as const));

  // Lista de corretores da agência para a coluna "Corretor" e o filtro.
  useEffect(() => {
    if (!scopeAgencyId) { setBrokers([]); return; }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("agency_brokers")
        .select("id, broker_name")
        .eq("agency_user_id", scopeAgencyId)
        .eq("status", "active")
        .order("broker_name", { ascending: true });
      if (!cancelled) setBrokers((data as Broker[]) || []);
    })();
    return () => { cancelled = true; };
  }, [scopeAgencyId]);

  // Lightweight fetch for KPIs — pulls only the columns needed for scoring.
  // Keeps the dashboard counters accurate across all leads in scope, not just the current page.
  const fetchKpiLeads = useCallback(async () => {
    if (!user) return;
    if (!brokerScope.resolved) return;
    // Em blocos de 1.000 (limite por consulta do banco), para os gráficos e números
    // contarem TODOS os leads, e não só os primeiros mil.
    const todos: KpiLead[] = [];
    for (let de = 0; de < 30000; de += 1000) {
      const base = supabase.from("agency_leads").select("id, stage, created_at, source, assigned_broker_id");
      const scoped = applyScope(base);
      if (!scoped) { setKpiLeads([]); return; }
      const { data } = await applyBrokerFilter(scoped).order("created_at", { ascending: false }).range(de, de + 999);
      const lote = (data as KpiLead[]) || [];
      todos.push(...lote);
      if (lote.length < 1000) break;
    }
    setKpiLeads(todos);
  }, [user, brokerScope.resolved, applyScope, applyBrokerFilter]);

  // Conferência: os leads do Imoview ficam na imobiliária principal da MAFUZ.
  useEffect(() => {
    if (!isAgencyOwner) return;
    supabase.rpc("mafuz_main_agency_id").then(({ data }) => setAgenciaPrincipal((data as string | null) ?? null));
  }, [isAgencyOwner]);

  // Paginated + filtered fetch (server-side). Debounced for search input.
  useEffect(() => {
    if (!user) return;
    if (!brokerScope.resolved) return;
    const timeout = setTimeout(async () => {
      setFetching(true);
      const base = supabase
        .from("agency_leads")
        .select("*", { count: "exact" });
      const scoped = applyScope(base);
      if (!scoped) {
        setLeads([]);
        setTotalCount(0);
        setLoading(false);
        setFetching(false);
        return;
      }
      let query = applyBrokerFilter(scoped);

      if (stageFilter !== "all") query = query.eq("stage", stageFilter);
      if (desde) query = query.gte("created_at", desde);
      query = aplicarFiltroOrigem(query, origemFilter);
      const s = limparBusca(search);
      if (s) {
        const q = `%${s}%`;
        query = query.or(`name.ilike.${q},email.ilike.${q},phone.ilike.${q},property_interest.ilike.${q}`);
      }

      const from = currentPage * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      setLeads((data as Lead[]) || []);
      setTotalCount(count ?? 0);
      setLoading(false);
      setFetching(false);
    }, 300);
    return () => clearTimeout(timeout);
  }, [user, currentPage, stageFilter, origemFilter, search, desde, refreshTick, brokerScope.resolved, applyScope, applyBrokerFilter]);

  useEffect(() => { fetchKpiLeads(); }, [fetchKpiLeads]);

  // Reset to page 0 whenever filters/search change.
  useEffect(() => { setCurrentPage(0); }, [stageFilter, origemFilter, search, brokerFilter, periodo]);

  // Realtime: refresh both the page and the KPI snapshot.
  // For brokers we can't easily filter by assigned_broker_id at the channel level
  // (postgres_changes filters only support eq); we subscribe to all changes and
  // let the scoped fetch decide what's visible.
  useEffect(() => {
    if (!user) return;
    const channelFilter = isAgencyOwner && agencyId
      ? { event: "*" as const, schema: "public", table: "agency_leads", filter: `agency_user_id=eq.${agencyId}` }
      : { event: "*" as const, schema: "public", table: "agency_leads" };
    const ch = supabase
      .channel(`leads_registry_${user.id}`)
      .on("postgres_changes", channelFilter, () => {
        fetchKpiLeads();
        setRefreshTick(t => t + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, fetchKpiLeads, isAgencyOwner, agencyId]);

  const addLead = async () => {
    if (!user || !form.name || !form.phone) return;
    // Broker without an agency_brokers record can't post leads anywhere.
    if (isBrokerOnly && (!brokerScope.primaryAgencyId || !brokerScope.primaryBrokerId)) {
      toast({ title: "Sem vínculo de corretor", description: "Você ainda não está vinculado a uma agência.", variant: "destructive" });
      return;
    }
    const typeLabel = PROPERTY_TYPE_OPTIONS.find(t => t.value === form.property_type)?.label;
    const interestParts = [typeLabel, form.region, form.property_interest].filter(Boolean);
    const composedInterest = interestParts.join(" — ") || null;

    const { error } = await supabase.from("agency_leads").insert({
      agency_user_id: isBrokerOnly ? brokerScope.primaryAgencyId! : agencyId,
      assigned_broker_id: isBrokerOnly ? brokerScope.primaryBrokerId : null,
      name: form.name,
      phone: form.phone,
      email: form.email || null,
      property_interest: composedInterest,
      budget_range: form.budget_range || null,
      priority: form.priority,
      notes: form.notes || null,
      source: form.source,
    });
    if (error) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
      return;
    }
    setForm({ name: "", phone: "", email: "", property_type: "", region: "", property_interest: "", budget_range: "", priority: "medium", notes: "", source: "manual" });
    setShowAdd(false);
    toast({
      title: "Lead registrado",
      description: isBrokerOnly ? "Atribuído automaticamente a você." : "Salvo permanentemente no painel administrativo.",
    });
    // Realtime listener handles refresh; explicit nudge ensures UI updates even if realtime is delayed.
    fetchKpiLeads();
    setRefreshTick(t => t + 1);
  };

  // Leads do período (gráficos e números).
  const doPeriodo = useMemo(() => (desde ? kpiLeads.filter((l) => l.created_at >= desde) : kpiLeads), [kpiLeads, desde]);
  const hojeIso = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();

  // Server filters/search already applied; rows are the current page.
  const pageRows = leads;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const goToPage = (page: number) => {
    setCurrentPage(Math.max(0, Math.min(totalPages - 1, page)));
  };

  // CSV export pulls the full matching set on demand (not just the current page).
  const exportCsv = async () => {
    if (!user) return;
    const base = supabase.from("agency_leads").select("*");
    const scoped = applyScope(base);
    if (!scoped) return;
    let query = applyBrokerFilter(scoped);
    if (stageFilter !== "all") query = query.eq("stage", stageFilter);
    if (desde) query = query.gte("created_at", desde);
    query = aplicarFiltroOrigem(query, origemFilter);
    const s = search.trim();
    if (s) {
      const q = `%${s}%`;
      query = query.or(`name.ilike.${q},email.ilike.${q},phone.ilike.${q},property_interest.ilike.${q}`);
    }
    const { data } = await query.order("created_at", { ascending: false }).range(0, 9999);
    const allRows = (data as Lead[]) || [];

    const header = ["Nome", "Telefone", "E-mail", "Corretor", "Interesse", "Orçamento", "Origem", "Estágio", "Prioridade", "Temperatura", "SLA", "Criado em"];
    const rows = allRows.map(l => {
      const score = getLeadScore(l);
      const scoreLabel = LEAD_SCORES.find(s => s.key === score)?.label || score;
      const sla = getSLAStatus(l);
      return [
        l.name, l.phone, l.email || "", brokerById[l.assigned_broker_id || ""]?.broker_name || "Sem corretor",
        l.property_interest || "",
        l.budget_range || "", `${ORIGEM_INFO[origemDoLead(l.source)].label} · ${canalDetalhado(l.source)}`, stageLabels[l.stage] || l.stage,
        l.priority, scoreLabel, sla.label, new Date(l.created_at).toLocaleString("pt-BR"),
      ];
    });
    const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `leads-mafuz-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {isAgencyOwner && agenciaPrincipal && agencyId && agenciaPrincipal !== agencyId && (
        <p className="border border-atencao/40 bg-amber-500/[0.06] px-4 py-3 text-sm" role="status">
          Esta conta não está na administração principal da MAFUZ, onde entram os leads do Imoview, do site e da Gabi. Peça a um administrador para
          convidar o seu e-mail em Minha conta › Administradores e entre de novo.
        </p>
      )}

      {/* Filtros: uma linha, valem para os gráficos e para a tabela */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex border border-border" role="radiogroup" aria-label="Período">
          {PERIODOS.map(([d, r]) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={periodo === d}
              onClick={() => setPeriodo(d)}
              className={`h-9 px-3 text-xs transition-colors ${periodo === d ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
            >
              {r}
            </button>
          ))}
        </div>
        <select value={origemFilter} onChange={e => setOrigemFilter(e.target.value as OrigemLead | "all")} className="h-9 rounded-none border border-input bg-background px-2 text-xs" aria-label="Origem">
          <option value="all">Todas as origens</option>
          <option value="imoview">Imoview</option>
          <option value="site">Site</option>
          <option value="whatsapp">WhatsApp · Gabi</option>
          <option value="meta">Meta Ads</option>
          <option value="manual">Manual</option>
        </select>
        <select value={stageFilter} onChange={e => setStageFilter(e.target.value)} className="h-9 rounded-none border border-input bg-background px-2 text-xs" aria-label="Etapa">
          <option value="all">Todas as etapas</option>
          {stages.map(s => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </select>
        {isAgencyOwner && (
          <select value={brokerFilter} onChange={e => setBrokerFilter(e.target.value)} className="h-9 rounded-none border border-input bg-background px-2 text-xs" aria-label="Corretor">
            <option value="all">Todos os corretores</option>
            <option value="unassigned">Sem corretor</option>
            {brokers.map(b => (
              <option key={b.id} value={b.id}>{b.broker_name}</option>
            ))}
          </select>
        )}
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/60" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar nome, telefone, e-mail, interesse ou código" className="h-9 rounded-none pl-8 text-xs" />
        </div>
        <Button variant="ghost" size="sm" onClick={exportCsv} disabled={totalCount === 0} className="h-9 gap-1.5 rounded-none text-xs">
          <Download className="w-3.5 h-3.5" /> CSV
        </Button>
        <Button onClick={() => setShowAdd(!showAdd)} className="h-9 gap-2 rounded-none bg-foreground px-4 text-xs text-background hover:bg-foreground/90">
          <Plus className="w-3.5 h-3.5" /> Novo lead
        </Button>
      </div>

      {/* Números do período */}
      <div className="grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-5">
        {[
          { label: periodo ? `Leads em ${PERIODOS.find(([d]) => d === periodo)?.[1]}` : "Leads no total", value: doPeriodo.length },
          { label: "Hoje", value: kpiLeads.filter(l => l.created_at >= hojeIso).length },
          { label: "Sem corretor", value: doPeriodo.filter(l => !l.assigned_broker_id && !["won", "lost"].includes(l.stage)).length },
          { label: "Em negociação", value: doPeriodo.filter(l => ["negotiation", "visit_done", "documentation"].includes(l.stage)).length },
          { label: "Fechados", value: doPeriodo.filter(l => l.stage === "won").length },
        ].map(k => (
          <div key={k.label} className="bg-background px-4 py-3">
            <p className="font-display text-2xl font-extralight leading-none tabular-nums">{k.value.toLocaleString("pt-BR")}</p>
            <p className="mt-1.5 text-[11px] text-muted-foreground">{k.label}</p>
          </div>
        ))}
      </div>

      <GraficosLeads
        leads={stageFilter === "all" ? doPeriodo : doPeriodo.filter(l => l.stage === stageFilter)}
        dias={periodo || Math.max(30, Math.ceil((Date.now() - Date.parse(kpiLeads[kpiLeads.length - 1]?.created_at || new Date().toISOString())) / 86400000))}
        etapas={stages.map(s => ({ key: s.key, label: s.label }))}
        origem={origemFilter}
        onOrigem={setOrigemFilter}
      />

      {/* Form */}
      {showAdd && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
          className="p-5 rounded-none border border-border/40 bg-card overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-medium text-foreground">Cadastrar novo lead</h3>
            <button onClick={() => setShowAdd(false)}><X className="w-4 h-4 text-muted-foreground" /></button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Nome *</Label>
              <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="mt-1 h-10 rounded-none" />
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Telefone *</Label>
              <Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className="mt-1 h-10 rounded-none" />
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">E-mail</Label>
              <Input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="mt-1 h-10 rounded-none" />
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Tipo de Imóvel</Label>
              <select value={form.property_type} onChange={e => setForm({ ...form, property_type: e.target.value })} className="mt-1 w-full h-10 rounded-none border border-input bg-background px-3 text-sm">
                <option value="">Selecione…</option>
                {PROPERTY_TYPE_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Região / Bairro</Label>
              <select value={form.region} onChange={e => setForm({ ...form, region: e.target.value })} className="mt-1 w-full h-10 rounded-none border border-input bg-background px-3 text-sm">
                <option value="">Selecione…</option>
                {REGION_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Faixa de Orçamento</Label>
              <select value={form.budget_range} onChange={e => setForm({ ...form, budget_range: e.target.value })} className="mt-1 w-full h-10 rounded-none border border-input bg-background px-3 text-sm">
                <option value="">Selecione…</option>
                {BUDGET_OPTIONS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
              </select>
            </div>
            <div className="md:col-span-2">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Detalhes do interesse</Label>
              <Input value={form.property_interest} onChange={e => setForm({ ...form, property_interest: e.target.value })} className="mt-1 h-10 rounded-none" placeholder="Ex.: 4 quartos, suíte master, vista para serra" />
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Origem</Label>
              <select value={form.source} onChange={e => setForm({ ...form, source: e.target.value })} className="mt-1 w-full h-10 rounded-none border border-input bg-background px-3 text-sm">
                <option value="manual">Manual</option>
                <option value="instagram">Instagram</option>
                <option value="google">Google</option>
                <option value="indicacao">Indicação</option>
                <option value="portal">Portal</option>
                <option value="site">Site</option>
                <option value="whatsapp">WhatsApp</option>
              </select>
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Prioridade</Label>
              <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} className="mt-1 w-full h-10 rounded-none border border-input bg-background px-3 text-sm">
                <option value="high">Alta</option>
                <option value="medium">Média</option>
                <option value="low">Baixa</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Observações</Label>
              <Input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className="mt-1 h-10 rounded-none" />
            </div>
          </div>
          <Button onClick={addLead} disabled={!form.name || !form.phone} className="mt-4 btn-premium rounded-none">
            Salvar lead
          </Button>
        </motion.div>
      )}

      {/* Lista persistente de leads */}
      <div className="rounded-none border border-border/40 bg-card/60 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-muted-foreground">Carregando leads...</div>
        ) : pageRows.length === 0 ? (
          <div className="p-12 text-center">
            <UserIcon className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">
              {kpiLeads.length === 0 ? "Nenhum lead cadastrado ainda. Comece registrando o primeiro." : "Nenhum lead corresponde aos filtros."}
            </p>
          </div>
        ) : (
          <>
          {/* Versão mobile — um card por lead, mesma ação de clique da linha da tabela */}
          <div className="md:hidden divide-y divide-border/30">
            {pageRows.map(l => {
              const score = getLeadScore(l);
              const scoreInfo = LEAD_SCORES.find(s => s.key === score)!;
              const ScoreIcon = scoreInfo.icon;
              const sla = getSLAStatus(l);
              const slaClass = SLA_TONE_CLASS[sla.tone];
              const broker = brokerById[l.assigned_broker_id || ""];
              return (
                <button key={l.id} type="button" onClick={() => setSelectedLead(l)}
                  className="w-full text-left p-4 hover:bg-secondary/20 active:bg-secondary/30 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-foreground truncate">{l.name}</p>
                      {l.property_interest && (
                        <p className="text-[11px] text-muted-foreground line-clamp-1">{l.property_interest}</p>
                      )}
                    </div>
                    <Badge variant="outline" className={`text-[10px] whitespace-nowrap shrink-0 ${stageColor(stageByKey[l.stage]?.color).badge}`}>
                      {stageLabels[l.stage] || l.stage}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-none text-[10px] font-medium whitespace-nowrap ${scoreInfo.bg} ${scoreInfo.color}`}>
                      <ScoreIcon className="w-3 h-3" /> {scoreInfo.label}
                    </span>
                    <Badge variant="outline" className={`text-[10px] whitespace-nowrap ${slaClass}`}>
                      {sla.label}
                    </Badge>
                    <span className="inline-flex items-center gap-1.5 text-[11px]"><span className={`h-2 w-2 ${ORIGEM_INFO[origemDoLead(l.source)].dot}`} />{ORIGEM_INFO[origemDoLead(l.source)].label}</span>
                  </div>
                  <div className="mt-2 space-y-0.5">
                    <div className="flex items-center gap-1 text-xs text-muted-foreground min-w-0">
                      <Phone className="w-3 h-3 shrink-0" />
                      <span className="truncate">{l.phone}</span>
                    </div>
                    {l.email && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground min-w-0">
                        <Mail className="w-3 h-3 shrink-0" />
                        <span className="truncate">{l.email}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1.5">
                    {broker ? broker.broker_name : <span className="italic text-muted-foreground/60">Sem corretor</span>}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Versão desktop: tabela compacta, cabe inteira na largura (sem rolagem lateral) */}
          <div className="hidden md:block">
            <table className="w-full table-fixed text-[13px]">
              <colgroup>
                <col className="w-[24%]" />
                <col className="w-[12%]" />
                <col className="w-[22%]" />
                <col className="w-[13%]" />
                <col className="w-[11%]" />
                <col className="w-[8%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead className="border-b border-border text-left text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Lead</th>
                  <th className="px-3 py-2.5 font-medium">Origem</th>
                  <th className="px-3 py-2.5 font-medium">Interesse</th>
                  <th className="px-3 py-2.5 font-medium">Corretor</th>
                  <th className="px-3 py-2.5 font-medium">Etapa</th>
                  <th className="px-3 py-2.5 font-medium">Prontidão</th>
                  <th className="px-3 py-2.5 font-medium">Entrou em</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map(l => {
                  const broker = brokerById[l.assigned_broker_id || ""];
                  const origem = ORIGEM_INFO[origemDoLead(l.source)];
                  const nt = prontidaoDe(l, gabiAoVivo.data);
                  return (
                    <tr key={l.id} onClick={() => setSelectedLead(l)} className="cursor-pointer border-t border-border/60 transition-colors hover:bg-muted/40">
                      <td className="px-3 py-2 align-middle">
                        <div className="truncate font-medium" title={l.name}>{l.name}</div>
                        <div className="truncate text-[11px] text-muted-foreground" title={l.email || l.phone}>{l.phone}{l.email ? ` · ${l.email}` : ""}</div>
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <span className="flex items-center gap-1.5 truncate text-xs" title={canalDetalhado(l.source)}>
                          <span className={`h-2 w-2 shrink-0 ${origem.dot}`} />{origem.label}
                        </span>
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <div className="truncate text-xs" title={l.property_interest || ""}>{l.property_interest || "—"}</div>
                        {l.budget_range && <div className="truncate text-[11px] text-muted-foreground" title={l.budget_range}>{l.budget_range}</div>}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        {broker ? <span className="block truncate text-xs" title={broker.broker_name}>{broker.broker_name}</span> : <span className="text-[11px] italic text-muted-foreground">Sem corretor</span>}
                        {broker && ORIGEM_ATRIBUICAO[l.assignment_origin || ""] && (
                          <span className="block text-[10px] text-muted-foreground" title={l.external_broker_name ? `No Imoview: ${l.external_broker_name}` : undefined}>{ORIGEM_ATRIBUICAO[l.assignment_origin || ""]}</span>
                        )}
                        {!broker && l.external_broker_name && (
                          <span className="block truncate text-[10px] text-atencao" title="Ligue esse nome a um corretor em Integrações › Corretores do Imoview">Imoview: {l.external_broker_name}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <Badge variant="outline" className={`max-w-full truncate text-[10px] ${stageColor(stageByKey[l.stage]?.color).badge}`}>{stageLabels[l.stage] || l.stage}</Badge>
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <span className="flex items-center gap-1.5" title={nt.motivos.join(", ")}>
                          <span className="h-1 w-8 bg-muted"><span className={`block h-full ${FAIXA_INFO[nt.faixa].barra}`} style={{ width: `${nt.pontos}%` }} /></span>
                          <span className={`text-[11px] tabular-nums ${FAIXA_INFO[nt.faixa].texto}`}>{nt.pontos}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2 align-middle text-[11px] tabular-nums text-muted-foreground">{dataHora(l.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}

        {/* Paginação + contador */}
        {totalCount > 0 && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-border/30 flex-wrap">
            <p className="text-xs text-muted-foreground flex items-center gap-2">
              Mostrando <strong className="text-foreground">{currentPage * PAGE_SIZE + 1}</strong>–
              <strong className="text-foreground">{Math.min((currentPage + 1) * PAGE_SIZE, totalCount)}</strong> de{" "}
              <strong className="text-foreground">{totalCount}</strong>
              {fetching && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground/60" />}
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage === 0 || fetching}
                  className="rounded-none gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" /> Anterior
                </Button>
                <span className="text-sm text-muted-foreground px-2">
                  Página <strong className="text-foreground">{currentPage + 1}</strong> de{" "}
                  <strong className="text-foreground">{totalPages}</strong>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage >= totalPages - 1 || fetching}
                  className="rounded-none gap-1.5"
                >
                  Próxima <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="text-[11px] text-muted-foreground text-center">
        Todos os leads ficam salvos permanentemente no painel administrativo (tabela <code>agency_leads</code>) com auditoria completa.
      </p>

      {/* Painel 360° do lead — abre ao clicar numa linha (adicionar notas, etc.) */}
      <AnimatePresence>
        {selectedLead && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40"
              onClick={() => setSelectedLead(null)} />
            <LeadDetailPanel
              lead={selectedLead}
              brokers={brokers}
              stages={stages}
              onClose={() => setSelectedLead(null)}
              onUpdate={() => { fetchKpiLeads(); setRefreshTick(t => t + 1); setSelectedLead(null); }}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AgencyLeadRegistry;
