import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Eye, FileText, Handshake, Camera, MapPin, RefreshCw, Building2, KeyRound } from "lucide-react";
import { useImoviewIndicators, useImoviewUnidades } from "@/integrations/imoview/hooks";
import { formatNumber, formatBRL, parseBRL } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { FunnelChart } from "./shared/FunnelChart";
import { SourceBarChart } from "./shared/SourceBarChart";
import { IndicatorsFilterBar } from "./shared/IndicatorsFilterBar";
import { EmptyState } from "./shared/EmptyState";
import { ExportButton } from "./shared/ExportButton";
import type { IndicatorsFilters, AtendimentoResumo, ImovelResumo } from "@/integrations/imoview/types";

const NOW = new Date();

function bucketUlt(items: AtendimentoResumo[]) {
  let a = 0, b = 0, c = 0; const now = Date.now();
  items.forEach((at) => {
    const raw = at.dataultimainteracao ?? at.ultimainteracao;
    if (!raw) { c += 1; return; }
    const p = raw.split(/[\/\s:]/);
    const dt = p.length >= 3 ? new Date(+p[2], +p[1] - 1, +p[0]) : new Date(raw);
    if (isNaN(dt.getTime())) { c += 1; return; }
    const d = Math.floor((now - dt.getTime()) / 86400000);
    if (d <= 15) a++; else if (d <= 30) b++; else c++;
  });
  return { a, b, c };
}

function topBy<T>(items: T[], key: (i: T) => string | undefined, top = 8) {
  const m = new Map<string, number>();
  items.forEach((i) => { const k = key(i)?.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); });
  return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, top);
}

export default function ImoviewRentIndicators() {
  const [filters, setFilters] = useState<IndicatorsFilters>({
    mes: NOW.getMonth() + 1, ano: NOW.getFullYear(), unidade: "all", apenasFunil: false,
  });
  const unidadesList = useImoviewUnidades();
  const unidadesOpts = useMemo(() => (unidadesList.data?.lista ?? []).map((u) => ({ codigo: u.codigo, nome: u.nome })), [unidadesList.data]);

  const { atendimentos, imoveis, isLoading, error } = useImoviewIndicators("aluguel", filters.mes, filters.ano);
  const allAtend = atendimentos.data?.lista ?? [];
  const allImov = imoveis.data?.lista ?? [];

  const atend = useMemo(() => filters.unidade === "all" ? allAtend : allAtend.filter((a) => !a.unidade || a.unidade === String(filters.unidade)), [allAtend, filters.unidade]);
  const imovs = useMemo(() => filters.unidade === "all" ? allImov : allImov.filter((i) => i.unidade === filters.unidade), [allImov, filters.unidade]);

  const kpis = useMemo(() => {
    const t = atend.length;
    const visitas = atend.filter((a) => /visita/i.test(a.etapa ?? "")).length;
    const propostas = atend.filter((a) => /proposta/i.test(a.etapa ?? "")).length;
    const negocios = atend.filter((a) => /negoci|fechad|locad|alugad/i.test(a.etapa ?? "")).length;
    return { t, visitas, propostas, negocios };
  }, [atend]);

  const ult = useMemo(() => bucketUlt(atend), [atend]);
  const midias = useMemo(() => topBy(atend, (a) => a.midiaorigem, 10), [atend]);

  const ticketMedio = useMemo(() => {
    const valores = imovs.map((i) => parseBRL(i.valor)).filter((n) => n > 0);
    if (!valores.length) return 0;
    return valores.reduce((s, v) => s + v, 0) / valores.length;
  }, [imovs]);

  const situacoes = useMemo(() => topBy(imovs, (i) => i.situacao, 6), [imovs]);

  if (error) return <Card className="p-6"><EmptyState title="Erro ao carregar" description={String((error as Error).message)} /></Card>;

  return (
    <div className="space-y-6">
      <IndicatorsFilterBar value={filters} onChange={setFilters} unidades={unidadesOpts} />

      <div className="flex justify-end">
        <ExportButton
          filenamePrefix="imoview-aluguel"
          getRows={() => atend.map((a) => ({ codigo: a.codigo, etapa: a.etapa, midia: a.midiaorigem, corretor: a.corretor, termometro: a.termometro }))}
          getJson={() => ({ atendimentos: atend, imoveis: imovs, kpis })}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {isLoading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[120px] rounded-xl" />) : (
          <>
            <KpiCard label="Atendimentos" value={formatNumber(kpis.t)} icon={Users} accentVar="--chart-1" />
            <KpiCard label="Visitas" value={formatNumber(kpis.visitas)} hint={kpis.t ? `${((kpis.visitas / kpis.t) * 100).toFixed(2)}%` : "—"} icon={Eye} accentVar="--chart-2" />
            <KpiCard label="Propostas" value={formatNumber(kpis.propostas)} hint={kpis.t ? `${((kpis.propostas / kpis.t) * 100).toFixed(2)}%` : "—"} icon={FileText} accentVar="--chart-5" />
            <KpiCard label="Negócios" value={formatNumber(kpis.negocios)} hint={kpis.t ? `${((kpis.negocios / kpis.t) * 100).toFixed(2)}%` : "—"} icon={Handshake} accentVar="--chart-4" />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <h3 className="font-display text-lg mb-4">Funil de aluguel</h3>
          <FunnelChart
            isLoading={isLoading}
            stages={[
              { name: "Atendimentos", value: kpis.t },
              { name: "Visitas", value: kpis.visitas },
              { name: "Propostas", value: kpis.propostas },
              { name: "Locações", value: kpis.negocios },
            ]}
          />
        </Card>
        <Card className="p-5">
          <h3 className="font-display text-lg mb-4">Última interação</h3>
          <DonutChart isLoading={isLoading} data={[
            { name: "Até 15 dias", value: ult.a, colorVar: "--chart-5" },
            { name: "16 a 30 dias", value: ult.b, colorVar: "--chart-1" },
            { name: "Acima de 31 dias", value: ult.c, colorVar: "--chart-6" },
          ]} />
        </Card>
        <Card className="p-5">
          <h3 className="font-display text-lg mb-4">Situação imóveis</h3>
          <DonutChart isLoading={isLoading} data={situacoes.map((s, i) => ({ name: s.name, value: s.value, colorVar: `--chart-${(i % 8) + 1}` }))} />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <KpiCard label="Imóveis para locação" value={formatNumber(imovs.length)} icon={KeyRound} accentVar="--chart-1" size="lg" />
        <KpiCard label="Ticket médio (mensal)" value={formatBRL(ticketMedio)} icon={Building2} accentVar="--chart-5" size="lg" />
        <Card className="p-5">
          <h3 className="font-display text-base mb-2 flex items-center gap-2"><Camera className="w-4 h-4" /> Estoque</h3>
          <div className="text-sm space-y-1.5">
            <div className="flex justify-between"><span className="text-muted-foreground">Com fotos</span><span className="tabular-nums font-medium">{formatNumber(imovs.filter((i) => i.comfoto !== false).length)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Com placa</span><span className="tabular-nums font-medium">{formatNumber(imovs.filter((i) => i.complaca).length)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Exclusividade</span><span className="tabular-nums font-medium">{formatNumber(imovs.filter((i) => i.exclusividade).length)}</span></div>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="font-display text-lg mb-4">Mídia de origem</h3>
        {midias.length === 0 ? <EmptyState description="Sem dados de mídia." /> : (
          <SourceBarChart data={midias} isLoading={isLoading} colorVar="--chart-2" height={Math.max(220, midias.length * 28)} />
        )}
      </Card>
    </div>
  );
}
