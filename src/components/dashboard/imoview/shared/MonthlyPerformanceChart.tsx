import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { compactTick } from "@/integrations/imoview/format";

export interface MonthlySeries { key: string; label: string; colorVar: string; }
export interface MonthlyDatum { month: string; [k: string]: string | number; }

interface MonthlyPerformanceChartProps {
  data: MonthlyDatum[];
  series: MonthlySeries[];
  isLoading?: boolean;
  height?: number;
}

export function MonthlyPerformanceChart({ data, series, isLoading, height = 260 }: MonthlyPerformanceChartProps) {
  if (isLoading) return <Skeleton className="w-full" style={{ height }} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={compactTick} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
          contentStyle={{ borderRadius: 8, border: "1px solid hsl(var(--border))", fontSize: 12 }}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {series.map(s => (
          <Bar key={s.key} dataKey={s.key} name={s.label} fill={`hsl(var(${s.colorVar}))`} radius={[3, 3, 0, 0]} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export default MonthlyPerformanceChart;
