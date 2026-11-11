import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONDOMINIUMS } from "@/data/condominios";

interface Props {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
}

const STATES = [
  "São Paulo","Rio de Janeiro","Minas Gerais","Santa Catarina","Paraná","Bahia","Ceará","Pernambuco",
  "Distrito Federal","Goiás","Espírito Santo","Rio Grande do Sul",
];

const REGIONS = ["Sudeste","Sul","Nordeste","Centro-Oeste","Norte"];

const CITIES = [
  "Belo Horizonte","Nova Lima","São Paulo","Rio de Janeiro","Florianópolis","Curitiba",
  "Brasília","Vitória","Salvador","Fortaleza","Recife","Porto Alegre",
];

const NEIGHBORHOODS = [
  "Vila da Serra","Belvedere","Lourdes","Savassi","Funcionários","Sion","Mangabeiras","Buritis",
  "Anchieta","Santo Agostinho","Vale do Sereno","Vila Castela","Alphaville","Itaim Bibi","Vila Olímpia",
  "Jardins","Pinheiros","Moema","Leblon","Ipanema","Barra da Tijuca","Jurerê Internacional",
];

type Group = { label: string; items: string[] };

const LocationCombobox = ({ value, onChange, className, placeholder = "Estado, cidade, bairro ou condomínio" }: Props) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const groups: Group[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filt = (arr: string[]) => (q ? arr.filter(x => x.toLowerCase().includes(q)) : arr).slice(0, 40);
    return [
      { label: "Regiões", items: filt(REGIONS) },
      { label: "Estados", items: filt(STATES) },
      { label: "Cidades", items: filt(CITIES) },
      { label: "Bairros", items: filt(NEIGHBORHOODS) },
      { label: "Condomínios", items: filt(CONDOMINIUMS) },
    ].filter(g => g.items.length > 0);
  }, [query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "w-full bg-charcoal-light/50 border border-border/30 rounded-lg px-3 py-2 text-sm text-left flex items-center gap-2 text-foreground hover:border-primary/30 transition-all h-11 md:h-9",
            className
          )}
        >
          <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <span className={cn("flex-1 truncate text-sm md:text-xs", !value && "text-muted-foreground")}>
            {value || placeholder}
          </span>
          <ChevronsUpDown className="w-3 h-3 text-muted-foreground shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0 bg-card border-border/40" align="start">
        <div className="p-2 border-b border-border/30">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar local…"
            className="w-full bg-transparent text-sm focus:outline-none px-2 py-1.5 placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          <button
            onClick={() => { onChange(""); setOpen(false); setQuery(""); }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:bg-secondary/40 transition-colors"
          >
            <Check className={cn("w-3.5 h-3.5", !value ? "opacity-100" : "opacity-0")} />
            Qualquer local
          </button>
          {groups.length === 0 ? (
            <p className="px-3 py-6 text-xs text-center text-muted-foreground">Nenhum resultado.</p>
          ) : groups.map(g => (
            <div key={g.label}>
              <p className="px-3 pt-2 pb-1 text-[9px] uppercase tracking-[0.18em] text-muted-foreground/70">{g.label}</p>
              {g.items.map(item => (
                <button
                  key={`${g.label}-${item}`}
                  onClick={() => { onChange(item); setOpen(false); setQuery(""); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-foreground hover:bg-secondary/40 transition-colors text-left"
                >
                  <Check className={cn("w-3.5 h-3.5 shrink-0", value === item ? "opacity-100 text-primary" : "opacity-0")} />
                  <span className="truncate">{item}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default LocationCombobox;