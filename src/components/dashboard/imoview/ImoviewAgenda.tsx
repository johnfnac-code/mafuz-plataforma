import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarDays, Clock } from "lucide-react";
import { useImoviewAtividadesAll } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { RankingTable } from "./shared/RankingTable";
import { ExportButton } from "./shared/ExportButton";
import { EmptyState } from "./shared/EmptyState";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

function fmt(d: Date) { return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`; }

export default function ImoviewAgenda() {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const [dataInicio, setDataInicio] = useState(fmt(start));
  const [dataFim, setDataFim] = useState(fmt(end));

  const { data, isLoading, error } = useImoviewAtividadesAll({ dataInicio, dataFim });
  const lista: any[] = data?.lista ?? [];

  const porTipo = useMemo(() => {
    const m = new Map<string, number>();
    lista.forEach((a) => { const k = (a.tipo ?? a.tipoatividade ?? "Outros").trim(); m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([name, value], i) => ({ name, value, colorVar: `--chart-${(i % 8) + 1}` }));
  }, [lista]);

  const porResp = useMemo(() => {
    const m = new Map<string, number>();
    lista.forEach((a) => { const k = a.responsavel ?? a.usuario ?? a.corretor ?? "—"; m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([nome, vol]) => ({ nome, vol })).sort((a, b) => b.vol - a.vol);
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
            <ExportButton filenamePrefix="imoview-agenda" getRows={() => lista as any} />
          </div>
        </div>
      </Card>

      {isLoading ? <Skeleton className="h-[500px] rounded-xl" /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <KpiCard label="Total de atividades" value={formatNumber(lista.length)} icon={CalendarDays} accentVar="--chart-1" size="lg" />
            <KpiCard label="Tipos distintos" value={formatNumber(porTipo.length)} icon={Clock} accentVar="--chart-2" size="lg" />
            <KpiCard label="Responsáveis" value={formatNumber(porResp.length)} icon={Clock} accentVar="--chart-5" size="lg" />
          </div>

          {lista.length === 0 ? <EmptyState title="Nenhuma atividade no período" description="Ajuste o intervalo acima." /> : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-5">
                <h4 className="font-display text-lg mb-3">Por tipo</h4>
                <DonutChart data={porTipo} />
              </Card>
              <Card className="p-5">
                <h4 className="font-display text-lg mb-3">Por responsável</h4>
                <RankingTable rows={porResp} columns={[
                  { key: "nome", header: "Responsável" },
                  { key: "vol", header: "Atividades", align: "right" },
                ]} pageSize={10} />
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
