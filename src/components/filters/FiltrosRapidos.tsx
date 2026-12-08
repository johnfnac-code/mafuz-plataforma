import type { ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PRICE_MAX, PRICE_MIN, type UnifiedFilters } from "@/lib/propertyFilters";

/**
 * Filtros rápidos logo abaixo da busca de Imóveis: finalidade, tipo, valor e
 * quartos em uma linha de chips. "Mais filtros" abre o painel completo.
 */
const TIPOS = [
  { v: "house", l: "Casa" },
  { v: "apartment", l: "Apartamento" },
  { v: "penthouse", l: "Cobertura" },
  { v: "land", l: "Lote" },
  { v: "commercial", l: "Comercial" },
];
const VALORES_VENDA: [number, number, string][] = [
  [PRICE_MIN, 1_000_000, "Até R$ 1 mi"],
  [1_000_000, 3_000_000, "R$ 1 a 3 mi"],
  [3_000_000, 6_000_000, "R$ 3 a 6 mi"],
  [6_000_000, 10_000_000, "R$ 6 a 10 mi"],
  [10_000_000, PRICE_MAX, "Acima de R$ 10 mi"],
];
const VALORES_ALUGUEL: [number, number, string][] = [
  [PRICE_MIN, 5_000, "Até R$ 5 mil"],
  [5_000, 10_000, "R$ 5 a 10 mil"],
  [10_000, 20_000, "R$ 10 a 20 mil"],
  [20_000, PRICE_MAX, "Acima de R$ 20 mil"],
];

const chip = (ativo: boolean) =>
  `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13px] transition-colors ${
    ativo ? "border-foreground bg-foreground text-background" : "border-border text-foreground/80 hover:border-foreground/60 hover:text-foreground"
  }`;

const Separador = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />;

const Menu = ({ rotulo, ativo, children }: { rotulo: string; ativo: boolean; children: ReactNode }) => (
  <Popover>
    <PopoverTrigger asChild>
      <button type="button" className={chip(ativo)}>
        {rotulo} <ChevronDown className="h-3.5 w-3.5 opacity-70" />
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" sideOffset={8} className="w-60 rounded-2xl p-2">
      {children}
    </PopoverContent>
  </Popover>
);

const ItemMenu = ({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[13.5px] transition-colors ${ativo ? "bg-foreground text-background" : "hover:bg-secondary"}`}
  >
    {children}
  </button>
);

const FiltrosRapidos = ({
  value,
  onChange,
  onMais,
  ativosExtras = 0,
}: {
  value: UnifiedFilters;
  onChange: (f: UnifiedFilters) => void;
  onMais: () => void;
  ativosExtras?: number;
}) => {
  const set = (p: Partial<UnifiedFilters>) => onChange({ ...value, ...p });
  const valores = value.purpose === "rent" ? VALORES_ALUGUEL : VALORES_VENDA;
  const faixa = valores.find(([a, b]) => value.priceRange[0] === a && value.priceRange[1] === b);
  const temValor = value.priceRange[0] > PRICE_MIN || value.priceRange[1] < PRICE_MAX;

  return (
    <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 scrollbar-hide" role="toolbar" aria-label="Filtros rápidos">
      {(["sale", "rent"] as const).map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={value.purpose === p}
          onClick={() => set({ purpose: value.purpose === p ? "all" : p, priceRange: [PRICE_MIN, PRICE_MAX] })}
          className={chip(value.purpose === p)}
        >
          {p === "sale" ? "Comprar" : "Alugar"}
        </button>
      ))}
      <Separador />
      {TIPOS.map((t) => (
        <button key={t.v} type="button" aria-pressed={value.type === t.v} onClick={() => set({ type: value.type === t.v ? "all" : t.v })} className={chip(value.type === t.v)}>
          {t.l}
        </button>
      ))}
      <Separador />
      <Menu rotulo={faixa ? faixa[2] : temValor ? "Valor definido" : "Valor"} ativo={temValor}>
        <ItemMenu ativo={!temValor} onClick={() => set({ priceRange: [PRICE_MIN, PRICE_MAX] })}>Qualquer valor</ItemMenu>
        {valores.map(([a, b, l]) => (
          <ItemMenu key={l} ativo={!!faixa && faixa[2] === l} onClick={() => set({ priceRange: [a, b] })}>
            {l}
          </ItemMenu>
        ))}
      </Menu>
      <Menu rotulo={value.bedrooms ? `${value.bedrooms}+ quartos` : "Quartos"} ativo={value.bedrooms > 0}>
        {[0, 2, 3, 4, 5].map((n) => (
          <ItemMenu key={n} ativo={value.bedrooms === n} onClick={() => set({ bedrooms: n })}>
            {n === 0 ? "Qualquer" : `${n} ou mais`}
          </ItemMenu>
        ))}
      </Menu>
      <button type="button" onClick={onMais} className={chip(ativosExtras > 0)}>
        <SlidersHorizontal className="h-3.5 w-3.5" /> Mais filtros{ativosExtras > 0 ? ` · ${ativosExtras}` : ""}
      </button>
    </div>
  );
};

export default FiltrosRapidos;
