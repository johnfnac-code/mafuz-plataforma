// Shared lead scoring / SLA helpers — used by AgencyLeadsKanban and AgencyLeadRegistry.

import { Flame, Thermometer, Snowflake, type LucideIcon } from "lucide-react";

export interface LeadLike {
  stage: string;
  priority: string;
  created_at: string;
  last_contact_at?: string | null;
}

export type LeadScore = "hot" | "warm" | "cold";

export interface LeadScoreMeta {
  key: LeadScore;
  label: string;
  icon: LucideIcon;
  color: string;
  bg: string;
}

export const LEAD_SCORES: LeadScoreMeta[] = [
  { key: "hot", label: "Quente", icon: Flame, color: "text-red-500", bg: "bg-red-500/10" },
  { key: "warm", label: "Morno", icon: Thermometer, color: "text-amber-500", bg: "bg-amber-500/10" },
  { key: "cold", label: "Frio", icon: Snowflake, color: "text-blue-400", bg: "bg-blue-400/10" },
];

// Heuristic temperature: priority + stage + age. Replaceable by persisted ai_score later.
export const getLeadScore = (lead: LeadLike): LeadScore => {
  const hoursSinceCreation = (Date.now() - new Date(lead.created_at).getTime()) / (1000 * 60 * 60);
  if (lead.priority === "high" || lead.stage === "negotiation" || lead.stage === "visit_done") return "hot";
  if (lead.priority === "medium" && hoursSinceCreation < 72) return "warm";
  if (lead.stage === "contacted" || lead.stage === "visit_scheduled") return "warm";
  return "cold";
};

// Visual SLA tracker: green <30min, amber <2h, red >2h since last touch.
export const getSLAStatus = (lead: LeadLike): { label: string; tone: "green" | "amber" | "red" } => {
  const ref = lead.last_contact_at || lead.created_at;
  const ms = Date.now() - new Date(ref).getTime();
  const mins = Math.floor(ms / 60000);
  let label: string;
  if (mins < 60) label = `${mins}min`;
  else if (mins < 60 * 24) label = `${Math.floor(mins / 60)}h`;
  else label = `${Math.floor(mins / (60 * 24))}d`;
  const tone: "green" | "amber" | "red" = mins < 30 ? "green" : mins < 120 ? "amber" : "red";
  return { label, tone };
};

export const SLA_TONE_CLASS: Record<"green" | "amber" | "red", string> = {
  green: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  amber: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  red: "bg-red-500/10 text-red-500 border-red-500/30",
};
