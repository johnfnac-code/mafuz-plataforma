import { useCallback, useEffect, useState } from "react";
import { Award, CalendarDays, Coins, Loader2, RefreshCw, Trophy } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

const db = supabase as unknown as SupabaseClient;

interface MeritCycle {
  id: string;
  starts_on: string;
  ends_on: string;
  status: "open" | "closed";
  closed_at: string | null;
}

interface MeritRanking {
  broker_user_id: string;
  rank_position: number;
  score: number;
  sales_count: number;
  appointments_count: number;
  published_properties_count: number;
  eligible_for_grant: boolean;
}

interface Profile {
  user_id: string;
  full_name: string | null;
  email: string | null;
}

interface MeritSale {
  id: string;
  broker_user_id: string;
  property_id: string;
  amount: number | null;
  sold_at: string;
  submitted_at: string;
}

const formatMonth = (startsOn: string) => new Date(`${startsOn}T12:00:00`).toLocaleDateString("pt-BR", {
  month: "long",
  year: "numeric",
});

const BrokerMeritRanking = () => {
  const { toast } = useToast();
  const [cycles, setCycles] = useState<MeritCycle[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [rankings, setRankings] = useState<MeritRanking[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [pendingSales, setPendingSales] = useState<MeritSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [closing, setClosing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: cycleRows, error: cycleError } = await db
      .from("broker_merit_cycles")
      .select("id, starts_on, ends_on, status, closed_at")
      .order("starts_on", { ascending: false })
      .limit(24);
    if (cycleError) {
      toast({ title: "Não foi possível carregar o ranking", description: cycleError.message, variant: "destructive" });
      setLoading(false);
      return;
    }

    const nextCycles = (cycleRows as MeritCycle[]) || [];
    setCycles(nextCycles);
    const nextCycleId = selectedCycleId && nextCycles.some((cycle) => cycle.id === selectedCycleId)
      ? selectedCycleId
      : nextCycles[0]?.id || "";
    setSelectedCycleId(nextCycleId);

    const { data: saleRows } = await db
      .from("broker_merit_sales")
      .select("id, broker_user_id, property_id, amount, sold_at, submitted_at")
      .eq("status", "pending")
      .order("submitted_at", { ascending: true });
    setPendingSales((saleRows as MeritSale[]) || []);

    if (!nextCycleId) {
      setRankings([]);
      setProfiles({});
      setLoading(false);
      return;
    }

    const { data: rankingRows, error: rankingError } = await db
      .from("broker_merit_rankings")
      .select("broker_user_id, rank_position, score, sales_count, appointments_count, published_properties_count, eligible_for_grant")
      .eq("cycle_id", nextCycleId)
      .order("rank_position");
    if (rankingError) {
      toast({ title: "Não foi possível carregar posições", description: rankingError.message, variant: "destructive" });
      setLoading(false);
      return;
    }

    const nextRankings = (rankingRows as MeritRanking[]) || [];
    setRankings(nextRankings);
    const brokerIds = Array.from(new Set([
      ...nextRankings.map((row) => row.broker_user_id),
      ...((saleRows as MeritSale[]) || []).map((sale) => sale.broker_user_id),
    ]));
    if (brokerIds.length) {
      const { data: profileRows } = await db.from("profiles").select("user_id, full_name, email").in("user_id", brokerIds);
      setProfiles(Object.fromEntries(((profileRows as Profile[]) || []).map((profile) => [profile.user_id, profile])));
    } else {
      setProfiles({});
    }
    setLoading(false);
  }, [selectedCycleId, toast]);

  useEffect(() => { load(); }, [load]);

  const closePreviousMonth = async () => {
    setClosing(true);
    const { error } = await db.rpc("close_broker_merit_cycle");
    setClosing(false);
    if (error) {
      toast({ title: "Não foi possível fechar o ciclo", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Ranking fechado", description: "Os 50 primeiros receberam 400 créditos de mérito, válidos por 30 dias." });
    setSelectedCycleId("");
    await load();
  };

  const reviewSale = async (saleId: string, decision: "approved" | "rejected") => {
    const { error } = await db.rpc("review_broker_merit_sale", { p_sale_id: saleId, p_decision: decision, p_note: null });
    if (error) {
      toast({ title: "Não foi possível revisar a venda", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: decision === "approved" ? "Venda aprovada" : "Venda recusada", description: decision === "approved" ? "1.000 pontos foram registrados para o corretor." : "A venda não gerará pontos." });
    await load();
  };

  const selectedCycle = cycles.find((cycle) => cycle.id === selectedCycleId);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border/50 bg-card p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold flex items-center gap-2"><Trophy className="w-5 h-5 text-primary" /> Ranking de mérito</h2>
          <p className="text-sm text-muted-foreground mt-1">O ranking mensal distribui 400 créditos de mérito aos 50 primeiros corretores.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading || closing} className="gap-2"><RefreshCw className="w-4 h-4" /> Atualizar</Button>
          <Button size="sm" onClick={closePreviousMonth} disabled={closing} className="gap-2">
            {closing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />} Fechar mês anterior
          </Button>
        </div>
      </section>

      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-5">
          <div className="flex items-center gap-2 text-sm font-medium"><CalendarDays className="w-4 h-4 text-muted-foreground" /> Ciclo</div>
          <select value={selectedCycleId} onChange={(event) => setSelectedCycleId(event.target.value)} className="h-10 rounded-xl border border-input bg-background px-3 text-sm" disabled={!cycles.length}>
            {cycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{formatMonth(cycle.starts_on)} · {cycle.status === "closed" ? "fechado" : "aberto"}</option>)}
          </select>
        </div>

        {!cycles.length && !loading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Nenhum ciclo fechado ainda. Feche o mês anterior quando estiver pronto.</p>
        ) : loading ? (
          <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            {selectedCycle && <p className="text-xs text-muted-foreground mb-4">{formatMonth(selectedCycle.starts_on)} · {rankings.length} corretores classificados · desempate por vendas, visitas confirmadas e imóveis publicados.</p>}
            <div className="space-y-2">
              {rankings.map((row) => {
                const profile = profiles[row.broker_user_id];
                return <div key={row.broker_user_id} className="flex items-center gap-3 rounded-xl border border-border/40 px-3 py-3">
                  <span className="w-8 text-center font-display font-semibold text-muted-foreground">{row.rank_position}º</span>
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{profile?.full_name || "Corretor"}</p><p className="text-xs text-muted-foreground truncate">{profile?.email || row.broker_user_id}</p></div>
                  <div className="hidden sm:flex gap-3 text-xs text-muted-foreground"><span>{row.sales_count} vendas</span><span>{row.appointments_count} visitas</span><span>{row.published_properties_count} imóveis</span></div>
                  <span className="text-sm font-semibold tabular-nums">{row.score} pts</span>
                  {row.eligible_for_grant && <Badge className="gap-1"><Coins className="w-3 h-3" /> 400</Badge>}
                </div>;
              })}
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <h3 className="font-display text-lg font-semibold">Vendas aguardando validação</h3>
        <p className="text-sm text-muted-foreground mt-1 mb-4">Apenas vendas aprovadas adicionam 1.000 pontos ao MFI mensal.</p>
        {!pendingSales.length ? <p className="py-4 text-sm text-muted-foreground">Nenhuma venda aguardando análise.</p> : <div className="space-y-2">{pendingSales.map((sale) => {
          const profile = profiles[sale.broker_user_id];
          return <div key={sale.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/40 px-3 py-3">
            <div className="min-w-0 flex-1"><p className="text-sm font-medium">{profile?.full_name || "Corretor"}</p><p className="text-xs text-muted-foreground">Venda em {new Date(`${sale.sold_at}T12:00:00`).toLocaleDateString("pt-BR")}{sale.amount ? ` · ${sale.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}</p></div>
            <Button size="sm" variant="outline" onClick={() => reviewSale(sale.id, "rejected")}>Recusar</Button>
            <Button size="sm" onClick={() => reviewSale(sale.id, "approved")}>Aprovar</Button>
          </div>;
        })}</div>}
      </section>
    </div>
  );
};

export default BrokerMeritRanking;
