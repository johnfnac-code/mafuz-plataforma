import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { compactTick } from "@/integrations/imoview/format";
import { useIsMobile } from "@/hooks/use-mobile";

export interface SourceBarDatum { name: string; value: number; }

interface SourceBarChartProps {
  data: SourceBarDatum[];
  isLoading?: boolean;
  colorVar?: string;
  height?: number;
}

/** Bar horizontal — usado para "Mídia de Origem", rankings, etc. */
export function SourceBarChart({ data, isLoading, colorVar = "--chart-2", height = 260 }: SourceBarChartProps) {
  // No mobile o eixo Y de categorias comeria metade do card — largura reduzida + rótulos truncados
  const isMobile = useIsMobile();
  if (isLoading) return <Skeleton className="w-full" style={{ height }} />;
  if (!data.length) return <div className="text-sm text-muted-foreground py-6 text-center">Sem dados</div>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={compactTick} axisLine={false} tickLine={false} />
        <YAxis dataKey="name" type="category" tick={{ fontSize: isMobile ? 10 : 11 }} width={isMobile ? 90 : 140} tickFormatter={(v) => (isMobile && typeof v === "string" && v.length > 12 ? v.slice(0, 11) + "…" : v)} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
          formatter={(v: number) => v.toLocaleString("pt-BR")}
          contentStyle={{ borderRadius: 8, border: "1px solid hsl(var(--border))", fontSize: 12 }}
        />
        <Bar dataKey="value" fill={`hsl(var(${colorVar}))`} radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export default SourceBarChart;
