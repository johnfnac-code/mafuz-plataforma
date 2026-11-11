import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useImoviewAtendimentosAll } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { FunnelChart } from "./shared/FunnelChart";
import { SourceBarChart } from "./shared/SourceBarChart";
import { DonutChart } from "./shared/DonutChart";
import { RankingTable } from "./shared/RankingTable";
import { ExportButton } from "./shared/ExportButton";
import { EmptyState } from "./shared/EmptyState";
import { IndicatorsFilterBar } from "./shared/IndicatorsFilterBar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { IndicatorsFilters, TipoNegocio } from "@/integrations/imoview/types";
import {
  SALES_INDICATORS, RENT_INDICATORS,
  SALES_WEEKLY, RENT_WEEKLY,
  SALES_INTERACTION, RENT_INTERACTION,
  SALES_STAGES, RENT_STAGES,
  SALES_TEMPERATURE, RENT_TEMPERATURE,
  SALES_ACTIVITIES, RENT_ACTIVITIES,
  SALES_DISCARD, RENT_DISCARD,
  SALES_CHANNEL, RENT_CHANNEL,
  REPORT_PERIOD,
} from "@/integrations/imoview/reportDataset";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

const NOW = new Date();
function lastDay(m: number, y: number) { return new Date(y, m, 0).getDate(); }

interface Props { tipo: TipoNegocio; titulo: string; }

function FunnelView({ tipo, titulo }: Props) {
  const [filters, setFilters] = useState<IndicatorsFilters>({ mes: NOW.getMonth() + 1, ano: NOW.getFullYear(), unidade: "all" });
  const dataInicio = filters.mes && filters.ano ? `01/${String(filters.mes).padStart(2, "0")}/${filters.ano}` : undefined;
  const dataFim = filters.mes && filters.ano ? `${lastDay(filters.mes, filters.ano)}/${String(filters.mes).padStart(2, "0")}/${filters.ano}` : undefined;
  const { data, isLoading, error } = useImoviewAtendimentosAll({ tipo, dataInicio, dataFim });
  const lista = data?.lista ?? [];

  const isSales = tipo === "venda";
  const ind = isSales ? SALES_INDICATORS : RENT_INDICATORS;
  const weekly = isSales ? SALES_WEEKLY : RENT_WEEKLY;
  const interaction = isSales ? SALES_INTERACTION : RENT_INTERACTION;
  const stages = isSales ? SALES_STAGES : RENT_STAGES;
  const temperature = isSales ? SALES_TEMPERATURE : RENT_TEMPERATURE;
  const activities = isSales ? SALES_ACTIVITIES : RENT_ACTIVITIES;
  const discard = isSales ? SALES_DISCARD : RENT_DISCARD;
  const channel = isSales ? SALES_CHANNEL : RENT_CHANNEL;

  const liveByCorretor = useMemo(() => {
    const m = new Map<string, { vol: number; visitas: number; propostas: number; negocios: number }>();
    lista.forEach((a: any) => {
      const k = a.corretor ?? "Sem responsável";
      const cur = m.get(k) ?? { vol: 0, visitas: 0, propostas: 0, negocios: 0 };
      cur.vol++;
      if (/visita/i.test(a.etapa ?? "")) cur.visitas++;
      if (/proposta/i.test(a.etapa ?? "")) cur.propostas++;
      if (/negoci|fechad/i.test(a.etapa ?? "")) cur.negocios++;
      m.set(k, cur);
    });
    return [...m.entries()].map(([nome, v]) => ({ nome, ...v })).sort((a, b) => b.vol - a.vol);
  }, [lista]);

  if (error) return <Card className="p-6"><EmptyState title="Erro" description={String((error as Error).message)} /></Card>;

  const conv1 = ind.atendimentos > 0 ? ((ind.visitas / ind.atendimentos) * 100).toFixed(2) : "0";
  const conv2 = ind.visitas > 0 ? ((ind.propostas / ind.visitas) * 100).toFixed(2) : "0";

  return (
    <div className="space-y-6">
      <IndicatorsFilterBar value={filters} onChange={setFilters} showApenasFunilToggle={false} />

      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h3 className="font-display text-xl">{titulo}</h3>
          <p className="text-xs text-muted-foreground">{REPORT_PERIOD.label} · dados do diagnóstico executivo</p>
        </div>
        <ExportButton
          filenamePrefix={`imoview-funil-${tipo}`}
          getRows={() => weekly}
          getJson={() => ({ indicators: ind, weekly, interaction, stages, temperature, activities, discard, channel })}
        />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Atendimentos" value={formatNumber(ind.atendimentos)} accentVar="--chart-1" />
        <KpiCard label="Visitas" value={formatNumber(ind.visitas)} hint={`Conv. ${conv1}%`} accentVar="--chart-3" />
        <KpiCard label="Propostas" value={formatNumber(ind.propostas)} hint={`${conv2}% de visitas`} accentVar="--chart-5" />
        <KpiCard label="Negócios" value={formatNumber(ind.negocios)} accentVar="--chart-2" />
        <KpiCard label="Descartes" value={formatNumber(ind.descartes)} accentVar="--chart-7" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Atendimentos ativos" value={formatNumber(ind.ativos)} accentVar="--chart-1" />
        <KpiCard label="> 31d sem interação" value={formatNumber(ind.acima31d)} hint={`${((ind.acima31d / ind.ativos) * 100).toFixed(1)}% da base`} accentVar="--chart-5" />
        <KpiCard label="Leads quentes" value={formatNumber(ind.leadsQuentes)} accentVar="--chart-2" />
        <KpiCard label="Leads indefinidos" value={formatNumber(ind.leadsIndefinidos)} accentVar="--chart-7" />
      </div>

      {/* Funil + Distribuição semanal */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Funil consolidado</h4>
          <FunnelChart stages={[
            { name: "Atendimentos", value: ind.atendimentos },
            { name: "Visitas", value: ind.visitas },
            { name: "Propostas", value: ind.propostas },
            { name: "Negócios", value: ind.negocios },
          ]} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Distribuição semanal</h4>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={weekly} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="semana" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid hsl(var(--border))", fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="atendimentos" stroke="hsl(var(--chart-1))" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="visitas" stroke="hsl(var(--chart-3))" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="descartes" stroke="hsl(var(--chart-5))" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Última interação + Temperatura */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-1">Última interação</h4>
          <p className="text-xs text-muted-foreground mb-4">Risco de CRM envelhecido</p>
          <DonutChart data={interaction.map((i) => ({ name: i.faixa, value: i.value }))} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-1">Temperatura dos leads</h4>
          <p className="text-xs text-muted-foreground mb-4">Qualidade da priorização comercial</p>
          <DonutChart data={temperature.map((t) => ({ name: t.tipo, value: t.value }))} />
        </Card>
      </div>

      {/* Etapas de atendimento */}
      <Card className="p-5">
        <h4 className="font-display text-lg mb-4">Etapas de atendimento</h4>
        <SourceBarChart data={stages.map((s) => ({ name: s.etapa, value: s.value }))} colorVar="--chart-2" height={Math.max(220, stages.length * 30)} />
      </Card>

      {/* Atividades + Motivos de descarte */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Atividades programadas</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Atendimentos</TableHead>
                <TableHead className="text-right">Atividades</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activities.map((a) => (
                <TableRow key={a.status}>
                  <TableCell>{a.status}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(a.atendimentos)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(a.atividades)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Motivos de descarte</h4>
          <SourceBarChart data={discard.map((d) => ({ name: d.motivo, value: d.value }))} colorVar="--chart-5" height={Math.max(200, discard.length * 28)} />
        </Card>
      </div>

      {/* Canal de atendimento */}
      <Card className="p-5">
        <h4 className="font-display text-lg mb-4">Canal de atendimento</h4>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {channel.map((c, i) => (
            <div key={c.tipo} className="p-4 rounded-lg border border-border/50 bg-card/50">
              <p className="text-xs text-muted-foreground uppercase tracking-wide">{c.tipo}</p>
              <p className="font-display text-2xl mt-1 tabular-nums">{formatNumber(c.value)}</p>
              <Badge variant="outline" className="mt-2 font-normal">{c.pct.toFixed(2)}%</Badge>
            </div>
          ))}
        </div>
      </Card>

      {/* Performance ao vivo (quando disponível) */}
      {!isLoading && liveByCorretor.length > 0 && (
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Performance por corretor (ao vivo)</h4>
          <RankingTable
            rows={liveByCorretor}
            columns={[
              { key: "nome", header: "Corretor" },
              { key: "vol", header: "Atend.", align: "right" },
              { key: "visitas", header: "Visitas", align: "right" },
              { key: "propostas", header: "Propostas", align: "right" },
              { key: "negocios", header: "Negócios", align: "right" },
            ]}
            pageSize={10}
          />
        </Card>
      )}

      {isLoading && <Skeleton className="h-[200px] rounded-xl" />}
    </div>
  );
}

export function ImoviewSalesFunnel() { return <FunnelView tipo="venda" titulo="Funil de Vendas" />; }
export function ImoviewRentFunnel() { return <FunnelView tipo="aluguel" titulo="Funil de Aluguel" />; }
export default ImoviewSalesFunnel;
