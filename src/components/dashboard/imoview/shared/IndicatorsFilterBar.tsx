import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { IndicatorsFilters } from "@/integrations/imoview/types";

const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const NOW = new Date();

interface UnidadeOption { codigo: number | "all"; nome: string; }

interface IndicatorsFilterBarProps {
  value: IndicatorsFilters;
  onChange: (next: IndicatorsFilters) => void;
  unidades?: UnidadeOption[];
  showApenasFunilToggle?: boolean;
  showEquipe?: boolean;
  showCaptador?: boolean;
  showEtiqueta?: boolean;
}

export function IndicatorsFilterBar({
  value, onChange, unidades = [],
  showApenasFunilToggle = true, showEquipe = false, showCaptador = false, showEtiqueta = false,
}: IndicatorsFilterBarProps) {
  const update = (patch: Partial<IndicatorsFilters>) => onChange({ ...value, ...patch });
  const anos = Array.from({ length: 4 }, (_, i) => NOW.getFullYear() - i);

  return (
    // top-16 no mobile evita a barra ficar escondida sob a Navbar fixa
    <Card className="sticky top-16 sm:top-0 z-10 p-3 backdrop-blur-md bg-card/95 border-border">
      {/* Mobile: 2 selects por linha full-width; ≥sm: layout original em linha */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end sm:gap-3">
        <div>
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Mês</Label>
          <Select
            value={String(value.mes ?? NOW.getMonth() + 1)}
            onValueChange={(v) => update({ mes: Number(v) })}
          >
            <SelectTrigger className="h-9 w-full sm:w-[140px] text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {MESES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Ano</Label>
          <Select
            value={String(value.ano ?? NOW.getFullYear())}
            onValueChange={(v) => update({ ano: Number(v) })}
          >
            <SelectTrigger className="h-9 w-full sm:w-[100px] text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {anos.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Unidade</Label>
          <Select
            value={String(value.unidade ?? "all")}
            onValueChange={(v) => update({ unidade: v === "all" ? "all" : Number(v) })}
          >
            <SelectTrigger className="h-9 w-full sm:w-[200px] text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              {unidades.map(u => (
                <SelectItem key={String(u.codigo)} value={String(u.codigo)}>{u.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {showEquipe && (
          <div>
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Equipe</Label>
            <Select
              value={String(value.equipe ?? "all")}
              onValueChange={(v) => update({ equipe: v })}
            >
              <SelectTrigger className="h-9 w-full sm:w-[160px] text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value="sem">Sem equipe</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {showCaptador && (
          <div>
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Captador</Label>
            <Select
              value={String(value.captador ?? "all")}
              onValueChange={(v) => update({ captador: v === "all" ? "all" : Number(v) })}
            >
              <SelectTrigger className="h-9 w-full sm:w-[160px] text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {showEtiqueta && (
          <div>
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Etiqueta</Label>
            <Select
              value={String(value.etiqueta ?? "all")}
              onValueChange={(v) => update({ etiqueta: v })}
            >
              <SelectTrigger className="h-9 w-full sm:w-[160px] text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {showApenasFunilToggle && (
          <div className="col-span-2 flex items-center gap-2 sm:ml-auto pb-1">
            <Switch
              id="apenas-funil"
              checked={!!value.apenasFunil}
              onCheckedChange={(c) => update({ apenasFunil: c })}
            />
            <Label htmlFor="apenas-funil" className="text-xs text-muted-foreground cursor-pointer">
              Aplicar período somente aos funis
            </Label>
          </div>
        )}
      </div>
    </Card>
  );
}

export default IndicatorsFilterBar;
