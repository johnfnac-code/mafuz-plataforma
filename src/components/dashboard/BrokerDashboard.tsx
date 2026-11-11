// Painel do corretor — mesma anatomia do Painel de Controle da imobiliária
// (barra de status ao vivo → faixa de KPIs → gráficos → funil), porém com os
// números DO CORRETOR: os leads que são dele, as visitas atribuídas a ele, os
// imóveis que ele captou e o MFI de mérito do ciclo.
//
// O que havia aqui antes era maquete: MOCK_CAMPAIGNS vazio, séries cravadas em
// zero e sub-abas (Meu Perfil, Campanhas, Automações, Base de Conhecimento) que
// não persistiam nada. "Meu Perfil" virou uma seção de Configurações, "Match de
// Imóveis" virou aba própria na sidebar, e o resto saiu.
import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { RefreshCw, Target, CalendarCheck, Building2, Award, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiCard } from "@/components/dashboard/imoview/shared/KpiCard";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { usePipelineStages } from "@/hooks/usePipelineStages";
import { stageColor } from "@/lib/pipelineStages";

// broker_merit_events ainda não está nos types gerados (types.ts é UTF-16).
const db = supabase as unknown as SupabaseClient;

const WINDOW_DAYS = 30;

interface LeadRow { id: string; stage: string; created_at: string }
interface AppointmentRow { id: string; status: string; scheduled_date: string; created_at: string }
interface MeritEvent { action: string; points: number }

interface BrokerMetrics {
  leads: LeadRow[];
  appointments: AppointmentRow[];
  properties: number;
  publishedProperties: number;
  merit: { score: number; sales: number; appointments: number; properties: number; growth: number };
  agencyId: string | null;
}

const EMPTY: BrokerMetrics = {
  leads: [], appointments: [], properties: 0, publishedProperties: 0,
  merit: { score: 0, sales: 0, appointments: 0, properties: 0, growth: 0 },
  agencyId: null,
};

/** Início do dia local, N dias atrás. Base das janelas de 30 dias. */
const daysAgo = (n: number) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
};

/** "YYYY-MM-DD" no fuso local — casa com o formato de appointments.scheduled_date. */
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const BrokerDashboard = () => {
  const { user } = useAuth();
  const [data, setData] = useState<BrokerMetrics>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const { stages } = usePipelineStages(data.agencyId);

  const fetchAll = useCallback(async () => {
    if (!user) return;
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    // Vínculos com agências: é por eles que o lead atribuído chega ao corretor.
    const { data: brokerRecs } = await supabase
      .from("agency_brokers")
      .select("id, agency_user_id")
      .eq("broker_user_id", user.id)
      .eq("status", "active");

    const recordIds = (brokerRecs || []).map((b) => b.id);
    const agencyId = brokerRecs?.[0]?.agency_user_id ?? null;

    // Mesmo critério do BrokerPipeline: lead por vínculo com a agência OU
    // escolhido na vitrine do imóvel. O autônomo só tem o segundo caminho.
    const orFilter = [
      recordIds.length > 0 ? `assigned_broker_id.in.(${recordIds.join(",")})` : null,
      `vitrine_broker_user_id.eq.${user.id}`,
    ].filter(Boolean).join(",");

    const [leadsRes, apptRes, propsRes, meritRes] = await Promise.all([
      supabase.from("agency_leads").select("id, stage, created_at").or(orFilter),
      supabase.from("appointments").select("id, status, scheduled_date, created_at").eq("broker_id", user.id),
      supabase.from("properties").select("id, status").eq("user_id", user.id),
      db.from("broker_merit_events")
        .select("action, points")
        .eq("broker_user_id", user.id)
        .gte("occurred_at", monthStart.toISOString()),
    ]);

    // MFI de mérito — mesma fórmula do card que vivia em "Meu Perfil".
    const events = (meritRes.data as MeritEvent[] | null) || [];
    const sales = events.filter((e) => e.action === "sale_confirmed").length;
    const confirmedVisits = events.filter((e) => e.action === "appointment_confirmed").length;
    const publishedByMerit = events.filter((e) => e.action === "property_published").length;
    const growth = events
      .filter((e) => !["sale_confirmed", "appointment_confirmed", "property_published", "admin_adjustment"].includes(e.action))
      .reduce((total, e) => total + e.points, 0);
    const score = Math.round(
      Math.min(sales, 1) * 50 +
      Math.min(confirmedVisits / 4, 1) * 25 +
      Math.min(publishedByMerit / 3, 1) * 15 +
      Math.min(growth / 200, 1) * 10,
    );

    const properties = (propsRes.data as { id: string; status: string }[] | null) || [];

    setData({
      // Todos os leads (não só os 30 dias): o funil mostra a carteira inteira,
      // e a série do gráfico recorta a janela por conta própria.
      leads: (leadsRes.data as LeadRow[] | null) || [],
      appointments: (apptRes.data as AppointmentRow[] | null) || [],
      properties: properties.length,
      publishedProperties: properties.filter((p) => p.status === "available" || p.status === "active").length,
      merit: { score, sales, appointments: confirmedVisits, properties: publishedByMerit, growth },
      agencyId,
    });
    setLoading(false);
  }, [user]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime nas duas fontes que mudam sozinhas enquanto o painel está aberto.
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`broker_overview_${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "agency_leads" }, () => fetchAll())
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, fetchAll]);

  const refresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  // Hoje + os 29 dias anteriores = 30 dias corridos, igual aos buckets do gráfico.
  const windowStart = useMemo(() => daysAgo(WINDOW_DAYS - 1), []);

  const recentLeads = data.leads.filter((l) => new Date(l.created_at) >= windowStart);
  const activeAppointments = useMemo(
    () => data.appointments.filter((a) => a.status !== "cancelled"),
    [data.appointments],
  );
  const upcomingVisits = activeAppointments.filter(
    (a) => new Date(`${a.scheduled_date}T23:59:59`) >= new Date(),
  );
  const confirmedVisits = activeAppointments.filter((a) => a.status === "confirmed" || a.status === "completed");

  /** Série diária: quando o lead chegou x quando a visita foi agendada. */
  const series = useMemo(() => {
    const buckets = new Map<string, { d: string; leads: number; visitas: number }>();
    for (let i = WINDOW_DAYS - 1; i >= 0; i--) {
      const date = daysAgo(i);
      buckets.set(dayKey(date), {
        d: `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`,
        leads: 0,
        visitas: 0,
      });
    }
    data.leads.forEach((l) => {
      const bucket = buckets.get(dayKey(new Date(l.created_at)));
      if (bucket) bucket.leads += 1;
    });
    activeAppointments.forEach((a) => {
      const bucket = buckets.get(dayKey(new Date(a.created_at)));
      if (bucket) bucket.visitas += 1;
    });
    return Array.from(buckets.values());
  }, [data.leads, activeAppointments]);

  /** Funil pelas etapas reais da agência (ou o padrão, para o autônomo). */
  const funnel = useMemo(() => {
    const counts = new Map<string, number>();
    data.leads.forEach((l) => counts.set(l.stage, (counts.get(l.stage) ?? 0) + 1));
    const total = data.leads.length;
    return stages.map((s) => {
      const value = counts.get(s.key) ?? 0;
      return { ...s, value, pct: total > 0 ? Math.round((value / total) * 100) : 0 };
    });
  }, [data.leads, stages]);

  const wonStage = stages.find((s) => s.is_won);
  const wonCount = wonStage ? funnel.find((f) => f.key === wonStage.key)?.value ?? 0 : 0;
  const conversion = data.leads.length > 0 ? Math.round((wonCount / data.leads.length) * 100) : 0;

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-20 w-full rounded-3xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
        </div>
        <Skeleton className="h-[320px] w-full rounded-3xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Verificação de identidade — fora de qualquer seção de propósito:
          enquanto pendente, ela bloqueia agendamentos e confirmação de visitas. */}

      {/* Barra de status — mesma linguagem do Painel de Controle da imobiliária. */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          Seus números em tempo real · últimos {WINDOW_DAYS} dias
        </p>
        <div className="flex items-center gap-3 flex-wrap">
          <Badge variant="outline" className="gap-1.5 border-[#2e7d4f]/40 text-[#2e7d4f]">
            <span className={`w-1.5 h-1.5 rounded-full bg-[#2e7d4f] ${refreshing ? "animate-pulse" : ""}`} />
            {refreshing ? "atualizando" : "ao vivo"}
          </Badge>
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} /> Atualizar
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Leads recebidos"
          value={data.leads.length}
          hint={`${recentLeads.length} nos últimos ${WINDOW_DAYS} dias`}
          icon={Target}
          accentVar="--chart-1"
        />
        <KpiCard
          label="Visitas agendadas"
          value={activeAppointments.length}
          hint={`${upcomingVisits.length} futura(s) · ${confirmedVisits.length} confirmada(s)`}
          icon={CalendarCheck}
          accentVar="--chart-5"
        />
        <KpiCard
          label="Imóveis captados"
          value={data.properties}
          hint={`${data.publishedProperties} disponível(is) na plataforma`}
          icon={Building2}
          accentVar="--chart-2"
        />
        <KpiCard
          label="Visitas confirmadas"
          value={confirmedVisits.length}
          hint="prontas para acontecer"
          icon={Award}
          accentVar="--chart-8"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Performance */}
        <motion.div
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-2"
        >
          <Card className="p-5 md:p-6 h-full">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="font-display text-base font-semibold text-foreground">
                  Performance · Últimos {WINDOW_DAYS} dias
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Leads recebidos vs. novos agendamentos</p>
              </div>
              <Badge variant="outline" className="text-[10px] gap-1">
                <TrendingUp className="w-3 h-3" /> {recentLeads.length} leads
              </Badge>
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={series} margin={{ left: -20, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="brokerLeadsG" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="brokerVisitsG" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--chart-5))" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="hsl(var(--chart-5))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="d" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval={4} />
                <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }} />
                <Area type="monotone" name="Leads" dataKey="leads" stroke="hsl(var(--chart-1))" strokeWidth={2} fill="url(#brokerLeadsG)" />
                <Area type="monotone" name="Novos agendamentos" dataKey="visitas" stroke="hsl(var(--chart-5))" strokeWidth={1.5} fill="url(#brokerVisitsG)" />
              </AreaChart>
            </ResponsiveContainer>
          </Card>
        </motion.div>

        {/* Funil */}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
          <Card className="p-5 md:p-6 h-full">
            <h3 className="font-display text-base font-semibold text-foreground mb-1">Funil de Conversão</h3>
            <p className="text-xs text-muted-foreground mb-5">
              Taxa global: <span className="text-foreground font-semibold">{conversion}%</span>
            </p>
            {data.leads.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum lead atribuído a você ainda. Assim que a imobiliária encaminhar um lead — ou
                alguém escolher você na vitrine de um imóvel — o funil começa a preencher aqui.
              </p>
            ) : (
              <div className="space-y-3">
                {funnel.map((s, i) => (
                  <div key={s.key}>
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="text-foreground truncate">{s.label}</span>
                      <span className="text-muted-foreground tabular-nums shrink-0">{s.value}</span>
                    </div>
                    <div className="h-2 bg-secondary/50 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }} animate={{ width: `${s.pct}%` }}
                        transition={{ delay: 0.1 + i * 0.05, duration: 0.5 }}
                        className={`h-full rounded-full ${stageColor(s.color).dot}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </motion.div>
      </div>

      {/* A composição do MFI (vendas / visitas / imóveis / crescimento) NÃO se
          repete aqui: ela mora em Configurações → "Perfil público e mérito",
          junto do interruptor de publicação. Aqui fica só o número. */}
    </div>
  );
};

export default BrokerDashboard;
