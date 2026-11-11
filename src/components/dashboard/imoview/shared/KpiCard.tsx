import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import { formatCompactNumber } from "@/integrations/imoview/format";

interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  accentVar?: string; // CSS var sem hsl()
  size?: "sm" | "md" | "lg";
  className?: string;
  /** Quando true e value for número >= 10.000, abrevia (4.5 MI / 1.2 BI). Padrão: true. */
  autoCompact?: boolean;
}

/** Card numérico padronizado das sub-abas Imoview. Auto-abrevia números grandes para caber. */
export function KpiCard({
  label, value, hint, icon: Icon, accentVar = "--chart-1",
  size = "md", className, autoCompact = true,
}: KpiCardProps) {
  const valueClass = size === "lg" ? "text-3xl md:text-4xl" : size === "sm" ? "text-xl md:text-2xl" : "text-2xl md:text-3xl";

  const display =
    autoCompact && typeof value === "number" && Math.abs(value) >= 10_000
      ? formatCompactNumber(value)
      : typeof value === "number"
        ? value.toLocaleString("pt-BR")
        : value;

  return (
    <Card className={cn("relative overflow-hidden p-4 md:p-5 border-border bg-card", className)}>
      <div
        className="absolute left-0 top-0 bottom-0 w-[3px]"
        style={{ background: `hsl(var(${accentVar}))` }}
        aria-hidden
      />
      <div className="flex items-center justify-between mb-2 gap-2">
        <span className="text-[10px] md:text-[11px] uppercase tracking-[0.12em] font-semibold text-muted-foreground truncate">
          {label}
        </span>
        {Icon && <Icon className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden />}
      </div>
      <div
        className={cn("font-display tabular-nums text-foreground leading-tight break-words", valueClass)}
        title={typeof value === "number" ? value.toLocaleString("pt-BR") : String(value)}
      >
        {display}
      </div>
      {hint && <div className="text-[11px] text-muted-foreground mt-1 truncate" title={hint}>{hint}</div>}
    </Card>
  );
}

export default KpiCard;
