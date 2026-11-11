import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Eye, FileText, Handshake, Camera, MapPin, RefreshCw, Building2 } from "lucide-react";
import { useImoviewIndicators, useImoviewUnidades } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { FunnelChart } from "./shared/FunnelChart";
import { SourceBarChart } from "./shared/SourceBarChart";
import { MonthlyPerformanceChart } from "./shared/MonthlyPerformanceChart";
import { IndicatorsFilterBar } from "./shared/IndicatorsFilterBar";
import { EmptyState } from "./shared/EmptyState";
import type { IndicatorsFilters, AtendimentoResumo, ImovelResumo } from "@/integrations/imoview/types";

const NOW = new Date();
const MONTHS_SHORT = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

function bucketUltimaInteracao(atendimentos: AtendimentoResumo[]) {
  let a = 0, b = 0, c = 0;
  const now = Date.now();
  atendimentos.forEach((at) => {
    const raw = at.dataultimainteracao ?? at.ultimainteracao;
    if (!raw) { c += 1; return; }
    // Imoview costuma usar "dd/MM/yyyy HH:mm" — tentamos parsear
    const parts = raw.split(/[\/\s:]/);
    const dt = parts.length >= 3
      ? new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]))
      : new Date(raw);
    if (isNaN(dt.getTime())) { c += 1; return; }
    const days = Math.floor((now - dt.getTime()) / 86400000);
    if (days <= 15) a += 1;
    else if (days <= 30) b += 1;
    else c += 1;
  });
  return { a, b, c };
}

function bucketAtualizacao(imoveis: ImovelResumo[]) {
  let a = 0, b = 0, c = 0;
  const now = Date.now();
  imoveis.forEach((im) => {
    const raw = im.dataultimaatualizacao;
    if (!raw) { c += 1; return; }
    const parts = raw.split(/[\/\s:]/);
    const dt = parts.length >= 3
      ? new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]))
      : new Date(raw);
    if (isNaN(dt.getTime())) { c += 1; return; }
    const days = Math.floor((now - dt.getTime()) / 86400000);
    if (days <= 45) a += 1;
    else if (days <= 90) b += 1;
    else c += 1;
  });
  return { a, b, c };
}

function countByKey<T>(items: T[], get: (i: T) => string | undefined, top = 8) {
  const m = new Map<string, number>();
  items.forEach((i) => {
    const k = get(i)?.trim();
    if (!k) return;
    m.set(k, (m.get(k) ?? 0) + 1);
  });
  return [...m.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, top);
}

function monthlyCapture(imoveis: ImovelResumo[], year: number) {
  const captured = Array(12).fill(0);
  const rescinded = Array(12).fill(0);
  imoveis.forEach((im) => {
    const raw = im.datacadastro;
    if (!raw) return;
    const parts = raw.split(/[\/\s:]/);
    if (parts.length < 3) return;
    const y = Number(parts[2]);
    const m = Number(parts[1]) - 1;
    if (y !== year || m < 0 || m > 11) return;
    captured[m] += 1;
    if (im.situacao && /desativ|rescind|cancel/i.test(im.situacao)) rescinded[m] += 1;
  });
  return MONTHS_SHORT.map((month, i) => ({ month, captados: captured[i], rescindidos: rescinded[i] }));
}

export default function ImoviewSalesIndicators() {
  const [filters, setFilters] = useState<IndicatorsFilters>({
    mes: NOW.getMonth() + 1,
    ano: NOW.getFullYear(),
    unidade: "all",
    apenasFunil: false,
  });

  const unidadesList = useImoviewUnidades();
  const unidadesOpts = useMemo(() => (unidadesList.data?.lista ?? []).map((u) => ({ codigo: u.codigo, nome: u.nome })), [unidadesList.data]);

  const { atendimentos, imoveis, isLoading, error } = useImoviewIndicators("venda", filters.mes, filters.ano);

  const allAtend = atendimentos.data?.lista ?? [];
  const allImoveis = imoveis.data?.lista ?? [];

  // Filtro client-side por unidade quando aplicável
  const atendFiltered = useMemo(() => {
    if (filters.unidade === "all") return allAtend;
    return allAtend.filter((a) => !a.unidade || a.unidade === String(filters.unidade));
  }, [allAtend, filters.unidade]);

  const imoveisFiltered = useMemo(() => {
    if (filters.unidade === "all") return allImoveis;
    return allImoveis.filter((i) => i.unidade === filters.unidade);
  }, [allImoveis, filters.unidade]);

  // KPIs do funil
  const kpis = useMemo(() => {
    const atendimentos = atendFiltered.length;
    const ativos = atendFiltered.filter((a) => a.ativo ?? a.ehativo ?? true).length;
    const visitas = atendFiltered.filter((a) => /visita/i.test(a.etapa ?? "")).length;
    const propostas = atendFiltered.filter((a) => /proposta/i.test(a.etapa ?? "")).length;
    const negocios = atendFiltered.filter((a) => /negoci|fechad|concluid/i.test(a.etapa ?? "")).length;
    return { atendimentos, ativos, visitas, propostas, negocios };
  }, [atendFiltered]);

  const ultInteracao = useMemo(() => bucketUltimaInteracao(atendFiltered), [atendFiltered]);
  const atualizacao = useMemo(() => bucketAtualizacao(imoveisFiltered), [imoveisFiltered]);

  const termometro = useMemo(() => {
    const t = { Indefinido: 0, Frio: 0, Morno: 0, Quente: 0 };
    atendFiltered.forEach((a) => {
      const k = (a.termometro ?? "Indefinido") as keyof typeof t;
      t[k] = (t[k] ?? 0) + 1;
    });
    return t;
  }, [atendFiltered]);

  const midias = useMemo(() => countByKey(atendFiltered, (a) => a.midiaorigem, 10), [atendFiltered]);
  const monthly = useMemo(() => monthlyCapture(imoveisFiltered, filters.ano ?? NOW.getFullYear()), [imoveisFiltered, filters.ano]);

  const fotos = useMemo(() => {
    const com = imoveisFiltered.filter((i) => i.comfoto !== false && (i.urlfotoprincipal || i.urlFotoPrincipal || (i.fotos?.length ?? 0) > 0)).length;
    return { com, sem: imoveisFiltered.length - com };
  }, [imoveisFiltered]);

  const placas = useMemo(() => {
    let com = 0, sem = 0, naoAut = 0;
    imoveisFiltered.forEach((i) => {
      if (i.placanaoautorizada) naoAut += 1;
      else if (i.complaca) com += 1;
      else sem += 1;
    });
    return { com, sem, naoAut };
  }, [imoveisFiltered]);

  if (error) {
    return (
      <Card className="p-6">
        <EmptyState title="Não foi possível carregar os indicadores" description={String((error as Error).message)} />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <IndicatorsFilterBar
        value={filters}
        onChange={setFilters}
        unidades={unidadesOpts}
      />

      {/* KPI Cards do Funil */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[120px] rounded-xl" />)
        ) : (
          <>
            <KpiCard label="Atendimentos" value={formatNumber(kpis.atendimentos)} hint={`ativos: ${formatNumber(kpis.ativos)}`} icon={Users} accentVar="--chart-1" />
            <KpiCard label="Visitas" value={formatNumber(kpis.visitas)} hint={kpis.atendimentos ? `taxa: ${((kpis.visitas / kpis.atendimentos) * 100).toFixed(2)}%` : "—"} icon={Eye} accentVar="--chart-2" />
            <KpiCard label="Propostas" value={formatNumber(kpis.propostas)} hint={kpis.atendimentos ? `taxa: ${((kpis.propostas / kpis.atendimentos) * 100).toFixed(2)}%` : "—"} icon={FileText} accentVar="--chart-5" />
            <KpiCard label="Negócios" value={formatNumber(kpis.negocios)} hint={kpis.atendimentos ? `conversão: ${((kpis.negocios / kpis.atendimentos) * 100).toFixed(2)}%` : "—"} icon={Handshake} accentVar="--chart-4" />
          </>
        )}
      </div>

      {/* Funil Visual + Donuts auxiliares */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-1">
          <h3 className="font-display text-lg mb-4">Funil de vendas</h3>
          <FunnelChart
            isLoading={isLoading}
            stages={[
              { name: "Atendimentos", value: kpis.atendimentos },
              { name: "Visitas", value: kpis.visitas },
              { name: "Propostas", value: kpis.propostas },
              { name: "Negócios", value: kpis.negocios },
            ]}
          />
        </Card>

        <Card className="p-5">
          <h3 className="font-display text-lg mb-4">Última interação <span className="text-xs font-sans text-muted-foreground">(atend. ativos)</span></h3>
          <DonutChart
            isLoading={isLoading}
            data={[
              { name: "Até 15 dias", value: ultInteracao.a, colorVar: "--chart-5" },
              { name: "16 a 30 dias", value: ultInteracao.b, colorVar: "--chart-1" },
              { name: "Acima de 31 dias", value: ultInteracao.c, colorVar: "--chart-6" },
            ]}
          />
        </Card>

        <Card className="p-5">
          <h3 className="font-display text-lg mb-4">Termômetro</h3>
          <DonutChart
            isLoading={isLoading}
            data={[
              { name: "Indefinido", value: termometro.Indefinido, colorVar: "--chart-3" },
              { name: "Frio", value: termometro.Frio, colorVar: "--chart-7" },
              { name: "Morno", value: termometro.Morno, colorVar: "--chart-1" },
              { name: "Quente", value: termometro.Quente, colorVar: "--chart-6" },
            ]}
          />
        </Card>
      </div>

      {/* Estoque Imóveis */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <KpiCard label="Imóveis disponíveis" value={formatNumber(imoveisFiltered.length)} icon={Building2} accentVar="--chart-1" size="lg" />
        <Card className="p-5">
          <h3 className="font-display text-base mb-2 flex items-center gap-2"><Camera className="w-4 h-4" /> Imóveis · Fotos</h3>
          <div className="text-sm space-y-1.5">
            <div className="flex justify-between"><span className="text-muted-foreground">Com fotos</span><span className="tabular-nums font-medium">{formatNumber(fotos.com)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Sem fotos</span><span className="tabular-nums font-medium">{formatNumber(fotos.sem)}</span></div>
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="font-display text-base mb-2 flex items-center gap-2"><MapPin className="w-4 h-4" /> Imóveis · Placas</h3>
          <div className="text-sm space-y-1.5">
            <div className="flex justify-between"><span className="text-muted-foreground">Com placa</span><span className="tabular-nums font-medium">{formatNumber(placas.com)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Sem placa</span><span className="tabular-nums font-medium">{formatNumber(placas.sem)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Não autorizado</span><span className="tabular-nums font-medium">{formatNumber(placas.naoAut)}</span></div>
          </div>
        </Card>
      </div>

      {/* Mídia de Origem + Atualização */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2">
          <h3 className="font-display text-lg mb-4">Mídia de origem <span className="text-xs font-sans text-muted-foreground">(atendimentos ativos)</span></h3>
          {midias.length === 0 ? <EmptyState description="Sem dados de mídia neste período." /> : (
            <SourceBarChart data={midias} isLoading={isLoading} colorVar="--chart-2" height={Math.max(220, midias.length * 28)} />
          )}
        </Card>

        <Card className="p-5">
          <h3 className="font-display text-lg mb-4 flex items-center gap-2"><RefreshCw className="w-4 h-4" /> Atualização imóveis</h3>
          <DonutChart
            isLoading={isLoading}
            data={[
              { name: "Até 45 dias", value: atualizacao.a, colorVar: "--chart-5" },
              { name: "46 a 90 dias", value: atualizacao.b, colorVar: "--chart-1" },
              { name: "Acima de 91 dias", value: atualizacao.c, colorVar: "--chart-6" },
            ]}
          />
        </Card>
      </div>

      {/* Desempenho captação */}
      <Card className="p-5">
        <h3 className="font-display text-lg mb-4">Desempenho captação · {filters.ano}</h3>
        <MonthlyPerformanceChart
          isLoading={isLoading}
          data={monthly}
          series={[
            { key: "captados", label: "Imóveis captados", colorVar: "--chart-1" },
            { key: "rescindidos", label: "Imóveis rescindidos", colorVar: "--chart-6" },
          ]}
        />
      </Card>
    </div>
  );
}
