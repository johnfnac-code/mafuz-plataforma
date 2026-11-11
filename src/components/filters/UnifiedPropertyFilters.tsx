import { useMemo } from "react";
import { X, Search } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AREA_MAX, AREA_MIN, PRICE_MAX, PRICE_MIN,
  PROPERTY_TYPE_OPTIONS, PURPOSE_OPTIONS,
  type UnifiedFilters,
} from "@/lib/propertyFilters";

interface CommonProps {
  value: UnifiedFilters;
  onChange: (next: UnifiedFilters) => void;
  /** Lista de bairros para o select. Quando vazia, omite o campo. */
  neighborhoods?: string[];
  /** Lista de tipos disponíveis. Se omitida, usa o catálogo padrão. */
  typeOptions?: { value: string; label: string }[];
  /** Mostra o campo de busca textual. */
  showSearch?: boolean;
  onReset?: () => void;
  className?: string;
}

const formatBRL = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(n);

const formatPriceShort = (v: number) => {
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `R$ ${(v / 1_000).toFixed(0)}K`;
  return `R$ ${v}`;
};

const set = <K extends keyof UnifiedFilters>(
  v: UnifiedFilters, k: K, val: UnifiedFilters[K]
): UnifiedFilters => ({ ...v, [k]: val });

/**
 * Vertical: layout completo (sheet / sidebar). Mostra todos os campos empilhados.
 */
export const UnifiedFiltersVertical = ({
  value, onChange, neighborhoods = [], typeOptions, showSearch = false, onReset, className,
}: CommonProps) => {
  const types = typeOptions ?? PROPERTY_TYPE_OPTIONS;
  return (
    <div className={`flex flex-col gap-5 ${className ?? ""}`}>
      {showSearch && (
        <div>
          <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground mb-2 block">Buscar</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={value.search}
              onChange={(e) => onChange(set(value, "search", e.target.value))}
              placeholder="Bairro, endereço, código, condomínio…"
              className="pl-10 h-11 rounded-xl"
            />
          </div>
        </div>
      )}

      {/* Finalidade */}
      <div>
        <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground mb-2 block">Finalidade</label>
        <div className="grid grid-cols-3 gap-2">
          {PURPOSE_OPTIONS.map((p) => (
            <button
              key={p.value}
              onClick={() => onChange(set(value, "purpose", p.value))}
              className={`h-11 px-2 rounded-xl border text-[11px] sm:text-xs font-medium leading-tight text-center transition-all ${
                value.purpose === p.value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card border-border hover:border-primary/50"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tipo */}
      <div>
        <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground mb-2 block">Tipo de imóvel</label>
        <Select value={value.type} onValueChange={(v) => onChange(set(value, "type", v))}>
          <SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
          <SelectContent>
            {types.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Bairro */}
      {neighborhoods.length > 0 && (
        <div>
          <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground mb-2 block">Região / Bairro</label>
          <Select value={value.neighborhood} onValueChange={(v) => onChange(set(value, "neighborhood", v))}>
            <SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="all">Todas as regiões</SelectItem>
              {neighborhoods.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Faixa de preço */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Faixa de valor</label>
          <span className="text-[11px] text-foreground/70">{formatBRL(value.priceRange[0])} — {formatBRL(value.priceRange[1])}</span>
        </div>
        <Slider
          value={value.priceRange}
          onValueChange={(v) => onChange(set(value, "priceRange", [v[0], v[1]] as [number, number]))}
          min={PRICE_MIN} max={PRICE_MAX} step={50_000} className="my-3"
        />
      </div>

      {/* Área */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Área (m²)</label>
          <span className="text-[11px] text-foreground/70">{value.areaRange[0]} — {value.areaRange[1]} m²</span>
        </div>
        <Slider
          value={value.areaRange}
          onValueChange={(v) => onChange(set(value, "areaRange", [v[0], v[1]] as [number, number]))}
          min={AREA_MIN} max={AREA_MAX} step={10} className="my-3"
        />
      </div>

      {/* Quartos */}
      <div>
        <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground mb-2 block">Quartos (mínimo)</label>
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => onChange(set(value, "bedrooms", n))}
              className={`min-w-[44px] h-11 px-3 rounded-xl border text-sm transition-all ${
                value.bedrooms === n
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card border-border hover:border-primary/50"
              }`}
            >
              {n === 0 ? "Qualquer" : `${n}+`}
            </button>
          ))}
        </div>
      </div>

      {/* Banheiros */}
      <div>
        <label className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground mb-2 block">Banheiros (mínimo)</label>
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => onChange(set(value, "bathrooms", n))}
              className={`min-w-[44px] h-11 px-3 rounded-xl border text-sm transition-all ${
                value.bathrooms === n
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card border-border hover:border-primary/50"
              }`}
            >
              {n === 0 ? "Qualquer" : `${n}+`}
            </button>
          ))}
        </div>
      </div>

      {onReset && (
        <Button variant="outline" onClick={onReset} className="w-full rounded-xl gap-2 h-11">
          <X className="w-4 h-4" /> Limpar filtros
        </Button>
      )}
    </div>
  );
};

/**
 * Inline: linha horizontal compacta para usar no Hero. Não tem campo de bairro lista
 * (pq Hero não conhece os bairros antes do filtro). Faz onSubmit quando clica em Buscar.
 */
interface InlineProps extends CommonProps {
  onSubmit?: () => void;
}

export const UnifiedFiltersInline = ({
  value, onChange, typeOptions, onSubmit, onReset, className,
}: InlineProps) => {
  const types = typeOptions ?? PROPERTY_TYPE_OPTIONS;
  const hasActive = useMemo(
    () =>
      value.purpose !== "all" ||
      value.type !== "all" ||
      value.bedrooms > 0 ||
      value.priceRange[0] !== PRICE_MIN ||
      value.priceRange[1] !== PRICE_MAX,
    [value],
  );

  return (
    <div className={`w-full max-w-6xl mx-auto ${className ?? ""}`}>
      <div className="relative rounded-[28px] p-5 md:p-7 border border-white/10 bg-gradient-to-br from-card/80 via-card/60 to-card/40 backdrop-blur-2xl shadow-[0_30px_80px_-30px_rgba(0,0,0,0.45)]">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[92%] h-px bg-gradient-to-r from-transparent via-[hsl(40,5%,60%)]/50 to-transparent" />

        {/* Finalidade pills + price summary */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {PURPOSE_OPTIONS.map((p) => (
            <button
              key={p.value}
              onClick={() => onChange(set(value, "purpose", p.value))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none text-[11px] font-medium border transition-all h-8 ${
                value.purpose === p.value
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-secondary/30 text-muted-foreground border-border/30 hover:border-primary/30 hover:text-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
          <span className="ml-auto text-[11px] font-semibold text-primary px-2.5 py-1 rounded-none bg-primary/10 border border-primary/20 tabular-nums">
            {formatPriceShort(value.priceRange[0])} – {formatPriceShort(value.priceRange[1])}
          </span>
        </div>

        {/* Price slider */}
        <div className="mb-4 px-1">
          <Slider
            value={value.priceRange}
            min={PRICE_MIN} max={PRICE_MAX} step={50_000}
            onValueChange={(v) => onChange(set(value, "priceRange", [v[0], v[1]] as [number, number]))}
            className="py-1"
          />
          <div className="flex justify-between mt-1 text-[10px] text-muted-foreground/70 tabular-nums">
            <span>{formatPriceShort(PRICE_MIN)}</span>
            <span>{formatPriceShort(PRICE_MAX)}+</span>
          </div>
        </div>

        {/* Main row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-2.5">
          {/* Tipo */}
          <div className="relative">
            <label className="block text-[9px] text-muted-foreground/70 mb-1 uppercase tracking-[0.12em]">Tipo</label>
            <Select value={value.type} onValueChange={(v) => onChange(set(value, "type", v))}>
              <SelectTrigger className="h-11 md:h-9 rounded-lg text-sm md:text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {types.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {/* Quartos */}
          <div className="relative">
            <label className="block text-[9px] text-muted-foreground/70 mb-1 uppercase tracking-[0.12em]">Quartos</label>
            <Select
              value={String(value.bedrooms)}
              onValueChange={(v) => onChange(set(value, "bedrooms", Number(v)))}
            >
              <SelectTrigger className="h-11 md:h-9 rounded-lg text-sm md:text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Qualquer</SelectItem>
                {[1, 2, 3, 4, 5].map((n) => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {/* Banheiros */}
          <div className="relative">
            <label className="block text-[9px] text-muted-foreground/70 mb-1 uppercase tracking-[0.12em]">Banheiros</label>
            <Select
              value={String(value.bathrooms)}
              onValueChange={(v) => onChange(set(value, "bathrooms", Number(v)))}
            >
              <SelectTrigger className="h-11 md:h-9 rounded-lg text-sm md:text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Qualquer</SelectItem>
                {[1, 2, 3, 4, 5].map((n) => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {/* Busca textual local */}
          <div className="col-span-2 md:col-span-1">
            <label className="block text-[9px] text-muted-foreground/70 mb-1 uppercase tracking-[0.12em]">Local</label>
            <Input
              value={value.search}
              onChange={(e) => onChange(set(value, "search", e.target.value))}
              placeholder="Bairro, cidade, código…"
              className="h-11 md:h-9 rounded-lg text-sm md:text-xs"
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-border/20">
          {onReset ? (
            <button
              onClick={onReset}
              className={`flex items-center gap-1.5 text-xs transition-colors px-2.5 py-1.5 rounded-lg ${
                hasActive
                  ? "text-foreground hover:text-primary bg-charcoal-light/50 hover:bg-charcoal-light"
                  : "text-muted-foreground cursor-not-allowed"
              }`}
              disabled={!hasActive}
            >
              <X className="w-3 h-3" /> Limpar
            </button>
          ) : <span />}
          {onSubmit && (
            <button
              type="button"
              onClick={onSubmit}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-6 rounded-none bg-primary text-primary-foreground text-xs font-medium tracking-wide transition-all duration-300 hover:bg-primary/90 hover:scale-[1.02] active:scale-[0.97] shadow-sm"
            >
              <Search className="w-3.5 h-3.5" />
              Buscar
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
