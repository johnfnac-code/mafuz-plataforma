import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import {
  Phone, Mail, Clock, Flame, Thermometer, Snowflake, Target, AlertCircle,
  TrendingUp, Plus, X, ChevronLeft, ChevronRight, MessageSquare, User, Sparkles,
  Search, Filter, DollarSign, BarChart3, Calendar, Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import LeadDetailPanel from "./LeadDetailPanel";
import { BRAND_NAME } from "@/lib/brand";
import { usePipelineStages } from "@/hooks/usePipelineStages";
import { stageColor } from "@/lib/pipelineStages";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";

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
  agency_user_id: string;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  lost_reason: string | null;
  created_at: string;
  updated_at: string;
}

const SLA_HOURS: Record<string, number> = { new: 2, contacted: 24, visit_scheduled: 12, documentation: 48 };

const isSLABreached = (lead: Lead) => {
  const ref = lead.last_contact_at || lead.created_at;
  const hours = (Date.now() - new Date(ref).getTime()) / (1000 * 60 * 60);
  return hours > (SLA_HOURS[lead.stage] || Infinity);
};

const getLeadHeat = (lead: Lead) => {
  if (lead.priority === "high" || lead.stage === "negotiation" || lead.stage === "visit_done") return "hot";
  if (lead.priority === "medium" || ["contacted", "visit_scheduled"].includes(lead.stage)) return "warm";
  return "cold";
};

const HEAT_ICONS = {
  hot: { icon: Flame, color: "text-red-500" },
  warm: { icon: Thermometer, color: "text-amber-500" },
  cold: { icon: Snowflake, color: "text-blue-400" },
};

export default function BrokerPipeline() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [brokerRecordIds, setBrokerRecordIds] = useState<string[]>([]);
  const [primaryAgencyId, setPrimaryAgencyId] = useState<string | null>(null);
  const [primaryBrokerId, setPrimaryBrokerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [mobileStageIdx, setMobileStageIdx] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [heatFilter, setHeatFilter] = useState<"all" | "hot" | "warm" | "cold">("all");
  const [slaOnly, setSlaOnly] = useState(false);
  const [form, setForm] = useState({
    name: "", phone: "", email: "", property_interest: "", budget_range: "",
    priority: "medium", notes: "", source: "manual",
  });

  // Etapas do funil definidas pela agência (somente leitura para o corretor).
  const { stages } = usePipelineStages(primaryAgencyId);
  const wonKey = stages.find(s => s.is_won)?.key ?? "won";
  const lostKey = stages.find(s => s.is_lost)?.key ?? "lost";

  const fetchData = useCallback(async () => {
    if (!user) return;

    const { data: brokerRecs } = await supabase
      .from("agency_brokers")
      .select("id, agency_user_id")
      .eq("broker_user_id", user.id)
      .eq("status", "active");

    const ids = (brokerRecs || []).map((b) => b.id);
    const agencyId = brokerRecs?.[0]?.agency_user_id || null;
    const primary = brokerRecs?.[0]?.id || null;

    setBrokerRecordIds(ids);
    setPrimaryAgencyId(agencyId);
    setPrimaryBrokerId(primary);

    // Um lead pertence ao corretor por dois caminhos independentes: por vínculo
    // com a agência (assigned_broker_id) ou por ter sido escolhido na vitrine do
    // imóvel (vitrine_broker_user_id). O corretor autônomo só tem o segundo — daí
    // não podemos sair cedo quando não há registro em agency_brokers.
    const orFilter = [
      ids.length > 0 ? `assigned_broker_id.in.(${ids.join(",")})` : null,
      `vitrine_broker_user_id.eq.${user.id}`,
    ].filter(Boolean).join(",");

    const { data: leadsRes } = await supabase
      .from("agency_leads")
      .select("*")
      .or(orFilter)
      .order("updated_at", { ascending: false });

    setLeads((leadsRes as Lead[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`broker_pipeline_${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "agency_leads" }, () => fetchData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, fetchData]);

  // Move um lead de etapa — compartilhado pelo drag & drop e pelos botões ‹/›
  // do mobile (onde só há uma coluna visível por vez, tornando o drag impossível).
  const moveLeadToStage = async (lead: Lead, newStage: string) => {
    if (newStage === lead.stage) return;
    const oldStage = lead.stage;
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, stage: newStage } : l)));
    const { error } = await supabase
      .from("agency_leads")
      .update({ stage: newStage, last_contact_at: new Date().toISOString() })
      .eq("id", lead.id);
    if (error) {
      toast({ title: "Erro ao atualizar etapa", variant: "destructive" });
      fetchData();
    } else {
      // log audit
      await supabase.from("lead_audit_trail").insert({
        agency_user_id: lead.agency_user_id,
        lead_id: lead.id,
        action: "stage_change",
        old_value: oldStage,
        new_value: newStage,
        performed_by: user!.id,
      });
      toast({ title: "Lead movido para " + stages.find((s) => s.key === newStage)?.label });
    }
  };

  const onDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    const lead = leads.find((l) => l.id === result.draggableId);
    if (!lead) return;
    await moveLeadToStage(lead, result.destination.droppableId);
  };

  const addLead = async () => {
    if (!user || !form.name || !isValidPhoneBR(form.phone) || !primaryBrokerId) return;
    const { data, error } = await supabase
      .from("agency_leads")
      .insert({
        agency_user_id: primaryAgencyId,
        assigned_broker_id: primaryBrokerId,
        name: form.name,
        phone: form.phone,
        email: form.email || null,
        property_interest: form.property_interest || null,
        budget_range: form.budget_range || null,
        priority: form.priority,
        notes: form.notes || null,
        source: form.source,
      })
      .select("id")
      .single();
    if (error) {
      toast({ title: "Erro ao criar lead", description: error.message, variant: "destructive" });
      return;
    }
    if (data) {
      await supabase.from("lead_audit_trail").insert({
        agency_user_id: primaryAgencyId,
        lead_id: data.id,
        action: "lead_created",
        new_value: form.name,
        performed_by: user.id,
      });
    }
    setForm({ name: "", phone: "", email: "", property_interest: "", budget_range: "", priority: "medium", notes: "", source: "manual" });
    setShowAdd(false);
    fetchData();
    toast({ title: "Lead criado e atribuído a você" });
  };

  // KPIs
  const total = leads.length;
  const hotCount = leads.filter((l) => getLeadHeat(l) === "hot").length;
  const slaBreached = leads.filter((l) => ![wonKey, lostKey].includes(l.stage) && isSLABreached(l)).length;
  const wonCount = leads.filter((l) => l.stage === wonKey).length;
  const conversion = total > 0 ? Math.round((wonCount / total) * 100) : 0;

  // Forecast simples baseado em faixa de orçamento textual
  const parseBudget = (s: string | null): number => {
    if (!s) return 0;
    const m = s.match(/(\d+(?:[.,]\d+)?)\s*(k|mi|m|mil|milh)/i);
    if (!m) return 0;
    const n = parseFloat(m[1].replace(",", "."));
    const unit = m[2].toLowerCase();
    if (unit.startsWith("mi") || unit === "m") return n * 1_000_000;
    return n * 1_000;
  };
  const forecastValue = leads
    .filter((l) => l.stage !== lostKey)
    .reduce((sum, l) => sum + parseBudget(l.budget_range), 0);
  const forecastLabel = forecastValue >= 1_000_000
    ? `R$ ${(forecastValue / 1_000_000).toFixed(1)}M`
    : forecastValue >= 1_000
      ? `R$ ${Math.round(forecastValue / 1_000)}k`
      : "—";

  // Filtros aplicados ao kanban
  const visibleLeadsBase = leads.filter((l) => {
    if (heatFilter !== "all" && getLeadHeat(l) !== heatFilter) return false;
    if (slaOnly && !(isSLABreached(l) && ![wonKey, lostKey].includes(l.stage))) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const blob = `${l.name} ${l.email || ""} ${l.phone} ${l.property_interest || ""} ${l.budget_range || ""}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });

  if (loading) {
    return <div className="py-12 text-center text-muted-foreground">Carregando seu pipeline...</div>;
  }

  const safeMobileIdx = Math.min(mobileStageIdx, Math.max(0, stages.length - 1));
  const visibleStages = isMobile ? (stages[safeMobileIdx] ? [stages[safeMobileIdx]] : []) : stages;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="relative rounded-[22px] border border-[hsl(40,5%,68%)]/30 bg-gradient-to-br from-card via-card to-secondary/10 p-5 md:p-6 shadow-[0_20px_60px_-25px_hsl(20_14%_10%/0.35)] ring-1 ring-inset ring-white/40 overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[80%] h-px bg-gradient-to-r from-transparent via-[hsl(40,5%,60%)]/50 to-transparent" />
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="font-display text-[10px] tracking-[0.3em] text-[hsl(40,5%,55%)] border border-[hsl(40,5%,55%)]/40 rounded-none px-2 py-0.5">
                CRM
              </span>
              <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{BRAND_NAME} Pipeline</span>
            </div>
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-foreground tracking-tight">Meu Pipeline</h2>
            <p className="text-xs md:text-sm text-muted-foreground mt-1">
              CRM profissional — drag & drop, SLA por etapa, atualizações em tempo real.
            </p>
          </div>
          <Button onClick={() => setShowAdd(!showAdd)} className="btn-premium rounded-xl gap-2 h-10">
            <Plus className="w-4 h-4" /> Novo lead
          </Button>
        </div>
      </div>

      {/* Sem vínculo ativo: corretor autônomo ou solicitação pendente de aprovação */}
      {!primaryBrokerId && (
        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.05] px-4 py-3 text-xs text-foreground">
          Você ainda não está vinculado a uma imobiliária ativa. Se solicitou vínculo, ele está aguardando aprovação da imobiliária. Enquanto isso, a criação de leads pelo pipeline fica indisponível.
        </div>
      )}

      {/* Add form */}
      <AnimatePresence>
        {showAdd && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="rounded-2xl border border-border/40 bg-card overflow-hidden"
          >
            <div className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-medium text-foreground flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" /> Novo lead
                </h3>
                <button onClick={() => setShowAdd(false)} aria-label="Fechar"><X className="w-4 h-4 text-muted-foreground" /></button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="text-[10px] uppercase tracking-wider">Nome *</Label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 h-11 rounded-xl text-base" />
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider">Telefone *</Label>
                  <Input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={PHONE_MAX_LENGTH}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: formatPhoneBR(e.target.value) })}
                    className="mt-1 h-11 rounded-xl text-base"
                    placeholder={PHONE_PLACEHOLDER}
                  />
                  {form.phone && !isValidPhoneBR(form.phone) && (
                    <p className="text-[10px] text-amber-700 mt-1 italic">{PHONE_ERROR_MESSAGE}</p>
                  )}
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider">E-mail</Label>
                  <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 h-11 rounded-xl text-base" />
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider">Faixa de orçamento</Label>
                  <Input value={form.budget_range} onChange={(e) => setForm({ ...form, budget_range: e.target.value })} className="mt-1 h-11 rounded-xl text-base" placeholder="R$ 800k – 1.2M" />
                </div>
                <div className="md:col-span-2">
                  <Label className="text-[10px] uppercase tracking-wider">Interesse / busca</Label>
                  <Input value={form.property_interest} onChange={(e) => setForm({ ...form, property_interest: e.target.value })} className="mt-1 h-11 rounded-xl text-base" placeholder="Apartamento 3 qtos no Belvedere" />
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider">Prioridade</Label>
                  <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="mt-1 w-full h-11 rounded-xl border border-input bg-background px-3 text-base">
                    <option value="high">Alta</option>
                    <option value="medium">Média</option>
                    <option value="low">Baixa</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider">Origem</Label>
                  <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="mt-1 w-full h-11 rounded-xl border border-input bg-background px-3 text-base">
                    <option value="manual">Manual</option>
                    <option value="instagram">Instagram</option>
                    <option value="google">Google</option>
                    <option value="indicacao">Indicação</option>
                    <option value="site">Site</option>
                    <option value="whatsapp">WhatsApp</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <Label className="text-[10px] uppercase tracking-wider">Notas</Label>
                  <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 rounded-xl text-base" rows={2} />
                </div>
              </div>
              <Button onClick={addLead} disabled={!form.name || !isValidPhoneBR(form.phone)} className="mt-4 btn-premium rounded-xl">
                Criar lead
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 md:gap-3">
        {[
          { label: "Total", value: total, icon: Target, color: "text-foreground" },
          { label: "Quentes", value: hotCount, icon: Flame, color: "text-red-500" },
          { label: "SLA Vencido", value: slaBreached, icon: AlertCircle, color: "text-amber-500" },
          { label: "Conversão", value: `${conversion}%`, icon: TrendingUp, color: "text-emerald-500" },
          { label: "Forecast", value: forecastLabel, icon: DollarSign, color: "text-[hsl(40,5%,55%)]" },
        ].map((kpi, i) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="rounded-2xl border border-[hsl(40,5%,68%)]/25 bg-card/80 backdrop-blur-sm p-3 md:p-4 hover:border-[hsl(40,5%,60%)]/40 transition-all ring-1 ring-inset ring-white/30 shadow-[0_10px_30px_-15px_hsl(20_14%_10%/0.25)]"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] md:text-xs text-muted-foreground uppercase tracking-wider">{kpi.label}</span>
              <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
            </div>
            <p className="font-display text-xl md:text-2xl font-semibold tabular-nums">{kpi.value}</p>
          </motion.div>
        ))}
      </div>

      {/* Toolbar: search + filtros rápidos */}
      <div className="rounded-xl border border-border/40 bg-card/60 backdrop-blur-sm p-3 flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome, telefone, interesse…"
            className="pl-10 h-10 rounded-xl border-border/50 bg-background/60"
          />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mr-1 hidden md:inline">Temperatura</span>
          {([
            { key: "all",  label: "Todos", icon: Filter },
            { key: "hot",  label: "Hot",   icon: Flame },
            { key: "warm", label: "Warm",  icon: Thermometer },
            { key: "cold", label: "Cold",  icon: Snowflake },
          ] as const).map((opt) => {
            const Icon = opt.icon;
            const active = heatFilter === opt.key;
            return (
              <button
                key={opt.key}
                onClick={() => setHeatFilter(opt.key)}
                className={`px-2.5 h-9 rounded-none text-[11px] font-medium border transition-all flex items-center gap-1.5 ${
                  active
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background/60 text-muted-foreground border-border/50 hover:text-foreground hover:border-primary/40"
                }`}
              >
                <Icon className="w-3 h-3" />
                {opt.label}
              </button>
            );
          })}
          <button
            onClick={() => setSlaOnly(!slaOnly)}
            className={`px-2.5 h-9 rounded-none text-[11px] font-medium border transition-all flex items-center gap-1.5 ${
              slaOnly
                ? "bg-amber-500 text-white border-amber-500"
                : "bg-background/60 text-muted-foreground border-border/50 hover:text-foreground hover:border-amber-400/50"
            }`}
          >
            <Zap className="w-3 h-3" />
            SLA vencido
          </button>
        </div>
      </div>

      {/* Mobile stage navigator */}
      {isMobile && (
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            onClick={() => setMobileStageIdx(Math.max(0, mobileStageIdx - 1))}
            disabled={mobileStageIdx === 0}
            className="p-2 rounded-lg bg-card border border-border/40 disabled:opacity-30"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 text-sm font-medium">
            <div className={`w-2 h-2 rounded-full ${stageColor(stages[safeMobileIdx]?.color).dot}`} />
            <span>{stages[safeMobileIdx]?.label}</span>
            <span className="text-xs text-muted-foreground">
              ({safeMobileIdx + 1}/{stages.length})
            </span>
          </div>
          <button
            onClick={() => setMobileStageIdx(Math.min(stages.length - 1, mobileStageIdx + 1))}
            disabled={safeMobileIdx === stages.length - 1}
            className="p-2 rounded-lg bg-card border border-border/40 disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Kanban */}
      <DragDropContext onDragEnd={onDragEnd}>
        <div className={`flex gap-3 ${isMobile ? "" : "overflow-x-auto"} pb-4 -mx-2 px-2`}>
          {visibleStages.map((stage) => {
            const c = stageColor(stage.color);
            // Etapas vizinhas — usadas pelos botões ‹/› de mover lead no mobile
            const stageIdx = stages.findIndex((s) => s.key === stage.key);
            const prevStage = stages[stageIdx - 1];
            const nextStage = stages[stageIdx + 1];
            const stageLeads = visibleLeadsBase.filter((l) => l.stage === stage.key);
            const stageValue = stageLeads.reduce((s, l) => s + parseBudget(l.budget_range), 0);
            const stageValueLabel = stageValue >= 1_000_000
              ? `R$ ${(stageValue / 1_000_000).toFixed(1)}M`
              : stageValue >= 1_000 ? `R$ ${Math.round(stageValue / 1_000)}k` : "";
            return (
              <Droppable key={stage.key} droppableId={stage.key}>
                {(provided, snapshot) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className={`${isMobile ? "w-full" : "flex-shrink-0 w-72"} rounded-2xl border ${c.border} bg-gradient-to-b ${c.bg} to-transparent p-3 transition-all ${snapshot.isDraggingOver ? "bg-card scale-[1.01] shadow-lg" : ""}`}
                  >
                    <div className="mb-3 pb-2.5 border-b border-border/30">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`w-2 h-2 rounded-full ${c.dot}`} />
                          <h3 className="text-sm font-semibold text-foreground truncate">{stage.label}</h3>
                        </div>
                        <Badge variant="secondary" className="text-[10px] tabular-nums shrink-0">{stageLeads.length}</Badge>
                      </div>
                      {stageValueLabel && (
                        <p className="text-[10px] text-muted-foreground mt-1 tabular-nums flex items-center gap-1">
                          <DollarSign className="w-2.5 h-2.5" />{stageValueLabel} em pipeline
                        </p>
                      )}
                    </div>

                    <div className="space-y-2 min-h-[100px]">
                      {stageLeads.map((lead, idx) => {
                        const heat = getLeadHeat(lead);
                        const HeatIcon = HEAT_ICONS[heat].icon;
                        const sla = isSLABreached(lead) && ![wonKey, lostKey].includes(lead.stage);
                        return (
                          <Draggable key={lead.id} draggableId={lead.id} index={idx}>
                            {(prov, snap) => (
                              <div
                                ref={prov.innerRef}
                                {...prov.draggableProps}
                                {...prov.dragHandleProps}
                                onClick={() => setSelectedLead(lead)}
                                className={`group rounded-xl border bg-background/90 backdrop-blur-sm p-3 cursor-pointer transition-all ${snap.isDragging ? "shadow-xl scale-[1.02] rotate-1" : "hover:shadow-md hover:-translate-y-0.5"} ${sla ? "border-amber-500/50 ring-1 ring-amber-500/10" : "border-border/50 hover:border-primary/30"}`}
                              >
                                <div className="flex items-start gap-2.5 mb-1.5">
                                  <div className="h-8 w-8 rounded-full bg-gradient-to-br from-secondary to-secondary/60 flex items-center justify-center shrink-0 border border-border/40">
                                    <span className="text-[11px] font-display font-semibold text-foreground">
                                      {lead.name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase()}
                                    </span>
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-start justify-between gap-1.5">
                                      {/* Nome 100% visível — sem truncar. */}
                                      <p className="text-sm font-medium break-words leading-snug flex-1 text-foreground">{lead.name}</p>
                                      <HeatIcon className={`w-3.5 h-3.5 shrink-0 ${HEAT_ICONS[heat].color}`} />
                                    </div>
                                    {/* Telefone 100% visível. */}
                                    {lead.phone && (
                                      <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5 break-all">
                                        <Phone className="w-2.5 h-2.5 shrink-0" />{lead.phone}
                                      </p>
                                    )}
                                    <p className="text-[10px] text-muted-foreground/80 truncate capitalize">
                                      via {lead.source}
                                    </p>
                                  </div>
                                </div>
                                {lead.property_interest && (
                                  <p className="text-[11px] text-muted-foreground line-clamp-1 mb-1.5 pl-0.5">
                                    {lead.property_interest}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-[10px] text-muted-foreground pl-0.5">
                                  {lead.email && <Mail className="w-3 h-3" />}
                                  {lead.next_follow_up_at && (
                                    <span className="flex items-center gap-1 text-primary">
                                      <Calendar className="w-3 h-3" />
                                      {new Date(lead.next_follow_up_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
                                    </span>
                                  )}
                                  <span className="ml-auto flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {new Date(lead.updated_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
                                  </span>
                                </div>
                                {sla && (
                                  <div className="flex items-center gap-1 mt-2 text-[10px] text-amber-600 bg-amber-500/10 rounded-md px-2 py-1">
                                    <AlertCircle className="w-3 h-3" /> SLA vencido — agir agora
                                  </div>
                                )}
                                {lead.budget_range && (
                                  <Badge variant="outline" className="mt-2 text-[10px] border-primary/30 text-foreground">
                                    <DollarSign className="w-2.5 h-2.5 mr-0.5" />
                                    {lead.budget_range}
                                  </Badge>
                                )}
                                <div className="flex gap-1.5 mt-2" onClick={(e) => e.stopPropagation()}>
                                  {/* No mobile só há uma coluna visível por vez — ‹/› movem o lead de etapa */}
                                  {isMobile && prevStage && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => moveLeadToStage(lead, prevStage.key)}
                                      aria-label={`Mover para ${prevStage.label}`}
                                      className="min-h-[40px] min-w-[40px] px-2 shrink-0"
                                    >
                                      <ChevronLeft className="w-4 h-4" />
                                    </Button>
                                  )}
                                  {lead.phone && (
                                    <a
                                      href={`https://wa.me/55${lead.phone.replace(/\D/g, "")}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex-1"
                                    >
                                      <Button size="sm" variant="outline" className={`w-full text-[10px] gap-1 ${isMobile ? "min-h-[40px]" : "h-7"}`}>
                                        <MessageSquare className="w-3 h-3" /> WhatsApp
                                      </Button>
                                    </a>
                                  )}
                                  {isMobile && nextStage && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => moveLeadToStage(lead, nextStage.key)}
                                      aria-label={`Mover para ${nextStage.label}`}
                                      className="min-h-[40px] min-w-[40px] px-2 shrink-0"
                                    >
                                      <ChevronRight className="w-4 h-4" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                            )}
                          </Draggable>
                        );
                      })}
                      {provided.placeholder}
                      {stageLeads.length === 0 && (
                        <p className="text-[11px] text-muted-foreground/60 italic text-center py-6">
                          Sem leads nesta etapa
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </Droppable>
            );
          })}
        </div>
      </DragDropContext>

      {/* Detail panel */}
      <AnimatePresence>
        {selectedLead && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40"
              onClick={() => setSelectedLead(null)} />
            <LeadDetailPanel
              lead={selectedLead}
              brokers={[{ id: primaryBrokerId || "", broker_name: "Você" }]}
              stages={stages}
              onClose={() => setSelectedLead(null)}
              onUpdate={() => { fetchData(); setSelectedLead(null); }}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
