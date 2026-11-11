import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Building2, Sparkles, TrendingUp, Database } from "lucide-react";
import { useImoveisDisponiveisAll } from "@/integrations/imoview/hooks";
import { formatNumber, formatBRL, parseBRL } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { SourceBarChart } from "./shared/SourceBarChart";
import { RankingTable } from "./shared/RankingTable";
import { ExportButton } from "./shared/ExportButton";
import { ImoviewLoadingSkeleton } from "./shared/ImoviewLoadingSkeleton";
import {
  LAUNCH_INDICATORS, LAUNCH_TYPES, LAUNCH_CITIES, LAUNCH_UPDATE,
} from "@/integrations/imoview/reportDataset";

/** Lançamentos = imóveis cuja destinação contém "lançamento" ou cujo tipo indica empreendimento novo. */
export default function ImoviewLaunchIndicators() {
  const { data, isLoading, error } = useImoveisDisponiveisAll({});

  const lancamentos = useMemo(() => {
    const lista = data?.lista ?? [];
    return lista.filter((i) => /lancament|lançament|construç|planta|breve/i.test(`${i.destinacao ?? ""} ${i.situacao ?? ""} ${i.tipo ?? ""}`));
  }, [data]);

  const vgv = useMemo(() => lancamentos.reduce((s, i) => s + parseBRL(i.valor), 0), [lancamentos]);
  const ticket = lancamentos.length ? vgv / lancamentos.length : 0;

  const porTipo = useMemo(() => {
    const m = new Map<string, number>();
    lancamentos.forEach((i) => { const k = i.tipo?.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([name, value], idx) => ({ name, value, colorVar: `--chart-${(idx % 8) + 1}` }));
  }, [lancamentos]);

  const porBairro = useMemo(() => {
    const m = new Map<string, number>();
    lancamentos.forEach((i) => { const k = i.bairro?.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 10);
  }, [lancamentos]);

  if (isLoading) return <ImoviewLoadingSkeleton kpis={4} charts={2} />;

  // Sem retorno da API → fallback consolidado oficial (Abr/2026)
  const useFallback = lancamentos.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-display text-xl">Indicadores · Lançamentos</h3>
          <p className="text-sm text-muted-foreground">Empreendimentos em construção, planta ou pré-lançamento</p>
        </div>
        <ExportButton
          filenamePrefix="imoview-lancamentos"
          getRows={() => useFallback
            ? LAUNCH_TYPES.map((t) => ({ tipo: t.tipo, volume: t.volume, valor: t.valor }))
            : lancamentos.map((i) => ({ codigo: i.codigo, titulo: i.titulo, tipo: i.tipo, bairro: i.bairro, cidade: i.cidade, valor: i.valor, situacao: i.situacao }))}
        />
      </div>

      {useFallback && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-primary/20 bg-primary/[0.04] text-xs">
          <Database className="w-3.5 h-3.5 text-primary" />
          <span>
            {error
              ? "API Imoview indisponível. Mostrando dados oficiais do Relatório Executivo — Abr/2026."
              : "Exibindo consolidado oficial dos empreendimentos (Abr/2026)."}
          </span>
        </div>
      )}

      {useFallback ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Empreendimentos" value={formatNumber(LAUNCH_INDICATORS.empreendimentos)} icon={Sparkles} accentVar="--chart-5" size="lg" />
            <KpiCard label="Unidades" value={formatNumber(LAUNCH_INDICATORS.unidades)} icon={Building2} accentVar="--chart-3" size="lg" />
            <KpiCard label="VGV agregado" value={formatBRL(LAUNCH_INDICATORS.vgv)} icon={TrendingUp} accentVar="--chart-1" size="lg" />
            <KpiCard label="Ticket médio" value={formatBRL(LAUNCH_INDICATORS.ticketMedio)} icon={Building2} accentVar="--chart-2" size="lg" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5">
              <h3 className="font-display text-lg mb-4">Tipos × VGV</h3>
              <RankingTable
                rows={LAUNCH_TYPES as any}
                columns={[
                  { key: "tipo", header: "Tipo" },
                  { key: "volume", header: "Unidades", align: "right", render: (r: any) => formatNumber(r.volume) },
                  { key: "valor", header: "VGV", align: "right", render: (r: any) => formatBRL(r.valor) },
                ]}
                pageSize={10}
              />
            </Card>
            <Card className="p-5">
              <h3 className="font-display text-lg mb-4">Cidades</h3>
              <DonutChart data={LAUNCH_CITIES.map((c, i) => ({ name: c.cidade, value: c.value, colorVar: `--chart-${(i % 8) + 1}` }))} />
            </Card>
            <Card className="p-5">
              <h3 className="font-display text-lg mb-4">Atualização do cadastro</h3>
              <DonutChart data={LAUNCH_UPDATE.map((u, i) => ({ name: u.faixa, value: u.value, colorVar: `--chart-${(i % 8) + 1}` }))} />
            </Card>
            <Card className="p-5">
              <h3 className="font-display text-lg mb-4">Estrutura</h3>
              <div className="space-y-3 text-sm">
                <Row label="Verticais" value={LAUNCH_INDICATORS.verticais} />
                <Row label="Horizontais" value={LAUNCH_INDICATORS.horizontais} />
                <Row label="Com fotos" value={LAUNCH_INDICATORS.comFotos} />
                <Row label="Sem fotos" value={LAUNCH_INDICATORS.semFotos} />
                <Row label="Com exclusividade" value={LAUNCH_INDICATORS.comExclusividade} />
                <Row label="Sem exclusividade" value={LAUNCH_INDICATORS.semExclusividade} />
                <Row label="Com placa" value={LAUNCH_INDICATORS.comPlaca} />
                <Row label="Sem placa" value={LAUNCH_INDICATORS.semPlaca} />
              </div>
            </Card>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <KpiCard label="Total de lançamentos" value={formatNumber(lancamentos.length)} icon={Sparkles} accentVar="--chart-5" size="lg" />
            <KpiCard label="VGV agregado" value={formatBRL(vgv)} icon={TrendingUp} accentVar="--chart-1" size="lg" />
            <KpiCard label="Ticket médio" value={formatBRL(ticket)} icon={Building2} accentVar="--chart-2" size="lg" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5">
              <h3 className="font-display text-lg mb-4">Por tipo</h3>
              <DonutChart data={porTipo} />
            </Card>
            <Card className="p-5">
              <h3 className="font-display text-lg mb-4">Top bairros</h3>
              <SourceBarChart data={porBairro} colorVar="--chart-1" height={Math.max(220, porBairro.length * 28)} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 py-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{formatNumber(value)}</span>
    </div>
  );
}
