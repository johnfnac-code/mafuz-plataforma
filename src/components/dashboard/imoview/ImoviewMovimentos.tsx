import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeftRight, TrendingUp } from "lucide-react";
import { useImoviewMovimentos } from "@/integrations/imoview/hooks";
import { formatNumber, formatBRL, parseBRL } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { RankingTable } from "./shared/RankingTable";
import { ExportButton } from "./shared/ExportButton";
import { EmptyState } from "./shared/EmptyState";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

function fmt(d: Date) { return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`; }

export default function ImoviewMovimentos() {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const [dataInicio, setDataInicio] = useState(fmt(start));
  const [dataFim, setDataFim] = useState(fmt(end));

  const { data, isLoading, error } = useImoviewMovimentos({ numeroPagina: 1, numeroRegistros: 100, dataInicio, dataFim });
  const lista: any[] = data?.lista ?? [];

  const total = useMemo(() => lista.reduce((s, m) => s + parseBRL(m.valor), 0), [lista]);
  const porTipo = useMemo(() => {
    const m = new Map<string, number>();
    lista.forEach((mv) => { const k = (mv.tipo ?? "—").trim(); m.set(k, (m.get(k) ?? 0) + parseBRL(mv.valor)); });
    return [...m.entries()].map(([name, value], i) => ({ name, value, colorVar: `--chart-${(i % 8) + 1}` }));
  }, [lista]);

  if (error) return <Card className="p-6"><EmptyState title="Erro" description={String((error as Error).message)} /></Card>;

  return (
    <div className="space-y-6">
      <Card className="p-3 sticky top-0 z-10 backdrop-blur-md bg-card/95">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-auto">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Data início</Label>
            <Input className="h-9 w-full sm:w-[140px] text-sm" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} placeholder="dd/mm/aaaa" />
          </div>
          <div className="w-full sm:w-auto">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Data fim</Label>
            <Input className="h-9 w-full sm:w-[140px] text-sm" value={dataFim} onChange={(e) => setDataFim(e.target.value)} placeholder="dd/mm/aaaa" />
          </div>
          <div className="ml-auto">
            <ExportButton filenamePrefix="imoview-movimentos" getRows={() => lista as any} />
          </div>
        </div>
      </Card>

      {isLoading ? <Skeleton className="h-[500px] rounded-xl" /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <KpiCard label="Quantidade" value={formatNumber(lista.length)} icon={ArrowLeftRight} accentVar="--chart-1" size="lg" />
            <KpiCard label="Volume total" value={formatBRL(total)} icon={TrendingUp} accentVar="--chart-5" size="lg" />
            <KpiCard label="Tipos distintos" value={formatNumber(porTipo.length)} accentVar="--chart-2" size="lg" />
          </div>

          {lista.length === 0 ? <EmptyState title="Sem movimentos no período" description="Ajuste o intervalo acima." /> : (
            <>
              <Card className="p-5">
                <h4 className="font-display text-lg mb-3">Volume por tipo</h4>
                <DonutChart data={porTipo} />
              </Card>
              <Card className="p-5">
                <h4 className="font-display text-lg mb-3">Lançamentos</h4>
                <RankingTable
                  rows={lista}
                  columns={[
                    { key: "codigo", header: "Código", align: "right" },
                    { key: "tipo", header: "Tipo" },
                    { key: "valor", header: "Valor", align: "right", render: (r: any) => r.valor ?? "—" },
                    { key: "data", header: "Data", render: (r: any) => r.data ?? r.datacriacao ?? "—" },
                  ]}
                  pageSize={10}
                />
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
