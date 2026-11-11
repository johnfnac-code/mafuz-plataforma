import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowUp, ArrowDown, Trash2, Plus, RotateCcw, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  DEFAULT_STAGES, STAGE_COLOR_OPTIONS, stageColor, makeStageKey,
  type PipelineStage,
} from "@/lib/pipelineStages";
import { persistPipelineStages } from "@/hooks/usePipelineStages";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agencyUserId: string;
  initialStages: PipelineStage[];
  onSaved: () => void;
}

type StageType = "normal" | "won" | "lost";
const typeOf = (s: PipelineStage): StageType => (s.is_won ? "won" : s.is_lost ? "lost" : "normal");

const PipelineStagesManager = ({ open, onOpenChange, agencyUserId, initialStages, onSaved }: Props) => {
  const { toast } = useToast();
  const [list, setList] = useState<PipelineStage[]>(initialStages);
  const [saving, setSaving] = useState(false);

  // Reseta o rascunho sempre que o diálogo abre.
  useEffect(() => {
    if (open) setList(initialStages.map(s => ({ ...s })));
  }, [open, initialStages]);

  const update = (idx: number, patch: Partial<PipelineStage>) =>
    setList(prev => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));

  const move = (idx: number, dir: -1 | 1) => {
    setList(prev => {
      const next = [...prev];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  };

  const remove = (idx: number) => setList(prev => prev.filter((_, i) => i !== idx));

  const addStage = () => {
    setList(prev => {
      const keys = prev.map(s => s.key);
      const color = STAGE_COLOR_OPTIONS[prev.length % STAGE_COLOR_OPTIONS.length];
      return [...prev, { key: makeStageKey("Nova etapa", keys), label: "Nova etapa", color, is_won: false, is_lost: false }];
    });
  };

  const setType = (idx: number, t: StageType) =>
    update(idx, { is_won: t === "won", is_lost: t === "lost" });

  const save = async () => {
    const cleaned = list.map(s => ({ ...s, label: s.label.trim() }));
    if (cleaned.some(s => !s.label)) {
      toast({ title: "Dê um nome a todas as etapas", variant: "destructive" });
      return;
    }
    if (cleaned.length === 0) {
      toast({ title: "O funil precisa de ao menos uma etapa", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await persistPipelineStages(agencyUserId, cleaned);
    setSaving(false);
    if (error) {
      toast({ title: "Erro ao salvar etapas", description: error, variant: "destructive" });
      return;
    }
    toast({ title: "Funil atualizado", description: "As etapas foram salvas." });
    onSaved();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Personalizar etapas do funil</DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground -mt-1">
          Renomeie, recolora, reordene, adicione ou remova colunas do pipeline. Leads em uma
          etapa removida voltam automaticamente para a primeira etapa.
        </p>

        <ScrollArea className="max-h-[55vh] pr-3 -mr-3">
          <div className="space-y-2">
            {list.map((s, idx) => {
              const c = stageColor(s.color);
              const t = typeOf(s);
              return (
                <div key={idx} className="flex items-center gap-2 p-2.5 rounded-xl border border-border/50 bg-card">
                  {/* Reorder */}
                  <div className="flex flex-col">
                    <button onClick={() => move(idx, -1)} disabled={idx === 0}
                      className="p-0.5 rounded hover:bg-secondary/60 disabled:opacity-25" title="Mover para cima">
                      <ArrowUp className="w-3.5 h-3.5 text-muted-foreground" />
                    </button>
                    <button onClick={() => move(idx, 1)} disabled={idx === list.length - 1}
                      className="p-0.5 rounded hover:bg-secondary/60 disabled:opacity-25" title="Mover para baixo">
                      <ArrowDown className="w-3.5 h-3.5 text-muted-foreground" />
                    </button>
                  </div>

                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${c.dot}`} />

                  <Input
                    value={s.label}
                    onChange={e => update(idx, { label: e.target.value })}
                    className="h-9 rounded-lg flex-1 min-w-0"
                    placeholder="Nome da etapa"
                  />

                  {/* Color picker */}
                  <div className="flex items-center gap-1">
                    {STAGE_COLOR_OPTIONS.map(col => (
                      <button
                        key={col}
                        onClick={() => update(idx, { color: col })}
                        title={col}
                        className={`w-4 h-4 rounded-full ${stageColor(col).dot} transition-transform hover:scale-110 ${s.color === col ? "ring-2 ring-offset-1 ring-foreground/40" : ""}`}
                      />
                    ))}
                  </div>

                  {/* Type */}
                  <select
                    value={t}
                    onChange={e => setType(idx, e.target.value as StageType)}
                    className="h-9 rounded-lg border border-input bg-background px-2 text-xs shrink-0"
                    title="Tipo da etapa (define conversão/perda nos KPIs)"
                  >
                    <option value="normal">Normal</option>
                    <option value="won">Ganho</option>
                    <option value="lost">Perda</option>
                  </select>

                  <button onClick={() => remove(idx)} disabled={list.length <= 1}
                    className="p-1.5 rounded-lg hover:bg-destructive/10 text-destructive/70 hover:text-destructive disabled:opacity-25 shrink-0"
                    title="Remover etapa">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </ScrollArea>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={addStage} className="rounded-xl gap-1.5">
            <Plus className="w-4 h-4" /> Adicionar etapa
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setList(DEFAULT_STAGES.map(s => ({ ...s })))}
            className="rounded-xl gap-1.5 text-muted-foreground">
            <RotateCcw className="w-3.5 h-3.5" /> Restaurar padrão
          </Button>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button onClick={save} disabled={saving} className="btn-premium rounded-xl gap-1.5">
            <Check className="w-4 h-4" /> {saving ? "Salvando..." : "Salvar funil"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default PipelineStagesManager;
