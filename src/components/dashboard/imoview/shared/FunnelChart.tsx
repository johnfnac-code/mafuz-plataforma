import { Skeleton } from "@/components/ui/skeleton";

export interface FunnelStage { name: string; value: number; }

interface FunnelChartProps {
  stages: FunnelStage[];
  isLoading?: boolean;
  /** Cor de cada etapa (CSS vars). Default: gradiente dourado→bronze. */
  palette?: string[];
}

const DEFAULT_PALETTE = ["--chart-1", "--chart-1", "--chart-2", "--chart-2", "--chart-4"];

export function FunnelChart({ stages, isLoading, palette = DEFAULT_PALETTE }: FunnelChartProps) {
  if (isLoading) return <Skeleton className="h-[260px] w-full" />;
  if (!stages.length) return <div className="text-sm text-muted-foreground py-8 text-center">Sem dados</div>;

  const max = Math.max(...stages.map(s => s.value), 1);

  return (
    <div className="space-y-2" role="img" aria-label="Funil de conversão">
      {stages.map((s, i) => {
        const widthPct = Math.max((s.value / max) * 100, 8);
        const next = stages[i + 1];
        const conv = next && s.value > 0 ? (next.value / s.value) * 100 : null;
        const colorVar = palette[i % palette.length];
        return (
          <div key={s.name}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-foreground">{s.name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {s.value.toLocaleString("pt-BR")}
              </span>
            </div>
            <div className="h-9 rounded bg-muted/40 overflow-hidden">
              <div
                className="h-full flex items-center justify-end pr-3 text-[11px] font-medium text-white transition-all"
                style={{
                  width: `${widthPct}%`,
                  background: `linear-gradient(90deg, hsl(var(${colorVar}) / 0.85), hsl(var(${colorVar})))`,
                }}
              >
                {s.value > 0 && widthPct > 12 ? s.value.toLocaleString("pt-BR") : ""}
              </div>
            </div>
            {conv !== null && (
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground text-right mt-0.5">
                conversão: {conv.toFixed(1)}%
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default FunnelChart;
