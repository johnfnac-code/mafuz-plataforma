import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { motion, AnimatePresence } from "framer-motion";
import { UserPlus, Users2, Star, TrendingUp, Phone, Mail, X, MapPin, Building2, Zap, Upload, FileText, Database } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import BrokerDetailPanel from "./BrokerDetailPanel";
import { WHITE_STONE_BROKERS_TEAM } from "@/integrations/imoview/reportDataset";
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

const REGIONS = ["Belvedere", "Lourdes", "Savassi", "Funcionários", "Santo Agostinho", "Sion", "Serra", "Mangabeiras", "Vila da Serra", "Buritis", "Gutierrez"];
const PROPERTY_TYPES = ["Apartamento", "Casa", "Cobertura", "Sala Comercial", "Lote"];

const AgencyBrokerManagement = () => {
  const { user } = useAuth();
  const { agencyId } = useAgencyId();
  const { toast } = useToast();
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [selectedBroker, setSelectedBroker] = useState<Broker | null>(null);
  const [form, setForm] = useState({
    broker_name: "", broker_email: "", broker_phone: "", creci: "",
    regions: [] as string[], property_types: [] as string[],
  });

  const fetchBrokers = async () => {
    if (!agencyId) return;
    const { data } = await supabase.from("agency_brokers").select("*").eq("agency_user_id", agencyId).order("created_at", { ascending: false });
    setBrokers((data as Broker[]) || []);
    setLoading(false);
  };

  useEffect(() => { fetchBrokers(); }, [agencyId]);

  const addBroker = async () => {
    if (!agencyId || !form.broker_name || !form.broker_email) return;
    const { error } = await supabase.from("agency_brokers").insert({
      agency_user_id: agencyId,
      broker_name: form.broker_name,
      broker_email: form.broker_email,
      broker_phone: form.broker_phone || null,
      creci: form.creci || null,
    });
    if (error) { toast({ title: "Erro", description: error.message, variant: "destructive" }); return; }
    setForm({ broker_name: "", broker_email: "", broker_phone: "", creci: "", regions: [], property_types: [] });
    setShowAdd(false);
    fetchBrokers();
    toast({ title: "Corretor adicionado" });
  };

  const respondToRequest = async (brokerId: string, approve: boolean) => {
    const { error } = await supabase
      .from("agency_brokers")
      .update(approve
        ? { status: "active", joined_at: new Date().toISOString() }
        : { status: "rejected" })
      .eq("id", brokerId);
    if (error) { toast({ title: "Erro", description: error.message, variant: "destructive" }); return; }
    fetchBrokers();
    toast({ title: approve ? "Vínculo aprovado" : "Solicitação recusada" });
  };

  const toggleRegion = (r: string) => setForm(prev => ({
    ...prev, regions: prev.regions.includes(r) ? prev.regions.filter(x => x !== r) : [...prev.regions, r]
  }));

  const toggleType = (t: string) => setForm(prev => ({
    ...prev, property_types: prev.property_types.includes(t) ? prev.property_types.filter(x => x !== t) : [...prev.property_types, t]
  }));

  // Equipe oficial — 8 corretores ativos + Janaina (captadora administrativa)
  const realTeamFallback: Broker[] = useMemo(() =>
    WHITE_STONE_BROKERS_TEAM.map((u) => ({
      id: `mafuz-${u.codigo}`,
      broker_name: u.nome,
      broker_email: u.email,
      broker_phone: u.telefone,
      creci: u.creci ?? null,
      status: /desativ/i.test(u.situacao) ? "inactive" : "active",
      performance_score: 0,
      deals_closed: 0,
      leads_assigned: 0,
      created_at: new Date().toISOString(),
    })),
    []);

  const pendingBrokers = brokers.filter(b => b.status === "pending");
  const usingFallback = !loading && brokers.length === 0;
  const displayBrokers = usingFallback ? realTeamFallback : brokers.filter(b => b.status !== "pending");
  const activeBrokers = displayBrokers.filter(b => b.status === "active");
  const totalDeals = displayBrokers.reduce((s, b) => s + (b.deals_closed || 0), 0);
  const avgScore = displayBrokers.length > 0 ? Math.round(displayBrokers.reduce((s, b) => s + (b.performance_score || 0), 0) / displayBrokers.length) : 0;

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total", value: displayBrokers.length, icon: Users2, accent: "text-foreground" },
          { label: "Ativos", value: activeBrokers.length, icon: Star, accent: "text-emerald-500" },
          { label: "Fechamentos", value: totalDeals, icon: TrendingUp, accent: "text-foreground" },
          { label: "Score Médio", value: `${avgScore}%`, icon: Zap, accent: avgScore > 70 ? "text-emerald-500" : "text-amber-500" },
        ].map((kpi) => (
          <motion.div key={kpi.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            className="p-4 rounded-2xl border border-border/40 bg-card/80 backdrop-blur-sm">
            <kpi.icon className="w-4 h-4 text-muted-foreground mb-2" />
            <p className={`text-xl font-display font-bold ${kpi.accent}`}>{kpi.value}</p>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{kpi.label}</p>
          </motion.div>
        ))}
      </div>

      {usingFallback && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-primary/20 bg-primary/[0.04] text-xs text-foreground">
          <Database className="w-3.5 h-3.5 text-primary" />
          <span>Exibindo a equipe oficial da {BRAND_NAME} Imóveis (espelhada da Imoview). Use “Adicionar” para começar a gerenciar pelo painel.</span>
        </div>
      )}

      {/* Solicitações de vínculo pendentes */}
      {pendingBrokers.length > 0 && (
        <div className="p-5 rounded-2xl border border-amber-500/30 bg-amber-500/[0.04]">
          <div className="flex items-center gap-2 mb-3">
            <UserPlus className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-foreground">Solicitações de vínculo</h3>
            <Badge variant="secondary" className="text-[10px]">{pendingBrokers.length}</Badge>
          </div>
          <div className="space-y-2">
            {pendingBrokers.map(broker => (
              <div key={broker.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border/40 bg-card">
                <div className="min-w-0">
                  <p className="font-medium text-foreground text-sm truncate">{broker.broker_name}</p>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground truncate">
                    <Mail className="w-3 h-3 shrink-0" /><span className="truncate">{broker.broker_email}</span>
                    {broker.broker_phone && <><Phone className="w-3 h-3 shrink-0 ml-1" /><span className="tabular-nums">{broker.broker_phone}</span></>}
                  </div>
                  {broker.creci && <p className="text-[10px] text-muted-foreground mt-0.5">CRECI {broker.creci}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button onClick={() => respondToRequest(broker.id, true)} size="sm" className="btn-premium rounded-lg h-8 text-xs">Aprovar</Button>
                  <Button onClick={() => respondToRequest(broker.id, false)} size="sm" variant="outline" className="rounded-lg h-8 text-xs">Recusar</Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold text-foreground">Equipe de Corretores</h2>
        <Button onClick={() => setShowAdd(!showAdd)} className="btn-premium rounded-xl gap-2">
          <UserPlus className="w-4 h-4" /> Adicionar
        </Button>
      </div>

      {/* Add Form */}
      <AnimatePresence>
        {showAdd && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
            className="p-5 rounded-2xl border border-border/40 bg-card overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-medium text-foreground">Novo corretor</h3>
              <button onClick={() => setShowAdd(false)}><X className="w-4 h-4 text-muted-foreground" /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Nome *</Label>
                <Input value={form.broker_name} onChange={e => setForm({ ...form, broker_name: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">E-mail *</Label>
                <Input value={form.broker_email} onChange={e => setForm({ ...form, broker_email: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Telefone</Label>
                <Input value={form.broker_phone} onChange={e => setForm({ ...form, broker_phone: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">CRECI</Label>
                <Input value={form.creci} onChange={e => setForm({ ...form, creci: e.target.value })} className="mt-1 h-10 rounded-xl" />
              </div>
            </div>

            {/* Smart Distribution */}
            <div className="mt-5 p-4 rounded-xl border border-primary/10 bg-primary/[0.02]">
              <div className="flex items-center gap-2 mb-3">
                <Zap className="w-4 h-4 text-primary" />
                <span className="text-xs font-semibold text-foreground">Distribuição Inteligente</span>
                <Badge variant="secondary" className="text-[9px]">Opcional</Badge>
              </div>
              <div className="mb-3">
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 block">
                  <MapPin className="w-3 h-3 inline mr-1" />Regiões
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {REGIONS.map(r => (
                    <button key={r} onClick={() => toggleRegion(r)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${form.regions.includes(r) ? "bg-primary text-primary-foreground" : "bg-secondary/50 text-muted-foreground hover:bg-secondary"}`}>
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 block">
                  <Building2 className="w-3 h-3 inline mr-1" />Especialidade
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {PROPERTY_TYPES.map(t => (
                    <button key={t} onClick={() => toggleType(t)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${form.property_types.includes(t) ? "bg-primary text-primary-foreground" : "bg-secondary/50 text-muted-foreground hover:bg-secondary"}`}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <Button onClick={addBroker} disabled={!form.broker_name || !form.broker_email} className="mt-4 btn-premium rounded-xl">
              Adicionar corretor
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Knowledge Base */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
        className="p-5 rounded-2xl border border-border/40 bg-card">
        <div className="flex items-center gap-2 mb-3">
          <FileText className="w-4 h-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">Base de Conhecimento</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-3">Anexe documentos, treinamentos e materiais para sua equipe.</p>
        <label className="flex items-center gap-2 px-4 py-3 rounded-xl border border-dashed border-border/60 hover:border-primary/30 cursor-pointer transition-colors">
          <Upload className="w-4 h-4 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">Enviar documento (.pdf, .docx, .xlsx)</span>
          <input type="file" className="hidden" accept=".pdf,.docx,.xlsx,.pptx" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file || !user) return;
            const path = `${user.id}/knowledge/${Date.now()}-${file.name}`;
            const { error } = await supabase.storage.from("user-documents").upload(path, file);
            if (error) toast({ title: "Erro", description: error.message, variant: "destructive" });
            else toast({ title: "Documento enviado", description: file.name });
          }} />
        </label>
      </motion.div>

      {/* Broker List */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground text-sm">Carregando...</div>
      ) : displayBrokers.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border/40 rounded-2xl">
          <Users2 className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Nenhum corretor cadastrado ainda.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {displayBrokers.map((broker, i) => {
            const score = broker.performance_score || 0;
            const tier = score >= 85 ? "Elite" : score >= 70 ? "Premium" : score >= 50 ? "Pro" : "Novo";
            const tierColor = score >= 85 ? "text-amber-400" : score >= 70 ? "text-primary" : score >= 50 ? "text-blue-500" : "text-muted-foreground";
            return (
              <motion.div key={broker.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                onClick={() => { if (!usingFallback) setSelectedBroker(broker); }}
                className={`rounded-2xl border border-border/40 bg-card hover:border-primary/20 hover:shadow-md transition-all ${usingFallback ? "" : "cursor-pointer"}`}>
                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center text-sm font-semibold text-foreground shrink-0">
                      {broker.broker_name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-foreground text-sm truncate">{broker.broker_name}</p>
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground truncate">
                        <Mail className="w-3 h-3 shrink-0" /><span className="truncate">{broker.broker_email}</span>
                        {broker.broker_phone && <><Phone className="w-3 h-3 shrink-0 ml-1" /><span className="tabular-nums">{broker.broker_phone}</span></>}
                      </div>
                      {broker.creci && (
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {broker.creci.includes("·") || broker.creci.toLowerCase().startsWith("corretor") || broker.creci.toLowerCase().startsWith("captador")
                            ? broker.creci
                            : `CRECI ${broker.creci}`}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`text-[10px] font-semibold ${tierColor}`}>{tier}</span>
                    <Badge variant={broker.status === "active" ? "default" : "secondary"} className="text-[10px]">
                      {broker.status === "active" ? "Ativo" : "Inativo"}
                    </Badge>
                    <div className="text-right text-xs text-muted-foreground hidden md:block">
                      <p className="font-medium text-foreground">{broker.deals_closed} fechados</p>
                      <p>{broker.leads_assigned} leads</p>
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Broker Detail Panel */}
      <AnimatePresence>
        {selectedBroker && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40" onClick={() => setSelectedBroker(null)} />
            <BrokerDetailPanel
              broker={selectedBroker}
              onClose={() => setSelectedBroker(null)}
              onUpdate={() => { fetchBrokers(); setSelectedBroker(null); }}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AgencyBrokerManagement;
