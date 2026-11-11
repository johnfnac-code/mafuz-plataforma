import { useState, useMemo } from "react";
import { Check, ChevronsUpDown, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONDOMINIUMS } from "@/data/condominios";

interface Props {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

const CondominiumCombobox = ({ value, onChange, className }: Props) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const items = useMemo(() => {
    if (!query.trim()) return CONDOMINIUMS.slice(0, 80);
    const q = query.toLowerCase();
    return CONDOMINIUMS.filter(c => c.toLowerCase().includes(q)).slice(0, 80);
  }, [query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "w-full bg-charcoal-light/50 border border-border/30 rounded-xl px-4 py-3.5 text-sm text-left flex items-center gap-2 text-foreground hover:border-primary/30 transition-all",
            className
          )}
        >
          <Building2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <span className={cn("flex-1 truncate", !value && "text-muted-foreground")}>
            {value || "Todos os condomínios"}
          </span>
          <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0 bg-card border-border/40" align="start">
        <div className="p-2 border-b border-border/30">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar condomínio…"
            className="w-full bg-transparent text-sm focus:outline-none px-2 py-1.5 placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-72 overflow-y-auto py-1">
          <button
            onClick={() => { onChange(""); setOpen(false); setQuery(""); }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:bg-secondary/40 transition-colors"
          >
            <Check className={cn("w-3.5 h-3.5", !value ? "opacity-100" : "opacity-0")} />
            Todos os condomínios
          </button>
          {items.length === 0 ? (
            <p className="px-3 py-6 text-xs text-center text-muted-foreground">Nenhum condomínio encontrado.</p>
          ) : items.map(c => (
            <button
              key={c}
              onClick={() => { onChange(c); setOpen(false); setQuery(""); }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-foreground hover:bg-secondary/40 transition-colors text-left"
            >
              <Check className={cn("w-3.5 h-3.5 shrink-0", value === c ? "opacity-100 text-primary" : "opacity-0")} />
              <span className="truncate">{c}</span>
            </button>
          ))}
          {items.length === 80 && query.trim() === "" && (
            <p className="px-3 py-2 text-[10px] text-center text-muted-foreground/60">Digite para buscar mais…</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default CondominiumCombobox;
