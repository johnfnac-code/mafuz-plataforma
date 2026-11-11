// Contrato único das etapas do funil de leads (pipeline).
// Usado pelo Kanban (AgencyLeadsKanban / BrokerPipeline), pela aba
// "Leads Gerados" (AgencyLeadRegistry) e pelo LeadDetailPanel.
//
// As cores são nomeadas e mapeadas para classes Tailwind ESTÁTICAS — elas
// precisam aparecer literalmente no código para o JIT do Tailwind incluí-las.
// Nunca construa nomes de classe dinamicamente a partir do nome da cor.

export interface PipelineStage {
  key: string;
  label: string;
  color: string;
  is_won: boolean;
  is_lost: boolean;
}

export interface PipelineStageRow extends PipelineStage {
  id: string;
  agency_user_id: string;
  sort_order: number;
}

export interface StageColorClasses {
  border: string;
  dot: string;
  bg: string;
  text: string;
  badge: string;
}

export const STAGE_COLORS: Record<string, StageColorClasses> = {
  blue:    { border: "border-blue-500/30",    dot: "bg-blue-500",    bg: "bg-blue-500/5",    text: "text-blue-500",    badge: "bg-blue-500/10 text-blue-500 border-blue-500/30" },
  amber:   { border: "border-amber-500/30",   dot: "bg-amber-500",   bg: "bg-amber-500/5",   text: "text-amber-500",   badge: "bg-amber-500/10 text-amber-500 border-amber-500/30" },
  purple:  { border: "border-purple-500/30",  dot: "bg-purple-500",  bg: "bg-purple-500/5",  text: "text-purple-500",  badge: "bg-purple-500/10 text-purple-500 border-purple-500/30" },
  cyan:    { border: "border-cyan-500/30",    dot: "bg-cyan-500",    bg: "bg-cyan-500/5",    text: "text-cyan-500",    badge: "bg-cyan-500/10 text-cyan-500 border-cyan-500/30" },
  orange:  { border: "border-orange-500/30",  dot: "bg-orange-500",  bg: "bg-orange-500/5",  text: "text-orange-500",  badge: "bg-orange-500/10 text-orange-500 border-orange-500/30" },
  indigo:  { border: "border-indigo-500/30",  dot: "bg-indigo-500",  bg: "bg-indigo-500/5",  text: "text-indigo-500",  badge: "bg-indigo-500/10 text-indigo-500 border-indigo-500/30" },
  emerald: { border: "border-emerald-500/30", dot: "bg-emerald-500", bg: "bg-emerald-500/5", text: "text-emerald-500", badge: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30" },
  red:     { border: "border-red-500/30",     dot: "bg-red-500",     bg: "bg-red-500/5",     text: "text-red-500",     badge: "bg-red-500/10 text-red-500 border-red-500/30" },
  teal:    { border: "border-teal-500/30",    dot: "bg-teal-500",    bg: "bg-teal-500/5",    text: "text-teal-500",    badge: "bg-teal-500/10 text-teal-500 border-teal-500/30" },
  pink:    { border: "border-pink-500/30",    dot: "bg-pink-500",    bg: "bg-pink-500/5",    text: "text-pink-500",    badge: "bg-pink-500/10 text-pink-500 border-pink-500/30" },
  sky:     { border: "border-sky-500/30",     dot: "bg-sky-500",     bg: "bg-sky-500/5",     text: "text-sky-500",     badge: "bg-sky-500/10 text-sky-500 border-sky-500/30" },
  slate:   { border: "border-slate-400/30",   dot: "bg-slate-400",   bg: "bg-slate-400/5",   text: "text-slate-500",   badge: "bg-slate-400/10 text-slate-500 border-slate-400/30" },
};

export const STAGE_COLOR_OPTIONS = Object.keys(STAGE_COLORS);

export function stageColor(color: string | undefined): StageColorClasses {
  return STAGE_COLORS[color || "slate"] || STAGE_COLORS.slate;
}

// Conjunto padrão usado quando a agência ainda não customizou nada.
export const DEFAULT_STAGES: PipelineStage[] = [
  { key: "new", label: "Novo", color: "blue", is_won: false, is_lost: false },
  { key: "contacted", label: "Contatado", color: "amber", is_won: false, is_lost: false },
  { key: "visit_scheduled", label: "Visita Agendada", color: "purple", is_won: false, is_lost: false },
  { key: "visit_done", label: "Visita Realizada", color: "cyan", is_won: false, is_lost: false },
  { key: "negotiation", label: "Negociação", color: "orange", is_won: false, is_lost: false },
  { key: "documentation", label: "Documentação", color: "indigo", is_won: false, is_lost: false },
  { key: "won", label: "Fechou", color: "emerald", is_won: true, is_lost: false },
  { key: "lost", label: "Não Fechou", color: "red", is_won: false, is_lost: true },
];

// Mapa key→label conveniente (cai no padrão quando a key não existe mais).
export function stageLabelMap(stages: PipelineStage[]): Record<string, string> {
  return Object.fromEntries(stages.map(s => [s.key, s.label]));
}

// Gera uma key estável e única para uma nova etapa a partir do label.
export function makeStageKey(label: string, existing: string[]): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "etapa";
  let key = base;
  let n = 2;
  while (existing.includes(key)) key = `${base}_${n++}`;
  return key;
}
