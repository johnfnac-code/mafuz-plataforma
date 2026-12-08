import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Phone, Mail, User, Clock, X, GripVertical, Instagram, Globe, UserCheck, ExternalLink, Sparkles, ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { getLeadScore, getSLAStatus, LEAD_SCORES } from "@/lib/leadHelpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { useIsMobile } from "@/hooks/use-mobile";
import LeadDetailPanel from "./LeadDetailPanel";
import PipelineStagesManager from "./PipelineStagesManager";
import { PROPERTY_TYPE_OPTIONS, REGION_OPTIONS, BUDGET_OPTIONS } from "@/data/leadOptions";
import { usePipelineStages } from "@/hooks/usePipelineStages";
import { stageColor } from "@/lib/pipelineStages";
import { ORIGEM_INFO, origemDoLead, type OrigemLead } from "@/lib/origemLead";
import { FAIXA_INFO, prontidaoDe, useProntidaoGabi, type Prontidao } from "@/lib/prontidao";
import { outrasOrigens } from "@/lib/clienteUnico";
import { brlCurto, chanceDaEtapa, lerComissao, salvarComissao, somarEtapa } from "@/lib/funilValores";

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
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  lost_reason: string | null;
  created_at: string;
  updated_at: string;
  interest?: string | null;
  agency_user_id?: string;
}

interface Broker {
  id: string;
  broker_name: string;
}

const SOURCE_ICONS: Record<string, any> = {
  instagram: Instagram, google: Globe, indicacao: UserCheck, manual: User,
};

const SLA_HOURS: Record<string, number> = { new: 2, contacted: 24, visit_scheduled: 12, documentation: 48 };

const isSLABreached = (lead: Lead) => {
  const ref = lead.last_contact_at || lead.created_at;
  const hours = (Date.now() - new Date(ref).getTime()) / (1000 * 60 * 60);
  return hours > (SLA_HOURS[lead.stage] || Infinity);
};

// Lote por coluna: a coluna rola por dentro (altura da tela), sem a página crescer sem fim.
const COLUMN_PAGE_SIZE = 20;

const AgencyLeadsKanban = () => {
  const { user } = useAuth();
  const { agencyId } = useAgencyId();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [mobileStageIdx, setMobileStageIdx] = useState(0);
  const [qualifying, setQualifying] = useState<string | null>(null);
  const [brokerFilter, setBrokerFilter] = useState<string>("all");
  const [ordem, setOrdem] = useState<"prontidao" | "recentes">("prontidao");
  const [origemFiltro, setOrigemFiltro] = useState<OrigemLead | "all">("all");
  const gabiAoVivo = useProntidaoGabi();
  const [showStageManager, setShowStageManager] = useState(false);
  // Etapas configuráveis por agência (cai no padrão quando não customizadas).
  const { stages, refetch: refetchStages } = usePipelineStages(agencyId ?? undefined);
  // Render N cards per column initially; "Carregar mais" raises the cap.
  // Columns with hundreds of cards would otherwise freeze the page on render.
  const [columnLimit, setColumnLimit] = useState<Record<string, number>>({});
  const [form, setForm] = useState({ name: "", phone: "", email: "", property_type: "", region: "", property_interest: "", budget_range: "", priority: "medium", notes: "", source: "manual" });

  const fetchData = useCallback(async () => {
    if (!agencyId) return;
    // Em blocos de 1.000 (limite por consulta do banco): o Pipeline mostra todos os leads, não só os mil mais novos.
    const buscarTodos = async () => {
      const todos: Lead[] = [];
      for (let de = 0; de < 30000; de += 1000) {
        const { data } = await supabase.from("agency_leads").select("*").eq("agency_user_id", agencyId).order("created_at", { ascending: false }).range(de, de + 999);
        const lote = (data as Lead[]) || [];
        todos.push(...lote);
        if (lote.length < 1000) break;
      }
      return todos;
    };
    const [todosLeads, brokersRes] = await Promise.all([
      buscarTodos(),
      supabase.from("agency_brokers").select("id, broker_name").eq("agency_user_id", agencyId).eq("status", "active"),
    ]);
    setLeads(todosLeads);
    setBrokers((brokersRes.data as Broker[]) || []);
    setLoading(false);
  }, [agencyId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Realtime subscription — atualiza kanban automaticamente quando leads mudam
  useEffect(() => {
    if (!agencyId) return;
    const channel = supabase
      .channel(`agency_leads_${agencyId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "agency_leads", filter: `agency_user_id=eq.${agencyId}` },
        () => fetchData()
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [agencyId, fetchData]);

  const logAudit = async (leadId: string, action: string, oldValue?: string, newValue?: string) => {
    if (!user || !agencyId) return;
    await supabase.from("lead_audit_trail").insert({
      agency_user_id: agencyId,
      lead_id: leadId,
      action,
      old_value: oldValue || null,
      new_value: newValue || null,
      performed_by: user.id,
    });
  };

  const qualifyLead = async (lead: Lead) => {
    setQualifying(lead.id);
    try {
      const { data, error } = await supabase.functions.invoke("qualify-lead", {
        body: { lead },
      });
      if (error) throw error;
      if (data?.priority) {
        await supabase.from("agency_leads").update({
          priority: data.priority,
          notes: `${lead.notes || ""}\n\n🤖 IA: ${data.qualification_notes}`.trim(),
        }).eq("id", lead.id);
        await logAudit(lead.id, "ai_qualification", lead.priority, data.priority);
        toast({ title: "Lead qualificado pela IA", description: `Score: ${data.score} | Ação: ${data.next_action}` });
        fetchData();
      }
    } catch (err: any) {
      toast({ title: "Erro na qualificação", description: err.message || "Tente novamente", variant: "destructive" });
    } finally {
      setQualifying(null);
    }
  };

  const addLead = async () => {
    if (!user || !agencyId || !form.name || !form.phone) return;
    // Compõe um property_interest rico contendo tipo + região + texto livre
    const typeLabel = PROPERTY_TYPE_OPTIONS.find(t => t.value === form.property_type)?.label;
    const interestParts = [
      typeLabel,
      form.region,
      form.property_interest,
    ].filter(Boolean);
    const composedInterest = interestParts.join(" — ") || null;

    const { data } = await supabase.from("agency_leads").insert({
      agency_user_id: agencyId, name: form.name, phone: form.phone,
      email: form.email || null, property_interest: composedInterest,
      budget_range: form.budget_range || null, priority: form.priority,
      notes: form.notes || null, source: form.source,
    }).select("id").single();
    if (data) await logAudit(data.id, "lead_created", undefined, form.name);
    setForm({ name: "", phone: "", email: "", property_type: "", region: "", property_interest: "", budget_range: "", priority: "medium", notes: "", source: "manual" });
    setShowAdd(false);
    fetchData();
    toast({ title: "Lead adicionado", description: "Distribuição automática iniciada conforme tipo e região." });
  };

  const onDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    const leadId = result.draggableId;
    const newStage = result.destination.droppableId;
    const lead = leads.find(l => l.id === leadId);
    const oldStage = lead?.stage;
    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, stage: newStage } : l));
    await supabase.from("agency_leads").update({ stage: newStage, last_contact_at: new Date().toISOString() }).eq("id", leadId);
    await logAudit(leadId, "stage_changed", oldStage, newStage);
    fetchData();
  };

  const porCorretor = brokerFilter === "all"
    ? leads
    : brokerFilter === "unassigned"
      ? leads.filter(l => !l.assigned_broker_id)
      : leads.filter(l => l.assigned_broker_id === brokerFilter);
  const filteredLeads = origemFiltro === "all" ? porCorretor : porCorretor.filter(l => origemDoLead(l.source) === origemFiltro);
  // Prontidão calculada uma vez por render; o Pipeline ordena cada coluna por ela.
  const notas = new Map<string, Prontidao>(leads.map(l => [l.id, prontidaoDe(l, gabiAoVivo.data)]));
  const stageLeads = (stage: string) => {
    const lista = filteredLeads.filter(l => l.stage === stage);
    return ordem === "prontidao"
      ? lista.sort((a, b) => (notas.get(b.id)?.pontos ?? 0) - (notas.get(a.id)?.pontos ?? 0) || b.created_at.localeCompare(a.created_at))
      : lista;
  };

  // Funil com valores: VGV por etapa, comissão e previsão ponderada pela chance de cada etapa.
  const [comissao, setComissao] = useState<number>(() => lerComissao());
  const valores = useMemo(() => {
    const porEtapa: Record<string, ReturnType<typeof somarEtapa>> = {};
    for (const st of stages) porEtapa[st.key] = somarEtapa(filteredLeads.filter((l) => l.stage === st.key), chanceDaEtapa(st.key, !!st.is_lost, !!st.is_won), comissao / 100);
    const abertas = stages.filter((st) => !st.is_lost && !st.is_won);
    const soma = (f: (r: ReturnType<typeof somarEtapa>) => number, lista = abertas) => lista.reduce((a, st) => a + f(porEtapa[st.key]), 0);
    const ganhas = stages.filter((st) => st.is_won);
    return {
      porEtapa,
      vgvAberto: soma((r) => r.vgv),
      previsao: soma((r) => r.previsao),
      comissaoAberta: soma((r) => r.vgv) * (comissao / 100),
      vgvFechado: soma((r) => r.vgv, ganhas),
      semValor: soma((r) => r.semValor),
    };
  }, [filteredLeads, stages, comissao]);
  const tambemVeio = useMemo(() => outrasOrigens(leads), [leads]);

  // Reset per-column limits when the broker filter or stage set changes.
  useEffect(() => {
    setColumnLimit(Object.fromEntries(stages.map(s => [s.key, COLUMN_PAGE_SIZE])));
  }, [brokerFilter, stages]);

  const loadMore = (stage: string) => {
    setColumnLimit(prev => ({ ...prev, [stage]: (prev[stage] || COLUMN_PAGE_SIZE) + COLUMN_PAGE_SIZE }));
  };

  // KPIs
  const total = leads.length;
  const hotCount = leads.filter(l => getLeadScore(l) === "hot").length;
  const warmCount = leads.filter(l => getLeadScore(l) === "warm").length;
  const coldCount = leads.filter(l => getLeadScore(l) === "cold").length;
  const wonKey = stages.find(s => s.is_won)?.key ?? "won";
  const lostKey = stages.find(s => s.is_lost)?.key ?? "lost";
  const wonCount = leads.filter(l => l.stage === wonKey).length;
  const conversionRate = total > 0 ? Math.round((wonCount / total) * 100) : 0;
  const slaBreachedCount = leads.filter(l => ![wonKey, lostKey].includes(l.stage) && isSLABreached(l)).length;

  const originCounts: Record<string, number> = {};
  leads.forEach(l => { originCounts[l.source || "manual"] = (originCounts[l.source || "manual"] || 0) + 1; });
  const topOrigins = Object.entries(originCounts).sort((a, b) => b[1] - a[1]).slice(0, 4);

  // Mobile swipe stage navigation
  const mobilePrev = () => setMobileStageIdx(Math.max(0, mobileStageIdx - 1));
  const mobileNext = () => setMobileStageIdx(Math.min(stages.length - 1, mobileStageIdx + 1));
  // Mantém o índice mobile válido se a quantidade de etapas mudar.
  const safeMobileIdx = Math.min(mobileStageIdx, Math.max(0, stages.length - 1));
  const mobileStage = stages[safeMobileIdx];

  // Touch swipe for mobile
  const touchStartX = useRef(0);
  const handleTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const handleTouchEnd = (e: React.TouchEvent) => {
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 50) {
      if (diff > 0) mobileNext();
      else mobilePrev();
    }
  };

  return (
    <div className="space-y-6">
      {/* Números do pipeline */}
      <div className="grid grid-cols-2 gap-px border border-border bg-border md:grid-cols-6">
        {[
          { label: "Leads no pipeline", value: total },
          { label: "Prontos para fechar", value: leads.filter(l => (notas.get(l.id)?.faixa) === "alta").length },
          { label: "Aquecendo", value: leads.filter(l => (notas.get(l.id)?.faixa) === "media").length },
          { label: "Fechados", value: wonCount },
          { label: "Conversão", value: `${conversionRate}%` },
          { label: "Fora do prazo de resposta", value: slaBreachedCount },
        ].map(kpi => (
          <div key={kpi.label} className="bg-background px-4 py-4">
            <p className="font-display text-2xl font-extralight tabular-nums leading-none md:text-3xl">{kpi.value}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">{kpi.label}</p>
          </div>
        ))}
      </div>

      {/* Origem: Imoview, site e WhatsApp */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Origem</span>
        {(["all", "imoview", "site", "whatsapp", "meta", "manual"] as const).map(o => {
          const n = o === "all" ? porCorretor.length : porCorretor.filter(l => origemDoLead(l.source) === o).length;
          if (o !== "all" && !n) return null;
          const ativo = origemFiltro === o;
          return (
            <button key={o} onClick={() => setOrigemFiltro(o)}
              className={`flex items-center gap-2 border px-3 py-1.5 text-xs transition-colors ${ativo ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"}`}>
              {o !== "all" && <span className={`h-1.5 w-1.5 ${ORIGEM_INFO[o].dot}`} />}
              {o === "all" ? "Todas" : ORIGEM_INFO[o].label}
              <span className={`tabular-nums ${ativo ? "text-background/70" : "text-muted-foreground"}`}>{n}</span>
            </button>
          );
        })}
        <span className="ml-auto flex border border-border text-xs" role="radiogroup" aria-label="Ordem dos cartões">
          {([["prontidao", "Por prontidão"], ["recentes", "Mais recentes"]] as const).map(([k, r]) => (
            <button key={k} role="radio" aria-checked={ordem === k} onClick={() => setOrdem(k)}
              className={`px-3 py-1.5 ${ordem === k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>{r}</button>
          ))}
        </span>
      </div>

      {/* Funil com valores */}
      <div className="grid grid-cols-2 gap-px border border-border bg-border md:grid-cols-5" data-funil-valores>
        {[
          { label: "VGV em aberto", value: brlCurto(valores.vgvAberto), dica: "Soma do ponto médio da faixa de orçamento dos leads de venda em aberto" },
          { label: `Comissão potencial (${comissao}%)`, value: brlCurto(valores.comissaoAberta), dica: "VGV em aberto vezes a comissão" },
          { label: "Previsão ponderada", value: brlCurto(valores.previsao), dica: "Comissão de cada etapa vezes a chance de fechamento dela" },
          { label: "VGV fechado", value: brlCurto(valores.vgvFechado), dica: "Leads na etapa de fechamento" },
          { label: "Em aberto sem faixa de valor", value: valores.semValor.toLocaleString("pt-BR"), dica: "Leads sem faixa de orçamento não entram nas somas" },
        ].map((k) => (
          <div key={k.label} className="bg-background px-4 py-4" title={k.dica}>
            <p className="font-display text-xl font-extralight tabular-nums leading-none md:text-2xl">{k.value}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">{k.label}</p>
          </div>
        ))}
      </div>
      <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        Comissão usada na previsão
        <input
          id="kanban-comissao"
          type="number"
          min={1}
          max={20}
          step={0.5}
          value={comissao}
          onChange={(e) => {
            const v = Math.min(20, Math.max(1, Number(e.target.value) || 5));
            setComissao(v);
            salvarComissao(v);
          }}
          className="h-8 w-20 border border-border bg-background px-2 text-right tabular-nums text-foreground"
        />
        %
        <span className="basis-full text-[11px] sm:basis-auto">Chance por etapa: novo 5%, em contato 10%, visita agendada 20%, visita feita 35%, negociação 60%, documentação 85%.</span>
      </label>

      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-display text-[13px] uppercase tracking-[0.28em] text-foreground">Pipeline</h2>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
          <select
            value={brokerFilter}
            onChange={(e) => setBrokerFilter(e.target.value)}
            className="h-9 w-full sm:w-auto rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground"
          >
            <option value="all">Todos os corretores</option>
            <option value="unassigned">Sem corretor</option>
            {brokers.map(b => (
              <option key={b.id} value={b.id}>{b.broker_name}</option>
            ))}
          </select>
          <Button variant="outline" onClick={() => setShowStageManager(true)} className="rounded-xl gap-2" title="Personalizar colunas do funil">
            <SlidersHorizontal className="w-4 h-4" /> <span className="hidden sm:inline">Editar etapas</span>
          </Button>
          <Button onClick={() => setShowAdd(!showAdd)} className="btn-premium rounded-xl gap-2">
            <Plus className="w-4 h-4" /> Novo Lead
          </Button>
        </div>
      </div>

      {/* Add Form */}
      <AnimatePresence>
        {showAdd && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
            className="p-5 rounded-2xl border border-border/40 bg-card overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-medium text-foreground">Cadastrar lead</h3>
              <button onClick={() => setShowAdd(false)}><X className="w-4 h-4 text-muted-foreground" /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Nome *</Label>
                <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Telefone *</Label>
                <Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">E-mail</Label>
                <Input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Tipo de Imóvel</Label>
                <select value={form.property_type} onChange={e => setForm({ ...form, property_type: e.target.value })} className="mt-1 w-full h-10 rounded-xl border border-input bg-background px-3 text-sm">
                  <option value="">Selecione…</option>
                  {PROPERTY_TYPE_OPTIONS.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Região / Bairro</Label>
                <select value={form.region} onChange={e => setForm({ ...form, region: e.target.value })} className="mt-1 w-full h-10 rounded-xl border border-input bg-background px-3 text-sm">
                  <option value="">Selecione…</option>
                  {REGION_OPTIONS.map(r => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Detalhes do interesse</Label>
                <Input value={form.property_interest} onChange={e => setForm({ ...form, property_interest: e.target.value })} className="mt-1 h-10 rounded-xl" placeholder="Ex.: 4Q, suíte master, vista" />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Faixa de Orçamento</Label>
                <select value={form.budget_range} onChange={e => setForm({ ...form, budget_range: e.target.value })} className="mt-1 w-full h-10 rounded-xl border border-input bg-background px-3 text-sm">
                  <option value="">Selecione…</option>
                  {BUDGET_OPTIONS.map(b => (
                    <option key={b.value} value={b.value}>{b.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Origem</Label>
                <select value={form.source} onChange={e => setForm({ ...form, source: e.target.value })} className="mt-1 w-full h-10 rounded-xl border border-input bg-background px-3 text-sm">
                  <option value="manual">Manual</option>
                  <option value="instagram">Instagram</option>
                  <option value="google">Google</option>
                  <option value="indicacao">Indicação</option>
                  <option value="portal">Portal</option>
                  <option value="site">Site</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Prioridade</Label>
                <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} className="mt-1 w-full h-10 rounded-xl border border-input bg-background px-3 text-sm">
                  <option value="high">Alta</option>
                  <option value="medium">Média</option>
                  <option value="low">Baixa</option>
                </select>
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Observações</Label>
                <Input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
            </div>
            <Button onClick={addLead} disabled={!form.name || !form.phone} className="mt-4 btn-premium rounded-xl">Cadastrar</Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Kanban Board */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground text-sm">Carregando pipeline...</div>
      ) : isMobile ? (
        /* Mobile: swipe between stages */
        <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
          <div className="flex items-center justify-between mb-3">
            <button onClick={mobilePrev} disabled={safeMobileIdx === 0} className="p-2 rounded-xl hover:bg-secondary/50 disabled:opacity-30">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${stageColor(mobileStage?.color).dot}`} />
              <span className="text-sm font-semibold text-foreground">{mobileStage?.label}</span>
              <span className="text-xs text-muted-foreground">({mobileStage ? stageLeads(mobileStage.key).length : 0})</span>
            </div>
            <button onClick={mobileNext} disabled={safeMobileIdx === stages.length - 1} className="p-2 rounded-xl hover:bg-secondary/50 disabled:opacity-30">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {/* Stage dots */}
          <div className="flex gap-1 justify-center mb-4">
            {stages.map((_, i) => (
              <button key={i} onClick={() => setMobileStageIdx(i)}
                className={`w-2 h-2 rounded-full transition-colors ${i === safeMobileIdx ? "bg-primary" : "bg-muted"}`} />
            ))}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={safeMobileIdx} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}
              className="space-y-2 min-h-[200px]">
              {(() => {
                const stageKey = mobileStage?.key;
                const allRows = stageKey ? stageLeads(stageKey) : [];
                const limit = columnLimit[stageKey] ?? COLUMN_PAGE_SIZE;
                const visible = allRows.slice(0, limit);
                const remaining = allRows.length - visible.length;
                return (
                  <>
                    {visible.map(lead => (
                      <LeadCard key={lead.id} lead={lead} nota={notas.get(lead.id)} outras={tambemVeio.get(lead.id)} brokers={brokers} onClick={() => setSelectedLead(lead)}
                        onQualify={() => qualifyLead(lead)} qualifying={qualifying === lead.id} />
                    ))}
                    {allRows.length === 0 && (
                      <p className="text-center text-xs text-muted-foreground py-8">Nenhum lead neste estágio</p>
                    )}
                    {remaining > 0 && (
                      <button
                        onClick={() => loadMore(stageKey)}
                        className="w-full mt-2 py-2 rounded-xl border border-dashed border-border/60 text-[11px] text-muted-foreground hover:bg-secondary/30 hover:text-foreground transition-colors"
                      >
                        Carregar mais ({remaining} restante{remaining > 1 ? "s" : ""})
                      </button>
                    )}
                  </>
                );
              })()}
            </motion.div>
          </AnimatePresence>
        </div>
      ) : (
        /* Desktop: Full DnD Kanban */
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="overflow-x-auto pb-4 -mx-4 px-4" ref={scrollRef}>
            <div className="flex gap-3" style={{ minWidth: `${Math.max(stages.length * 190, 600)}px` }}>
              {stages.map(stage => {
                const c = stageColor(stage.color);
                const stLeads = stageLeads(stage.key);
                const limit = columnLimit[stage.key] ?? COLUMN_PAGE_SIZE;
                const visibleLeads = stLeads.slice(0, limit);
                const remaining = stLeads.length - visibleLeads.length;
                return (
                  <div key={stage.key} className="flex-1 min-w-[190px]">
                    <div className={`flex items-center gap-2 mb-3 px-3 py-2.5 rounded-xl border ${c.border} ${c.bg}`}>
                      <div className={`w-2 h-2 rounded-full ${c.dot}`} />
                      <span className="text-[11px] font-semibold text-foreground">{stage.label}</span>
                      <span className="ml-auto text-[10px] font-medium text-muted-foreground">{stLeads.length}</span>
                    </div>
                    {valores.porEtapa[stage.key] && valores.porEtapa[stage.key].vgv > 0 && (
                      <p className="-mt-2 mb-3 px-3 text-[10px] tabular-nums text-muted-foreground" title="VGV da etapa (leads de venda com faixa de valor)">
                        {brlCurto(valores.porEtapa[stage.key].vgv)} · {valores.porEtapa[stage.key].comValor} com valor
                      </p>
                    )}

                    <Droppable droppableId={stage.key}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className={`space-y-2 min-h-[120px] max-h-[calc(100dvh-20rem)] overflow-y-auto overscroll-contain p-1 rounded-xl transition-colors ${snapshot.isDraggingOver ? "bg-primary/5 ring-1 ring-primary/20" : ""}`}
                        >
                          {visibleLeads.map((lead, index) => (
                            <Draggable key={lead.id} draggableId={lead.id} index={index}>
                              {(dragProvided, dragSnapshot) => (
                                <div
                                  ref={dragProvided.innerRef}
                                  {...dragProvided.draggableProps}
                                  {...dragProvided.dragHandleProps}
                                  className={`transition-all ${dragSnapshot.isDragging ? "rotate-1" : ""}`}
                                >
                                  <LeadCard lead={lead} nota={notas.get(lead.id)} outras={tambemVeio.get(lead.id)} brokers={brokers} onClick={() => setSelectedLead(lead)}
                                    onQualify={() => qualifyLead(lead)} qualifying={qualifying === lead.id}
                                    isDragging={dragSnapshot.isDragging} />
                                </div>
                              )}
                            </Draggable>
                          ))}
                          {provided.placeholder}
                          {remaining > 0 && (
                            <button
                              onClick={() => loadMore(stage.key)}
                              className="w-full py-2 rounded-xl border border-dashed border-border/60 text-[10px] text-muted-foreground hover:bg-secondary/30 hover:text-foreground transition-colors"
                            >
                              + {remaining} restante{remaining > 1 ? "s" : ""}
                            </button>
                          )}
                        </div>
                      )}
                    </Droppable>
                  </div>
                );
              })}
            </div>
          </div>
        </DragDropContext>
      )}

      {/* Lead 360° Panel */}
      <AnimatePresence>
        {selectedLead && (
          <LeadDetailPanel
            lead={selectedLead}
            brokers={brokers}
            stages={stages}
            onClose={() => setSelectedLead(null)}
            onUpdate={() => { fetchData(); setSelectedLead(null); }}
          />
        )}
      </AnimatePresence>

      {/* Gerenciador de etapas do funil */}
      {agencyId && (
        <PipelineStagesManager
          open={showStageManager}
          onOpenChange={setShowStageManager}
          agencyUserId={agencyId}
          initialStages={stages}
          onSaved={refetchStages}
        />
      )}
    </div>
  );
};

// Extracted lead card component
const LeadCard = ({ lead, nota, outras, brokers, onClick, onQualify, qualifying, isDragging }: {
  lead: Lead; nota?: Prontidao; outras?: OrigemLead[]; brokers: Broker[]; onClick: () => void;
  onQualify: () => void; qualifying: boolean; isDragging?: boolean;
}) => {
  const score = getLeadScore(lead);
  const scoreInfo = LEAD_SCORES.find(s => s.key === score)!;
  const ScoreIcon = scoreInfo.icon;
  const breached = isSLABreached(lead);
  const sla = getSLAStatus(lead);
  const slaActive = !["won", "lost"].includes(lead.stage);
  const slaTones = {
    green: "bg-ok/10 text-ok ring-emerald-500/20",
    amber: "bg-atencao/10 text-atencao ring-amber-500/20",
    red:   "bg-red-500/15 text-red-600 ring-red-500/30 animate-pulse",
  } as const;
  const broker = brokers.find(b => b.id === lead.assigned_broker_id);

  return (
    <div
      className={`p-3 rounded-none border bg-card transition-all cursor-pointer group
        ${isDragging ? "border-primary/40 shadow-lg shadow-primary/10" : "border-border/40 hover:border-primary/20"}
        ${breached ? "ring-1 ring-red-500/20" : ""}`}
      onClick={onClick}
    >
      <div className="flex items-start gap-2 mb-1.5">
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-1.5">
            {/* Nome 100% visível — sem truncar, quebra em várias linhas se preciso. */}
            <p className="text-sm font-medium text-foreground break-words leading-snug flex-1">{lead.name}</p>
            {slaActive && (
              <span
                title={`Tempo desde último contato (verde <30min · âmbar <2h · vermelho >2h)`}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none text-[9px] font-semibold ring-1 tabular-nums shrink-0 ${slaTones[sla.tone]}`}
              >
                <Clock className="w-2.5 h-2.5" />
                {sla.label}
              </span>
            )}
          </div>
          {/* Telefone 100% visível. */}
          <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5 break-all">
            <Phone className="w-2.5 h-2.5 shrink-0" />{lead.phone}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); onQualify(); }}
            disabled={qualifying}
            className="p-1 rounded-md hover:bg-primary/10 transition-colors opacity-0 group-hover:opacity-100"
            title="Qualificar com IA"
          >
            <Sparkles className={`w-3 h-3 ${qualifying ? "animate-spin text-primary" : "text-muted-foreground"}`} />
          </button>
          <div className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-md ${scoreInfo.bg}`}>
            <ScoreIcon className={`w-3 h-3 ${scoreInfo.color}`} />
          </div>
        </div>
      </div>

      {lead.property_interest && (
        <p className="text-[10px] text-muted-foreground truncate mb-1.5">{lead.property_interest}</p>
      )}

      <div className="mb-2 flex items-center gap-2">
        {(() => {
          const o = origemDoLead(lead.source);
          return <span className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] ${ORIGEM_INFO[o].chip}`}><span className={`h-1.5 w-1.5 ${ORIGEM_INFO[o].dot}`} />{ORIGEM_INFO[o].label}</span>;
        })()}
        {nota && nota.pontos > 0 && (
          <span className="flex min-w-0 flex-1 items-center gap-1.5" title={`Prontidão ${nota.pontos}/100${nota.motivos.length ? ` · ${nota.motivos.join(", ")}` : ""}`}>
            <span className="h-1 flex-1 bg-muted"><span className={`block h-full ${FAIXA_INFO[nota.faixa].barra}`} style={{ width: `${nota.pontos}%` }} /></span>
            <span className={`text-[10px] tabular-nums ${FAIXA_INFO[nota.faixa].texto}`}>{nota.pontos}</span>
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        {broker ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="w-5 h-5 rounded-full bg-gradient-to-br from-primary/30 to-primary/10 flex items-center justify-center text-[8px] font-semibold text-foreground shrink-0">
              {broker.broker_name.split(" ").map(n => n[0]).slice(0, 2).join("").toUpperCase()}
            </div>
            <span className="text-[10px] text-muted-foreground truncate">{broker.broker_name.split(" ")[0]}</span>
          </div>
        ) : (
          <span className="text-[9px] text-muted-foreground/50 italic">Sem corretor</span>
        )}
        {breached && <span className="text-[9px] text-red-500 font-medium shrink-0">⚡ SLA</span>}
      </div>
    </div>
  );
};

export default AgencyLeadsKanban;
