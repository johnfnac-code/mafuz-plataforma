import { useMemo } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";

export interface DonutDatum { name: string; value: number; colorVar?: string; }

interface DonutChartProps {
  data: DonutDatum[];
  isLoading?: boolean;
  height?: number;
  /** Tokens default; override por item via `colorVar`. */
  defaultPalette?: string[];
  /** Valor central (ex: total). */
  centerLabel?: string;
  centerValue?: string;
  /** Lado da legenda. */
  legendSide?: "right" | "bottom";
  formatValue?: (n: number) => string;
}

const DEFAULT_PALETTE = ["--chart-1", "--chart-2", "--chart-5", "--chart-7", "--chart-3", "--chart-6", "--chart-4", "--chart-8"];

export function DonutChart({
  data, isLoading, height = 220, defaultPalette = DEFAULT_PALETTE,
  centerLabel, centerValue, legendSide = "right",
  formatValue = (n) => n.toLocaleString("pt-BR"),
}: DonutChartProps) {
  const total = useMemo(() => data.reduce((a, b) => a + b.value, 0), [data]);
  const enriched = useMemo(
    () => data.map((d, i) => ({ ...d, _color: d.colorVar ?? defaultPalette[i % defaultPalette.length] })),
    [data, defaultPalette],
  );

  if (isLoading) return <Skeleton className="w-full" style={{ height }} />;
  if (!total) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
        Sem dados
      </div>
    );
  }

  const chart = (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={enriched} dataKey="value" nameKey="name"
          cx="50%" cy="50%" innerRadius="55%" outerRadius="85%"
          paddingAngle={1} stroke="none"
        >
          {enriched.map((d, i) => <Cell key={i} fill={`hsl(var(${d._color}))`} />)}
        </Pie>
        <Tooltip
          formatter={(v: number, n) => [`${formatValue(v)} (${((v / total) * 100).toFixed(2)}%)`, n as string]}
          contentStyle={{ borderRadius: 8, border: "1px solid hsl(var(--border))", fontSize: 12 }}
        />
      </PieChart>
    </ResponsiveContainer>
  );

  const legend = (
    <ul className="space-y-1.5 text-xs">
      {enriched.map((d, i) => {
        const pct = ((d.value / total) * 100).toFixed(2);
        return (
          <li key={i} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: `hsl(var(${d._color}))` }} aria-hidden />
              <span className="truncate text-muted-foreground">{d.name}</span>
            </span>
            <span className="tabular-nums font-medium text-foreground shrink-0">
              {formatValue(d.value)} <span className="text-muted-foreground">({pct}%)</span>
            </span>
          </li>
        );
      })}
    </ul>
  );

  if (legendSide === "right") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 items-center">
        <div className="relative">
          {chart}
          {(centerLabel || centerValue) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              {centerValue && <div className="font-display text-2xl tabular-nums">{centerValue}</div>}
              {centerLabel && <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{centerLabel}</div>}
            </div>
          )}
        </div>
        <div className="md:max-w-[220px]">{legend}</div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        {chart}
        {(centerLabel || centerValue) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            {centerValue && <div className="font-display text-2xl tabular-nums">{centerValue}</div>}
            {centerLabel && <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{centerLabel}</div>}
          </div>
        )}
      </div>
      {legend}
    </div>
  );
}

export default DonutChart;
