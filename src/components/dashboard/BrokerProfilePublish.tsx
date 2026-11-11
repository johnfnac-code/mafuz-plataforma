import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Globe, Shield, Star, MapPin, Award, Eye, EyeOff, TrendingUp, Users, Calendar, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";

const db = supabase as unknown as SupabaseClient;

interface BrokerMeritScore {
  overallScore: number;
  sales: number;
  appointments: number;
  properties: number;
  growthPoints: number;
}

interface MeritEvent { action: string; points: number; }

const BrokerProfilePublish = () => {
  const { user, profile } = useAuth();
  const [isPublished, setIsPublished] = useState(false);
  const [loading, setLoading] = useState(false);
  const [brokerData, setBrokerData] = useState<{ approval_status: string } | null>(null);
  const [wsi, setWsi] = useState<BrokerMeritScore>({ overallScore: 0, sales: 0, appointments: 0, properties: 0, growthPoints: 0 });

  useEffect(() => {
    if (!user) return;
    const fetchBroker = async () => {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const [brokerResult, meritResult] = await Promise.all([
        supabase.from("broker_profiles").select("approval_status").eq("user_id", user.id).maybeSingle(),
        db.from("broker_merit_events").select("action, points").eq("broker_user_id", user.id).gte("occurred_at", monthStart.toISOString()),
      ]);
      const broker = brokerResult.data as { approval_status: string } | null;
      if (broker) {
        setBrokerData(broker);
        setIsPublished(broker.approval_status === "approved");
      }
      const events = (meritResult.data as MeritEvent[] | null) || [];
      const sales = events.filter((event) => event.action === "sale_confirmed").length;
      const appointments = events.filter((event) => event.action === "appointment_confirmed").length;
      const properties = events.filter((event) => event.action === "property_published").length;
      const growthPoints = events
        .filter((event) => !["sale_confirmed", "appointment_confirmed", "property_published", "admin_adjustment"].includes(event.action))
        .reduce((total, event) => total + event.points, 0);
      const overallScore = Math.round(
        Math.min(sales, 1) * 50 + Math.min(appointments / 4, 1) * 25 +
        Math.min(properties / 3, 1) * 15 + Math.min(growthPoints / 200, 1) * 10,
      );
      setWsi({ overallScore, sales, appointments, properties, growthPoints });
    };
    fetchBroker();
  }, [user]);

  const togglePublish = async () => {
    if (!user || !brokerData) return;
    setLoading(true);
    const newStatus = isPublished ? "pending" : "approved";
    const { error } = await supabase
      .from("broker_profiles")
      .update({ approval_status: newStatus })
      .eq("user_id", user.id);

    if (error) {
      toast.error("Erro ao atualizar perfil");
    } else {
      setIsPublished(!isPublished);
      toast.success(isPublished ? "Perfil ocultado da plataforma" : "Perfil publicado com sucesso!");
    }
    setLoading(false);
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return "text-emerald-500";
    if (score >= 75) return "text-primary";
    if (score >= 60) return "text-amber-500";
    return "text-destructive";
  };

  const getScoreBg = (score: number) => {
    if (score >= 90) return "bg-emerald-500";
    if (score >= 75) return "bg-primary";
    if (score >= 60) return "bg-amber-500";
    return "bg-destructive";
  };

  const wsiMetrics = [
    { label: "Vendas aprovadas", current: wsi.sales, target: 1, weight: "50%", icon: CheckCircle2 },
    { label: "Visitas confirmadas", current: wsi.appointments, target: 4, weight: "25%", icon: Calendar },
    { label: "Imóveis publicados", current: wsi.properties, target: 3, weight: "15%", icon: TrendingUp },
    { label: "Ações de crescimento", current: wsi.growthPoints, target: 200, weight: "10%", icon: Award },
  ].map((metric) => ({ ...metric, value: Math.min(Math.round((metric.current / metric.target) * 100), 100) }));

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      {/* Publish Toggle */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${isPublished ? "bg-emerald-500/10" : "bg-muted"}`}>
              {isPublished ? <Globe className="w-6 h-6 text-emerald-500" /> : <EyeOff className="w-6 h-6 text-muted-foreground" />}
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-foreground">
                {isPublished ? "Perfil Público" : "Perfil Oculto"}
              </h3>
              <p className="text-sm text-muted-foreground">
                {isPublished
                  ? "Seu perfil está visível para todos os usuários da plataforma"
                  : "Ative para aparecer publicamente e receber mais leads"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant={isPublished ? "default" : "secondary"} className="gap-1">
              {isPublished ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              {isPublished ? "Ativo" : "Inativo"}
            </Badge>
            <Switch checked={isPublished} onCheckedChange={togglePublish} disabled={loading} />
          </div>
        </div>
      </div>

      {/* MFI Score Card */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="font-display text-lg font-semibold text-foreground">MFI de Mérito</h3>
            <p className="text-sm text-muted-foreground">Pontuação do ciclo mensal, baseada em resultados registrados na plataforma</p>
          </div>
          <div className="text-center">
            <div className={`w-20 h-20 rounded-full border-4 ${getScoreBg(wsi.overallScore)}/20 border-current flex items-center justify-center ${getScoreColor(wsi.overallScore)}`}>
              <span className="text-2xl font-display font-bold">{wsi.overallScore}</span>
            </div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">Score Geral</p>
          </div>
        </div>

        <div className="space-y-4">
          {wsiMetrics.map((metric, i) => {
            const Icon = metric.icon;
            return (
              <motion.div
                key={metric.label}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="flex items-center gap-3"
              >
                <Icon className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  <span className="text-sm text-foreground flex-1">{metric.label} <span className="text-xs text-muted-foreground">({metric.current}/{metric.target} · peso {metric.weight})</span></span>
                <div className="w-32 h-2 bg-secondary/50 rounded-full overflow-hidden">
                  <motion.div
                    className={`h-full rounded-full ${getScoreBg(metric.value)}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${metric.value}%` }}
                    transition={{ duration: 0.8, delay: 0.2 + i * 0.1 }}
                  />
                </div>
                <span className={`text-sm font-bold w-10 text-right ${getScoreColor(metric.value)}`}>
                  {metric.value}
                </span>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Benefits */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card">
        <h3 className="font-display text-lg font-semibold text-foreground mb-4">Como melhorar seu MFI</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { icon: CheckCircle2, text: "Conclua uma venda e aguarde a aprovação do superadmin", boost: "1.000 pontos" },
              { icon: Calendar, text: "Confirme visitas com a verificação biométrica", boost: "150 pontos por visita" },
              { icon: TrendingUp, text: "Publique imóveis completos com ao menos 8 fotos", boost: "até 165 pontos por imóvel" },
              { icon: Users, text: "Indique corretores que concluam o cadastro", boost: "75 pontos por indicação" },
            ].map((tip, i) => {
            const Icon = tip.icon;
            return (
              <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-secondary/20 border border-border/30">
                <Icon className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs text-foreground">{tip.text}</p>
                  <p className="text-[10px] text-primary font-medium mt-0.5">{tip.boost}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* MFI Benefits per Tier */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card">
        <h3 className="font-display text-lg font-semibold text-foreground mb-4">Benefícios por Faixa de MFI</h3>
        <div className="space-y-3">
          {[
            { range: "90–100", label: "Elite", color: "bg-emerald-500", benefits: "Leads prioritários, raio de atuação ilimitado, destaque na plataforma" },
            { range: "75–89", label: "Premium", color: "bg-primary", benefits: "Leads qualificados, raio expandido de atuação, selo verificado" },
            { range: "60–74", label: "Padrão", color: "bg-amber-500", benefits: "Leads regulares, raio padrão de atuação" },
            { range: "< 60", label: "Em desenvolvimento", color: "bg-muted", benefits: "Leads limitados, sugestões de melhoria ativas" },
          ].map((tier) => (
            <div key={tier.range} className="flex items-start gap-3 p-3 rounded-xl border border-border/30">
              <div className={`w-3 h-3 rounded-full ${tier.color} mt-1 flex-shrink-0`} />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{tier.label}</span>
                  <span className="text-xs text-muted-foreground">({tier.range})</span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">{tier.benefits}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

    </motion.div>
  );
};

export default BrokerProfilePublish;
