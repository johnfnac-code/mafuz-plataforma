/**
 * Dados que entram pelo site da MAFUZ (mafuz.site), separados do Imoview.
 * Cada lead do site é classificado pelo canal em que nasceu e pela campanha
 * (UTM) que trouxe a pessoa. É o lado "site" do painel de controle.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as unknown as SupabaseClient;

export type LeadSite = {
  id: string;
  name: string | null;
  phone?: string | null;
  origin: string | null;
  origin_section: string | null;
  contact_type: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  property_id: string | null;
  notes: string | null;
  created_at: string;
};

export type AnuncioSite = { id: string; title: string | null; neighborhood: string | null; status: string; source: string | null; created_at: string };

export const CANAIS = [
  "Agendar visita",
  "Calculadora de valor",
  "Anuncie na Mafuz",
  "Curadoria 24h",
  "Pedido de ligação",
  "Contato",
  "Chat da Gabi",
  "Outros",
] as const;
export type Canal = (typeof CANAIS)[number];

const tem = (v: string | null | undefined, re: RegExp) => !!v && re.test(v.toLowerCase());

export function canalDoLead(l: Pick<LeadSite, "origin" | "origin_section" | "contact_type">): Canal {
  const o = `${l.origin || ""} ${l.origin_section || ""}`;
  const t = l.contact_type || "";
  if (tem(t, /visit/) || tem(o, /agendar|schedule_visit|visita/)) return "Agendar visita";
  if (tem(t, /valuation|avalia/) || tem(o, /calculadora|avalia/)) return "Calculadora de valor";
  if (tem(t, /listing|anunc|sell/) || tem(o, /anunc|venda-seu|sell|listing/)) return "Anuncie na Mafuz";
  if (tem(t, /briefing|search/) || tem(o, /24h|briefing|curadoria|busca/)) return "Curadoria 24h";
  if (tem(t, /callback/)) return "Pedido de ligação";
  if (tem(t, /contact|contato/) || tem(o, /contato|contact/)) return "Contato";
  if (tem(o, /chat|gabi|mercado/)) return "Chat da Gabi";
  return "Outros";
}

export function campanhaDoLead(l: Pick<LeadSite, "utm_source" | "utm_medium">): string {
  const s = (l.utm_source || "").toLowerCase();
  if (!s) return "Direto / orgânico";
  if (/whats|gabi/.test(s)) return "WhatsApp · Gabi";
  if (/insta|ig\b/.test(s)) return "Instagram";
  if (/face|meta|fb/.test(s)) return "Meta Ads";
  if (/google/.test(s)) return /cpc|ads|paid/.test((l.utm_medium || "").toLowerCase()) ? "Google Ads" : "Google";
  return l.utm_source!;
}

export interface ResumoSite {
  total30: number;
  total7: number;
  hoje: number;
  porCanal: [Canal, number][];
  porCampanha: [string, number][];
  porDia: { dia: string; n: number }[];
  recentes: (LeadSite & { canal: Canal; campanha: string })[];
  anuncios: { total30: number; pendentes: number; aprovados: number; recentes: AnuncioSite[] };
}

const diaISO = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function resumirSite(leads: LeadSite[], anuncios: AnuncioSite[], agora = new Date()): ResumoSite {
  const t = (s: string) => Date.parse(s);
  const d30 = agora.getTime() - 30 * 86400000;
  const d7 = agora.getTime() - 7 * 86400000;
  const hoje = diaISO(agora);
  const l30 = leads.filter((l) => t(l.created_at) >= d30);
  const conta = <K extends string>(itens: K[]) => {
    const m = new Map<K, number>();
    for (const k of itens) m.set(k, (m.get(k) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const porDia: { dia: string; n: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const k = diaISO(new Date(agora.getTime() - i * 86400000));
    porDia.push({ dia: k, n: l30.filter((l) => diaISO(new Date(l.created_at)) === k).length });
  }
  const a30 = anuncios.filter((a) => t(a.created_at) >= d30);
  return {
    total30: l30.length,
    total7: leads.filter((l) => t(l.created_at) >= d7).length,
    hoje: leads.filter((l) => diaISO(new Date(l.created_at)) === hoje).length,
    porCanal: conta(l30.map((l) => canalDoLead(l))),
    porCampanha: conta(l30.map((l) => campanhaDoLead(l))),
    porDia,
    recentes: [...leads]
      .sort((a, b) => t(b.created_at) - t(a.created_at))
      .slice(0, 12)
      .map((l) => ({ ...l, canal: canalDoLead(l), campanha: campanhaDoLead(l) })),
    anuncios: {
      total30: a30.length,
      pendentes: anuncios.filter((a) => a.status === "pending" || a.status === "pending_approval").length,
      aprovados: a30.filter((a) => a.status === "approved").length,
      recentes: [...anuncios].sort((a, b) => t(b.created_at) - t(a.created_at)).slice(0, 5),
    },
  };
}

export async function carregarSite(): Promise<ResumoSite> {
  const desde = new Date(Date.now() - 90 * 86400000).toISOString();
  const [l, a] = await Promise.all([
    Promise.resolve(
      db
        .from("leads")
        .select("id, name, origin, origin_section, contact_type, utm_source, utm_medium, utm_campaign, property_id, notes, created_at")
        .gte("created_at", desde)
        .order("created_at", { ascending: false })
        .limit(1000),
    ).catch(() => ({ data: [] })),
    Promise.resolve(
      db.from("pending_listings").select("id, title, neighborhood, status, source, created_at").gte("created_at", desde).order("created_at", { ascending: false }).limit(500),
    ).catch(() => ({ data: [] })),
  ]);
  return resumirSite(((l as { data: LeadSite[] | null }).data || []) as LeadSite[], ((a as { data: AnuncioSite[] | null }).data || []) as AnuncioSite[]);
}
