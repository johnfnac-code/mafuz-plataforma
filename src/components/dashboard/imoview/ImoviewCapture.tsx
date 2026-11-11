import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Camera, MapPin, Award, RefreshCw } from "lucide-react";
import { useImoveisDisponiveisAll } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { RankingTable } from "./shared/RankingTable";
import { MonthlyPerformanceChart } from "./shared/MonthlyPerformanceChart";
import { ExportButton } from "./shared/ExportButton";
import { EmptyState } from "./shared/EmptyState";
import { ImoviewLoadingSkeleton } from "./shared/ImoviewLoadingSkeleton";

const NOW = new Date();
const MONTHS = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

export default function ImoviewCapture() {
  const { data, isLoading, error } = useImoveisDisponiveisAll({});
  const lista = data?.lista ?? [];

  const fotos = useMemo(() => {
    const com = lista.filter((i) => i.comfoto !== false && (i.urlfotoprincipal || (i.fotos?.length ?? 0) > 0)).length;
    return { com, sem: lista.length - com };
  }, [lista]);
  const placas = useMemo(() => {
    let c = 0, s = 0, n = 0;
    lista.forEach((i) => { if (i.placanaoautorizada) n++; else if (i.complaca) c++; else s++; });
    return { c, s, n };
  }, [lista]);
  const exclusividade = useMemo(() => lista.filter((i) => i.exclusividade).length, [lista]);

  const porCaptador = useMemo(() => {
    const m = new Map<string, number>();
    lista.forEach((i) => { const k = i.captador?.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([nome, vol]) => ({ nome, vol })).sort((a, b) => b.vol - a.vol);
  }, [lista]);

  const monthly = useMemo(() => {
    const cap = Array(12).fill(0); const res = Array(12).fill(0);
    const ano = NOW.getFullYear();
    lista.forEach((i) => {
      const raw = i.datacadastro; if (!raw) return;
      const p = raw.split(/[\/\s:]/); if (p.length < 3) return;
      const y = +p[2], m = +p[1] - 1;
      if (y !== ano || m < 0 || m > 11) return;
      cap[m]++;
      if (i.situacao && /desativ|rescind|cancel/i.test(i.situacao)) res[m]++;
    });
    return MONTHS.map((month, i) => ({ month, captados: cap[i], rescindidos: res[i] }));
  }, [lista]);

  if (error) return <Card className="p-6"><EmptyState title="Erro" description={String((error as Error).message)} /></Card>;
  if (isLoading) return <ImoviewLoadingSkeleton kpis={4} charts={3} />;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-display text-xl">Captação</h3>
          <p className="text-sm text-muted-foreground">{formatNumber(lista.length)} imóveis no portfólio · {NOW.getFullYear()}</p>
        </div>
        <ExportButton
          filenamePrefix="imoview-captacao"
          getRows={() => lista.map((i) => ({ codigo: i.codigo, captador: i.captador, exclusividade: i.exclusividade, comfoto: i.comfoto, complaca: i.complaca, datacadastro: i.datacadastro, situacao: i.situacao }))}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total no portfólio" value={formatNumber(lista.length)} icon={RefreshCw} accentVar="--chart-1" />
        <KpiCard label="Com fotos" value={formatNumber(fotos.com)} hint={lista.length ? `${((fotos.com / lista.length) * 100).toFixed(1)}%` : "—"} icon={Camera} accentVar="--chart-5" />
        <KpiCard label="Com placa" value={formatNumber(placas.c)} hint={lista.length ? `${((placas.c / lista.length) * 100).toFixed(1)}%` : "—"} icon={MapPin} accentVar="--chart-2" />
        <KpiCard label="Exclusividade" value={formatNumber(exclusividade)} hint={lista.length ? `${((exclusividade / lista.length) * 100).toFixed(1)}%` : "—"} icon={Award} accentVar="--chart-4" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Cobertura de fotos</h4>
          <DonutChart data={[
            { name: "Com fotos", value: fotos.com, colorVar: "--chart-5" },
            { name: "Sem fotos", value: fotos.sem, colorVar: "--chart-6" },
          ]} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Cobertura de placas</h4>
          <DonutChart data={[
            { name: "Com placa", value: placas.c, colorVar: "--chart-1" },
            { name: "Sem placa", value: placas.s, colorVar: "--chart-3" },
            { name: "Não autorizado", value: placas.n, colorVar: "--chart-6" },
          ]} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Exclusividade</h4>
          <DonutChart data={[
            { name: "Exclusivo", value: exclusividade, colorVar: "--chart-4" },
            { name: "Não exclusivo", value: lista.length - exclusividade, colorVar: "--chart-3" },
          ]} />
        </Card>
      </div>

      <Card className="p-5">
        <h4 className="font-display text-lg mb-4">Captação mensal · {NOW.getFullYear()}</h4>
        <MonthlyPerformanceChart
          data={monthly}
          series={[
            { key: "captados", label: "Captados", colorVar: "--chart-1" },
            { key: "rescindidos", label: "Rescindidos", colorVar: "--chart-6" },
          ]}
        />
      </Card>

      <Card className="p-5">
        <h4 className="font-display text-lg mb-4">Ranking de captadores</h4>
        <RankingTable
          rows={porCaptador}
          columns={[
            { key: "nome", header: "Captador" },
            { key: "vol", header: "Imóveis", align: "right" },
          ]}
          pageSize={10}
        />
      </Card>
    </div>
  );
}
