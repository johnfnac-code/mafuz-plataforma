import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Building2, Home, Tag, Coins, MapPin, Layers, Briefcase } from "lucide-react";
import {
  useImoveisDisponiveis, useImoveisDisponiveisAll, useImoviewUnidades, useImoviewTiposImovel,
  useImoviewCidades, useImoviewEstados,
} from "@/integrations/imoview/hooks";
import { parseBRL, formatBRL, formatNumber } from "@/integrations/imoview/format";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { BRAND_NAME } from "@/lib/brand";
import { useIsMobile } from "@/hooks/use-mobile";

// Trunca rótulos longos do eixo Y de categorias (usado só no mobile)
const truncTick = (v: unknown) => (typeof v === "string" && v.length > 12 ? v.slice(0, 11) + "…" : String(v ?? ""));

const GOLD = ["#a8a49c", "#a98947", "#e0c997", "#8e6f37", "#f2eadc", "#5d4a26"];

function KPI({ label, value, accent, icon: Icon, hint }: { label: string; value: string; accent?: string; icon: any; hint?: string }) {
  return (
    <Card className="relative overflow-hidden p-5 border-border bg-card">
      <div className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ background: accent ?? "#a8a49c" }} />
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] uppercase tracking-[0.12em] font-semibold text-muted-foreground">{label}</span>
        <Icon className="w-4 h-4 text-muted-foreground" />
      </div>
      <div className="font-display text-3xl tabular-nums text-foreground">{value}</div>
      {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
    </Card>
  );
}

export default function ImoviewOverview() {
  // Eixo Y de categoria come metade do card no mobile — largura reduzida + rótulos truncados
  const isMobile = useIsMobile();
  const all = useImoveisDisponiveisAll();
  const aluguel = useImoveisDisponiveis({ numeroPagina: 1, numeroRegistros: 1, finalidade: 1 });
  const venda = useImoveisDisponiveis({ numeroPagina: 1, numeroRegistros: 1, finalidade: 2 });
  const unidades = useImoviewUnidades();
  const tipos = useImoviewTiposImovel();
  const cidades = useImoviewCidades();
  const estados = useImoviewEstados();

  const sample = all.data?.lista ?? [];
  const ticketMedio = useMemo(() => {
    if (!sample.length) return 0;
    const vals = sample.map(i => parseBRL(i.valor)).filter(v => v > 0);
    if (!vals.length) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }, [sample]);

  const porTipo = useMemo(() => {
    const m = new Map<string, number>();
    sample.forEach(i => { const k = i.tipo ?? "Outro"; m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 10);
  }, [sample]);

  const porUnidade = useMemo(() => {
    const m = new Map<string, number>();
    sample.forEach(i => { const k = i.nomeunidade ?? "Outra"; m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([name, value]) => ({ name, value }));
  }, [sample]);

  const porCidade = useMemo(() => {
    const m = new Map<string, number>();
    sample.forEach(i => { const k = i.cidade ?? "Outra"; m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 10);
  }, [sample]);

  return (
    <div className="space-y-8">
      {/* KPIs principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {all.isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[110px] rounded-xl" />)
        ) : (
          <>
            <KPI label="Imóveis disponíveis" value={formatNumber(all.data?.quantidade ?? 0)} accent="#a8a49c" icon={Building2} hint="catálogo total Imoview" />
            <KPI label="Para aluguel" value={formatNumber(aluguel.data?.quantidade ?? 0)} accent="#2e5cb8" icon={Home} />
            <KPI label="Para venda" value={formatNumber(venda.data?.quantidade ?? 0)} accent="#2e7d4f" icon={Tag} />
            <KPI label="Ticket médio (amostra)" value={ticketMedio ? formatBRL(ticketMedio) : "—"} icon={Coins} hint={`base: ${sample.length} imóveis`} />
          </>
        )}
      </div>

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="font-display text-lg mb-4">Distribuição por tipo</h3>
          {all.isLoading ? <Skeleton className="h-[280px]" /> : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={porTipo} layout="vertical" margin={{ left: 16 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={isMobile ? 90 : 120} tick={{ fontSize: isMobile ? 10 : 12 }} tickFormatter={isMobile ? truncTick : undefined} />
                <Tooltip cursor={{ fill: "#f4f2ec" }} />
                <Bar dataKey="value" fill="#a8a49c" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="font-display text-lg mb-4">Por unidade {BRAND_NAME}</h3>
          {all.isLoading ? <Skeleton className="h-[280px]" /> : (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie data={porUnidade} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={100}>
                  {porUnidade.map((_, i) => <Cell key={i} fill={GOLD[i % GOLD.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h3 className="font-display text-lg mb-4">Cidades cobertas (amostra)</h3>
          {all.isLoading ? <Skeleton className="h-[260px]" /> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={porCidade}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis />
                <Tooltip cursor={{ fill: "#f4f2ec" }} />
                <Bar dataKey="value" fill="#a98947" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* Estrutura operacional */}
      <Card className="p-5">
        <h3 className="font-display text-lg mb-4">Estrutura operacional</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KPI label={`Unidades ${BRAND_NAME}`} value={formatNumber(unidades.data?.quantidade ?? 0)} icon={Briefcase} />
          <KPI label="Tipos de imóveis" value={formatNumber(tipos.data?.quantidade ?? 0)} icon={Layers} />
          <KPI label="Cidades cobertas" value={formatNumber(cidades.data?.quantidade ?? 0)} icon={MapPin} />
          <KPI label="Estados ativos" value={formatNumber(estados.data?.length ?? 0)} icon={MapPin} />
        </div>
      </Card>
    </div>
  );
}
