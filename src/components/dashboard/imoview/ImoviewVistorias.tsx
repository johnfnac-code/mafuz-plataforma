import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { ClipboardCheck } from "lucide-react";
import { useImoviewVistorias } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { RankingTable } from "./shared/RankingTable";
import { ExportButton } from "./shared/ExportButton";
import { EmptyState } from "./shared/EmptyState";
import { ImoviewLoadingSkeleton } from "./shared/ImoviewLoadingSkeleton";

export default function ImoviewVistorias() {
  const { data, isLoading, error } = useImoviewVistorias({ numeroPagina: 1, numeroRegistros: 100 });
  const lista: any[] = data?.lista ?? [];

  const porStatus = useMemo(() => {
    const m = new Map<string, number>();
    lista.forEach((v) => { const k = (v.status ?? v.situacao ?? "Sem status").trim(); m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([name, value], i) => ({ name, value, colorVar: `--chart-${(i % 8) + 1}` }));
  }, [lista]);

  if (error) return <Card className="p-6"><EmptyState title="Erro" description={String((error as Error).message)} /></Card>;
  if (isLoading) return <ImoviewLoadingSkeleton kpis={2} charts={1} />;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-display text-xl">Vistorias</h3>
          <p className="text-sm text-muted-foreground">{formatNumber(lista.length)} registros</p>
        </div>
        <ExportButton filenamePrefix="imoview-vistorias" getRows={() => lista as any} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <KpiCard label="Total" value={formatNumber(lista.length)} icon={ClipboardCheck} accentVar="--chart-1" size="lg" />
        <KpiCard label="Status distintos" value={formatNumber(porStatus.length)} accentVar="--chart-2" size="lg" />
      </div>

      {lista.length === 0 ? <EmptyState title="Nenhuma vistoria" description="Sem dados retornados pela API." /> : (
        <>
          <Card className="p-5">
            <h4 className="font-display text-lg mb-3">Por status</h4>
            <DonutChart data={porStatus} />
          </Card>
          <Card className="p-5">
            <h4 className="font-display text-lg mb-3">Lista</h4>
            <RankingTable
              rows={lista}
              columns={[
                { key: "codigo", header: "Código", align: "right" },
                { key: "imovel", header: "Imóvel", render: (r: any) => r.imovel ?? r.codigoimovel ?? "—" },
                { key: "tipo", header: "Tipo" },
                { key: "status", header: "Status", render: (r: any) => r.status ?? r.situacao ?? "—" },
                { key: "data", header: "Data", render: (r: any) => r.data ?? r.datacriacao ?? "—" },
              ]}
              pageSize={10}
            />
          </Card>
        </>
      )}
    </div>
  );
}
