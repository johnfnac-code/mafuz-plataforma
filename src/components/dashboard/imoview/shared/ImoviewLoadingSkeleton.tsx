import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface ImoviewLoadingSkeletonProps {
  // KPIs no topo (default 4)
  kpis?: number;
  // Cards de chart (default 2). Use 3 para layouts em coluna tripla.
  charts?: number;
  // Mostrar tabela ranking ao final (default true)
  table?: boolean;
  // Altura dos charts (default 240)
  chartHeight?: number;
}

/**
 * Wireframe estruturado para o painel Imoview enquanto a primeira request upstream
 * está em voo. Mostra a forma da página (header, KPIs, charts, tabela) em vez de uma
 * caixa cinza única — reduz percepção de lentidão sem mudar a latência real.
 */
export function ImoviewLoadingSkeleton({
  kpis = 4,
  charts = 2,
  table = true,
  chartHeight = 240,
}: ImoviewLoadingSkeletonProps) {
  return (
    <div className="space-y-6">
      {/* Header: título + ação à direita */}
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-3.5 w-56" />
        </div>
        <Skeleton className="h-9 w-28 rounded-md" />
      </div>

      {/* KPIs */}
      <div className={`grid grid-cols-2 ${kpis >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"} gap-4`}>
        {Array.from({ length: kpis }).map((_, i) => (
          <Card key={i} className="p-5">
            <div className="flex items-center justify-between mb-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-4 w-4 rounded" />
            </div>
            <Skeleton className="h-8 w-20" />
          </Card>
        ))}
      </div>

      {/* Charts */}
      {charts > 0 && (
        <div className={`grid grid-cols-1 ${charts >= 3 ? "lg:grid-cols-3" : "lg:grid-cols-2"} gap-4`}>
          {Array.from({ length: charts }).map((_, i) => (
            <Card key={i} className="p-5">
              <Skeleton className="h-5 w-40 mb-4" />
              <Skeleton className="w-full" style={{ height: chartHeight }} />
            </Card>
          ))}
        </div>
      )}

      {/* Tabela */}
      {table && (
        <Card className="p-5">
          <Skeleton className="h-5 w-48 mb-4" />
          <div className="space-y-2.5">
            <div className="flex gap-3">
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-12" />
            </div>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex gap-3 py-2 border-t border-border/30">
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-12" />
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
