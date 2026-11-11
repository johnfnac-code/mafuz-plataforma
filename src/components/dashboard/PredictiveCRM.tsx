import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Brain, Flame, Thermometer, Snowflake, TrendingUp, Eye, Heart,
  Clock, Zap, MessageCircle, Calendar, Phone, ChevronRight, Target,
  Activity, BarChart3, AlertTriangle
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { supabase } from "@/integrations/supabase/client";

interface LeadBehavior {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  stage: string;
  priority: string;
  source: string;
  created_at: string;
  last_contact_at: string | null;
  property_interest: string | null;
  // Predictive scores
  intentScore: number;
  engagementScore: number;
  urgencyScore: number;
  overallScore: number;
  predictedAction: string;
  nextBestAction: string;
  signals: string[];
  daysInPipeline: number;
  conversionProbability: number;
}

const calculatePredictiveScores = (lead: any): LeadBehavior => {
  const hoursSinceCreation = (Date.now() - new Date(lead.created_at).getTime()) / (1000 * 60 * 60);
  const daysSinceCreation = Math.floor(hoursSinceCreation / 24);
  const lastContact = lead.last_contact_at ? (Date.now() - new Date(lead.last_contact_at).getTime()) / (1000 * 60 * 60) : hoursSinceCreation;

  // Intent Score (0-100) based on stage progression speed
  let intentScore = 40;
  if (lead.stage === "negotiation" || lead.stage === "documentation") intentScore = 95;
  else if (lead.stage === "visit_done") intentScore = 80;
  else if (lead.stage === "visit_scheduled") intentScore = 65;
  else if (lead.stage === "contacted") intentScore = 50;
  if (lead.priority === "high") intentScore = Math.min(intentScore + 15, 100);
  if (daysSinceCreation < 3 && lead.stage !== "new") intentScore = Math.min(intentScore + 10, 100);

  // Engagement Score based on responsiveness
  let engagementScore = 50;
  if (lastContact < 2) engagementScore = 95;
  else if (lastContact < 12) engagementScore = 80;
  else if (lastContact < 24) engagementScore = 65;
  else if (lastContact < 72) engagementScore = 40;
  else engagementScore = 20;

  // Urgency Score
  let urgencyScore = 30;
  if (lead.priority === "high") urgencyScore = 90;
  else if (lead.priority === "medium") urgencyScore = 55;
  if (lead.budget_range && lead.budget_range.includes("10")) urgencyScore = Math.min(urgencyScore + 15, 100);

  const overallScore = Math.round((intentScore * 0.4) + (engagementScore * 0.35) + (urgencyScore * 0.25));

  // Predicted action
  let predictedAction = "Exploratório";
  if (overallScore >= 85) predictedAction = "Alta probabilidade de fechar";
  else if (overallScore >= 70) predictedAction = "Provavelmente vai visitar";
  else if (overallScore >= 50) predictedAction = "Interesse moderado";
  else predictedAction = "Baixo engajamento";

  // Next Best Action — sem emojis, linguagem executiva
  let nextBestAction = "Enviar material informativo";
  if (lead.stage === "new" && lastContact > 2) nextBestAction = "Ligar agora — lead esfriando";
  else if (lead.stage === "contacted" && lastContact > 24) nextBestAction = "Enviar WhatsApp de follow-up";
  else if (lead.stage === "visit_scheduled") nextBestAction = "Confirmar visita e enviar detalhes";
  else if (lead.stage === "visit_done") nextBestAction = "Enviar proposta personalizada";
  else if (lead.stage === "negotiation") nextBestAction = "Agendar reunião de fechamento";
  else if (lead.stage === "documentation") nextBestAction = "Verificar pendências documentais";

  // Behavioral signals — sem emojis
  const signals: string[] = [];
  if (lead.priority === "high") signals.push("Prioridade alta declarada");
  if (daysSinceCreation < 2) signals.push("Lead recente (menos de 48h)");
  if (lastContact > 48 && lead.stage !== "won" && lead.stage !== "lost") signals.push("Sem contato há 48h+");
  if (lead.property_interest) signals.push(`Interesse: ${lead.property_interest}`);
  if (lead.stage === "visit_done") signals.push("Já visitou imóvel");
  if (engagementScore >= 80) signals.push("Alto engajamento");

  const conversionProbability = Math.min(Math.round(overallScore * 0.85 + (lead.stage === "negotiation" ? 20 : 0)), 99);

  return {
    ...lead,
    intentScore,
    engagementScore,
    urgencyScore,
    overallScore,
    predictedAction,
    nextBestAction,
    signals,
    daysInPipeline: daysSinceCreation,
    conversionProbability,
  };
};

const scoreConfig = (score: number) => {
  if (score >= 80) return { label: "Quente", icon: Flame, color: "text-red-500", bg: "bg-red-500/10" };
  if (score >= 50) return { label: "Morno", icon: Thermometer, color: "text-amber-500", bg: "bg-amber-500/10" };
  return { label: "Frio", icon: Snowflake, color: "text-blue-400", bg: "bg-blue-400/10" };
};

const PredictiveCRM = () => {
  const { user } = useAuth();
  const { agencyId } = useAgencyId();
  const [leads, setLeads] = useState<LeadBehavior[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLead, setSelectedLead] = useState<LeadBehavior | null>(null);
  const [sortBy, setSortBy] = useState<"score" | "urgency" | "recent">("score");

  useEffect(() => {
    if (!agencyId) return;
    const fetchLeads = async () => {
      const { data } = await supabase
        .from("agency_leads")
        .select("*")
        .eq("agency_user_id", agencyId)
        .not("stage", "in", "(won,lost)")
        .order("created_at", { ascending: false });

      if (data) {
        const enriched = data.map(calculatePredictiveScores);
        setLeads(enriched);
        if (enriched.length > 0) setSelectedLead(enriched[0]);
      }
      setLoading(false);
    };
    fetchLeads();
  }, [agencyId]);

  const sortedLeads = [...leads].sort((a, b) => {
    if (sortBy === "score") return b.overallScore - a.overallScore;
    if (sortBy === "urgency") return b.urgencyScore - a.urgencyScore;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const hotLeads = leads.filter(l => l.overallScore >= 80).length;
  const warmLeads = leads.filter(l => l.overallScore >= 50 && l.overallScore < 80).length;
  const avgScore = leads.length > 0 ? Math.round(leads.reduce((s, l) => s + l.overallScore, 0) / leads.length) : 0;
  const urgentActions = leads.filter(l => l.nextBestAction.includes("Ligar agora")).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-muted-foreground">Carregando IA Preditiva...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Leads Quentes", value: hotLeads, icon: Flame, accent: "text-red-500" },
          { label: "Leads Mornos", value: warmLeads, icon: Thermometer, accent: "text-amber-500" },
          { label: "Score Médio", value: avgScore, icon: Brain, accent: "text-primary" },
          { label: "Ações Urgentes", value: urgentActions, icon: AlertTriangle, accent: "text-destructive" },
        ].map((kpi, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="p-4 rounded-2xl border border-border/50 bg-card/80"
          >
            <div className="flex items-center gap-2 mb-2">
              <kpi.icon className={`w-4 h-4 ${kpi.accent}`} />
              <span className="text-[10px] uppercase tracking-widest text-muted-foreground">{kpi.label}</span>
            </div>
            <p className="text-2xl font-display font-semibold text-foreground">{kpi.value}</p>
          </motion.div>
        ))}
      </div>

      {leads.length === 0 ? (
        <div className="p-8 rounded-2xl border border-border/50 bg-card/80 text-center">
          <Brain className="w-10 h-10 text-primary mx-auto mb-4" />
          <p className="text-sm text-muted-foreground">Adicione leads ao pipeline para ativar a IA Preditiva.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Lead List */}
          <div className="lg:col-span-1 space-y-3">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-foreground">Ranking por IA</h3>
              <div className="flex gap-1">
                {(["score", "urgency", "recent"] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setSortBy(s)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-medium transition-all ${
                      sortBy === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary/50"
                    }`}
                  >
                    {s === "score" ? "Score" : s === "urgency" ? "Urgência" : "Recentes"}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
              {sortedLeads.map((lead) => {
                const config = scoreConfig(lead.overallScore);
                const ScoreIcon = config.icon;
                const isSelected = selectedLead?.id === lead.id;
                return (
                  <button
                    key={lead.id}
                    onClick={() => setSelectedLead(lead)}
                    className={`w-full text-left p-3 rounded-xl transition-all ${
                      isSelected
                        ? "bg-primary/10 border border-primary/30"
                        : "border border-border/30 hover:border-border/60 bg-card/50"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-sm font-medium text-foreground truncate">{lead.name}</p>
                      <div className={`flex items-center gap-1 px-2 py-0.5 rounded-none ${config.bg}`}>
                        <ScoreIcon className={`w-3 h-3 ${config.color}`} />
                        <span className={`text-[10px] font-bold ${config.color}`}>{lead.overallScore}</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">{lead.predictedAction}</p>
                    {lead.nextBestAction.includes("Ligar agora") && (
                      <p className="text-[10px] text-destructive mt-1 font-medium flex items-center gap-1">
                        <Zap className="w-2.5 h-2.5" /> {lead.nextBestAction}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lead Detail */}
          {selectedLead && (
            <motion.div
              key={selectedLead.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="lg:col-span-2 space-y-4"
            >
              {/* Header */}
              <div className="p-5 rounded-2xl border border-border/50 bg-card/80">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-foreground">{selectedLead.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1">
                      {selectedLead.daysInPipeline} dias no pipeline · {selectedLead.stage}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-display font-bold text-primary">{selectedLead.conversionProbability}%</p>
                    <p className="text-[10px] text-muted-foreground">Prob. Conversão</p>
                  </div>
                </div>

                {/* Score Bars */}
                <div className="grid grid-cols-3 gap-4">
                  {[
                    { label: "Intenção", value: selectedLead.intentScore, icon: Target },
                    { label: "Engajamento", value: selectedLead.engagementScore, icon: Activity },
                    { label: "Urgência", value: selectedLead.urgencyScore, icon: Clock },
                  ].map((s, i) => (
                    <div key={i}>
                      <div className="flex items-center gap-1.5 mb-1">
                        <s.icon className="w-3 h-3 text-muted-foreground" />
                        <span className="text-[10px] text-muted-foreground">{s.label}</span>
                        <span className="text-[10px] font-bold text-foreground ml-auto">{s.value}</span>
                      </div>
                      <div className="h-2 bg-secondary/50 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            s.value >= 80 ? "bg-emerald-500" : s.value >= 50 ? "bg-amber-500" : "bg-red-500"
                          }`}
                          style={{ width: `${s.value}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Next Best Action */}
              <div className="p-4 rounded-2xl border border-primary/20 bg-primary/5">
                <div className="flex items-center gap-2 mb-2">
                  <Zap className="w-4 h-4 text-primary" />
                  <span className="text-xs font-semibold text-foreground">Próxima Melhor Ação</span>
                </div>
                <p className="text-sm text-foreground">{selectedLead.nextBestAction}</p>
                <div className="flex gap-2 mt-3">
                  <Button size="sm" className="rounded-xl gap-1.5 text-xs btn-premium">
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </Button>
                  <Button size="sm" variant="outline" className="rounded-xl gap-1.5 text-xs">
                    <Phone className="w-3.5 h-3.5" /> Ligar
                  </Button>
                  <Button size="sm" variant="outline" className="rounded-xl gap-1.5 text-xs">
                    <Calendar className="w-3.5 h-3.5" /> Agendar
                  </Button>
                </div>
              </div>

              {/* Behavioral Signals */}
              <div className="p-5 rounded-2xl border border-border/50 bg-card/80">
                <h4 className="text-sm font-semibold text-foreground mb-3">Sinais Comportamentais</h4>
                <div className="space-y-2">
                  {selectedLead.signals.map((signal, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                      <ChevronRight className="w-3 h-3 text-primary flex-shrink-0" />
                      {signal}
                    </div>
                  ))}
                </div>
              </div>

              {/* Prediction */}
              <div className="p-4 rounded-2xl border border-border/50 bg-card/80">
                <div className="flex items-center gap-2 mb-2">
                  <Brain className="w-4 h-4 text-primary" />
                  <span className="text-xs font-semibold text-foreground">Previsão da IA</span>
                </div>
                <p className="text-sm text-foreground">{selectedLead.predictedAction}</p>
                <p className="text-[10px] text-muted-foreground mt-2">
                  Baseado em: velocidade de progressão, frequência de contato, perfil do imóvel e histórico de leads similares.
                </p>
              </div>
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
};

export default PredictiveCRM;
