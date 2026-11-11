import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import {
  X, Phone, Mail, MessageSquare, Star, Award, MapPin, Building2, Zap, Save,
  TrendingUp, Users, Calendar, Shield, Clock, Activity, Target, Loader2
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { useToast } from "@/hooks/use-toast";
import { BRAND_NAME } from "@/lib/brand";

interface Broker {
  id: string;
  broker_name: string;
  broker_email: string;
  broker_phone: string | null;
  creci: string | null;
  status: string;
  performance_score: number;
  deals_closed: number;
  leads_assigned: number;
  created_at: string;
  broker_user_id?: string | null;
}

interface LeadRow {
  id: string;
  name: string;
  stage: string;
  priority: string | null;
  created_at: string;
  property_interest: string | null;
}

interface AuditRow {
  id: string;
  action: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  lead_id: string;
}

interface Props {
  broker: Broker;
  onClose: () => void;
  onUpdate: () => void;
}

const STAGE_LABELS: Record<string, string> = {
  new: "Novo", contacted: "Contatado", qualified: "Qualificado",
  visit_scheduled: "Visita", proposal: "Proposta", negotiation: "Negociação",
  won: "Ganho", lost: "Perdido",
};

const BrokerDetailPanel = ({ broker, onClose, onUpdate }: Props) => {
  const { user } = useAuth();
  const { agencyId } = useAgencyId();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [activeProperties, setActiveProperties] = useState(0);
  const [closedProperties, setClosedProperties] = useState(0);

  // Smart distribution editor
  const [ruleId, setRuleId] = useState<string | null>(null);
  const [regions, setRegions] = useState<string[]>([]);
  const [propertyTypes, setPropertyTypes] = useState<string[]>([]);
  const [maxCapacity, setMaxCapacity] = useState<number>(20);
  const [ruleActive, setRuleActive] = useState<boolean>(true);
  const [savingRule, setSavingRule] = useState(false);

  const conversionRate = broker.leads_assigned > 0
    ? Math.round((broker.deals_closed / broker.leads_assigned) * 100)
    : 0;

  const score = broker.performance_score || 0;
  const tier = score >= 85 ? "Elite" : score >= 70 ? "Premium" : score >= 50 ? "Profissional" : "Iniciante";
  const tierColor = score >= 85 ? "text-amber-400" : score >= 70 ? "text-primary" : score >= 50 ? "text-blue-500" : "text-muted-foreground";

  const whatsappUrl = broker.broker_phone
    ? `https://wa.me/55${broker.broker_phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá ${broker.broker_name}, aqui é da gestão ${BRAND_NAME}.`)}`
    : null;

  const fetchActivity = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    const propsActiveCountP = broker.broker_user_id
      ? supabase
          .from("properties")
          .select("id", { count: "exact", head: true })
          .eq("user_id", broker.broker_user_id)
          .eq("status", "published")
      : Promise.resolve({ count: 0 } as { count: number });
    const propsClosedCountP = broker.broker_user_id
      ? supabase
          .from("properties")
          .select("id", { count: "exact", head: true })
          .eq("user_id", broker.broker_user_id)
          .in("status", ["sold", "rented"])
      : Promise.resolve({ count: 0 } as { count: number });

    const [{ data: leadsData }, { data: auditData }, { data: ruleData }, propsActiveRes, propsClosedRes] = await Promise.all([
      supabase
        .from("agency_leads")
        .select("id, name, stage, priority, created_at, property_interest")
        .eq("agency_user_id", agencyId)
        .eq("assigned_broker_id", broker.id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("lead_audit_trail")
        .select("id, action, old_value, new_value, created_at, lead_id")
        .eq("agency_user_id", agencyId)
        .eq("performed_by", broker.id)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("broker_distribution_rules")
        .select("id, regions, property_types, max_capacity, is_active")
        .eq("agency_user_id", agencyId)
        .eq("broker_id", broker.id)
        .maybeSingle(),
      propsActiveCountP,
      propsClosedCountP,
    ]);
    setLeads((leadsData as LeadRow[]) || []);
    setAudit((auditData as AuditRow[]) || []);
    setActiveProperties((propsActiveRes as { count: number | null }).count ?? 0);
    setClosedProperties((propsClosedRes as { count: number | null }).count ?? 0);
    if (ruleData) {
      setRuleId(ruleData.id);
      setRegions(ruleData.regions || []);
      setPropertyTypes(ruleData.property_types || []);
      setMaxCapacity(ruleData.max_capacity || 20);
      setRuleActive(ruleData.is_active ?? true);
    } else {
      setRuleId(null);
      setRegions([]); setPropertyTypes([]); setMaxCapacity(20); setRuleActive(true);
    }
    setLoading(false);
  }, [agencyId, broker.id, broker.broker_user_id]);

  useEffect(() => { fetchActivity(); }, [fetchActivity]);

  const ALL_REGIONS = [
    "Belvedere", "Lourdes", "Savassi", "Funcionários", "Santo Agostinho",
    "Sion", "Serra", "Mangabeiras", "Vila da Serra", "Buritis", "Gutierrez",
    "Cidade Jardim", "Anchieta", "Carmo", "São Pedro", "Santa Lúcia",
    "Cruzeiro", "Coração de Jesus", "Centro", "Santo Antônio",
    "Castelo", "Bandeirantes", "Pampulha", "Caiçara", "Padre Eustáquio",
    "Nova Lima", "Vespasiano", "Contagem", "Betim",
  ];
  const ALL_TYPES = [
    "Apartamento", "Casa", "Cobertura", "Casa em Condomínio", "Lote",
    "Sala Comercial", "Loja", "Galpão", "Lançamento", "Flat",
  ];

  const toggleRegion = (r: string) =>
    setRegions((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  const toggleType = (t: string) =>
    setPropertyTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const saveRule = async () => {
    if (!agencyId) return;
    setSavingRule(true);
    const payload = {
      agency_user_id: agencyId,
      broker_id: broker.id,
      regions, property_types: propertyTypes,
      max_capacity: maxCapacity, is_active: ruleActive,
    };
    const { error } = ruleId
      ? await supabase.from("broker_distribution_rules").update(payload).eq("id", ruleId)
      : await supabase.from("broker_distribution_rules").insert(payload);
    setSavingRule(false);
    if (error) {
      toast({ title: "Erro ao salvar regra", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Distribuição inteligente atualizada" });
    fetchActivity();
  };


  const toggleStatus = async () => {
    setSaving(true);
    const newStatus = broker.status === "active" ? "inactive" : "active";
    const { error } = await supabase.from("agency_brokers").update({ status: newStatus }).eq("id", broker.id);
    setSaving(false);
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }
    onUpdate();
    toast({ title: `Corretor ${newStatus === "active" ? "ativado" : "desativado"}` });
  };

  const removeBroker = async () => {
    if (!confirm(`Remover ${broker.broker_name}? Esta ação não pode ser desfeita.`)) return;
    const { error } = await supabase.from("agency_brokers").delete().eq("id", broker.id);
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }
    onUpdate();
    onClose();
    toast({ title: "Corretor removido" });
  };

  const activeLeads = leads.filter(l => !["won", "lost"].includes(l.stage)).length;
  const wonLeads = leads.filter(l => l.stage === "won").length;

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 28, stiffness: 220 }}
      className="fixed inset-y-0 right-0 w-full max-w-md bg-background border-l border-border shadow-2xl z-50 overflow-y-auto"
    >
      {/* Header */}
      <div className="sticky top-0 bg-background/95 backdrop-blur-md border-b border-border p-4 z-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center text-base font-semibold text-foreground shrink-0">
              {broker.broker_name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-foreground truncate">{broker.broker_name}</h3>
              <div className="flex items-center gap-2">
                <Badge variant={broker.status === "active" ? "default" : "secondary"} className="text-[9px]">
                  {broker.status === "active" ? "Ativo" : "Inativo"}
                </Badge>
                <span className={`text-[10px] font-semibold ${tierColor}`}>{tier}</span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-secondary/50 transition-colors shrink-0">
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Quick Actions */}
        <div className="flex gap-2">
          {whatsappUrl && (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 text-xs font-medium hover:bg-emerald-500/20 transition-colors">
              <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
            </a>
          )}
          {broker.broker_phone && (
            <a href={`tel:${broker.broker_phone}`}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-blue-500/10 text-blue-600 text-xs font-medium hover:bg-blue-500/20 transition-colors">
              <Phone className="w-3.5 h-3.5" /> Ligar
            </a>
          )}
          <a href={`mailto:${broker.broker_email}`}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-purple-500/10 text-purple-600 text-xs font-medium hover:bg-purple-500/20 transition-colors">
            <Mail className="w-3.5 h-3.5" /> E-mail
          </a>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { icon: TrendingUp, label: "Fechamentos", value: broker.deals_closed, accent: "text-emerald-500" },
            { icon: Users, label: "Leads Atribuídos", value: broker.leads_assigned, accent: "text-blue-500" },
            { icon: Star, label: "Conversão", value: `${conversionRate}%`, accent: conversionRate > 30 ? "text-emerald-500" : "text-amber-500" },
            { icon: Building2, label: "Imóveis Ativos", value: activeProperties, accent: "text-foreground" },
            { icon: Award, label: "Vendidos/Alugados", value: closedProperties, accent: "text-emerald-500" },
            { icon: Calendar, label: "Desde", value: new Date(broker.created_at).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }), accent: "text-muted-foreground" },
          ].map((kpi) => (
            <div key={kpi.label} className="p-3 rounded-xl border border-border/50 bg-card">
              <div className="flex items-center gap-1.5 mb-1">
                <kpi.icon className={`w-3.5 h-3.5 ${kpi.accent}`} />
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground">{kpi.label}</span>
              </div>
              <p className={`text-lg font-display font-bold ${kpi.accent}`}>{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Smart Distribution Editor */}
        <div className="p-4 rounded-xl border border-primary/20 bg-gradient-to-br from-primary/[0.03] to-transparent">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary" />
              <p className="text-[10px] uppercase tracking-wider font-semibold text-foreground">Distribuição Inteligente</p>
            </div>
            <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground cursor-pointer">
              <input type="checkbox" checked={ruleActive} onChange={(e) => setRuleActive(e.target.checked)} className="w-3 h-3" />
              Ativa
            </label>
          </div>

          <div className="mb-3">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 block">
              <MapPin className="w-3 h-3 inline mr-1" /> Regiões ({regions.length})
            </Label>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {ALL_REGIONS.map((r) => (
                <button key={r} onClick={() => toggleRegion(r)}
                  className={`px-2 py-1 rounded-md text-[10px] font-medium transition-all ${regions.includes(r) ? "bg-primary text-primary-foreground" : "bg-secondary/50 text-muted-foreground hover:bg-secondary"}`}>
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-3">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 block">
              <Building2 className="w-3 h-3 inline mr-1" /> Especialidades ({propertyTypes.length})
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_TYPES.map((t) => (
                <button key={t} onClick={() => toggleType(t)}
                  className={`px-2 py-1 rounded-md text-[10px] font-medium transition-all ${propertyTypes.includes(t) ? "bg-primary text-primary-foreground" : "bg-secondary/50 text-muted-foreground hover:bg-secondary"}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-3">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">
              Capacidade máxima de leads ativos
            </Label>
            <Input type="number" min={1} max={200} value={maxCapacity}
              onChange={(e) => setMaxCapacity(parseInt(e.target.value) || 20)}
              className="h-9 rounded-lg text-sm" />
          </div>

          <Button onClick={saveRule} disabled={savingRule} size="sm" className="w-full rounded-lg gap-1.5">
            {savingRule ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {ruleId ? "Atualizar regra" : "Criar regra"}
          </Button>
          <p className="text-[10px] text-muted-foreground mt-2 leading-relaxed">
            Vazio = aceita tudo. Leads novos compatíveis serão atribuídos automaticamente respeitando a capacidade.
          </p>
        </div>

        {/* Pipeline summary */}
        <div className="p-4 rounded-xl border border-border/50 bg-card">
          <div className="flex items-center gap-2 mb-3">
            <Target className="w-3.5 h-3.5 text-muted-foreground" />
            <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Pipeline atual</p>
          </div>
          {loading ? (
            <div className="py-4 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : leads.length === 0 ? (
            <p className="text-xs text-muted-foreground/70 italic">Nenhum lead atribuído ainda.</p>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3 text-xs">
                <span className="text-foreground font-medium">{activeLeads} ativos</span>
                <span className="text-emerald-600 font-medium">{wonLeads} ganhos</span>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {leads.slice(0, 5).map(l => (
                  <div key={l.id} className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg hover:bg-muted/30 transition-colors">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-foreground truncate font-medium">{l.name}</p>
                      {l.property_interest && (
                        <p className="text-[10px] text-muted-foreground truncate">{l.property_interest}</p>
                      )}
                    </div>
                    <span className="text-[9px] uppercase tracking-wider text-muted-foreground bg-secondary/40 px-1.5 py-0.5 rounded shrink-0">
                      {STAGE_LABELS[l.stage] || l.stage}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Recent activity */}
        <div className="p-4 rounded-xl border border-border/50 bg-card">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="w-3.5 h-3.5 text-muted-foreground" />
            <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Atividade recente</p>
          </div>
          {loading ? (
            <div className="py-4 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : audit.length === 0 ? (
            <p className="text-xs text-muted-foreground/70 italic">Sem registros recentes.</p>
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {audit.map(a => (
                <div key={a.id} className="flex items-start gap-2 text-[11px]">
                  <div className="w-1 h-1 rounded-none bg-primary mt-1.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-foreground">
                      {a.action === "stage_change" && a.new_value
                        ? `Moveu para ${STAGE_LABELS[a.new_value] || a.new_value}`
                        : a.action.replace(/_/g, " ")}
                    </p>
                    <p className="text-[9px] text-muted-foreground">
                      {new Date(a.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Contact Info */}
        <div className="p-4 rounded-xl border border-border/50 bg-card space-y-2.5">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mb-2">Informações</p>
          <div className="flex items-center gap-2 text-sm">
            <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-foreground truncate">{broker.broker_email}</span>
          </div>
          {broker.broker_phone && (
            <div className="flex items-center gap-2 text-sm">
              <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="text-foreground">{broker.broker_phone}</span>
            </div>
          )}
          {broker.creci && (
            <div className="flex items-center gap-2 text-sm">
              <Shield className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="text-foreground">CRECI {broker.creci}</span>
            </div>
          )}
          <div className="flex items-center gap-2 text-sm">
            <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Adicionado em {new Date(broker.created_at).toLocaleDateString("pt-BR")}</span>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2">
          <Button onClick={toggleStatus} disabled={saving} variant="outline" className="w-full rounded-xl text-sm">
            {broker.status === "active" ? "Desativar Corretor" : "Ativar Corretor"}
          </Button>
        </div>

        {/* Delete */}
        <div className="pt-2 border-t border-border/30">
          <button onClick={removeBroker} className="text-xs text-destructive/60 hover:text-destructive transition-colors">
            Remover corretor permanentemente
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default BrokerDetailPanel;
