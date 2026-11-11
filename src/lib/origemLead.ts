/**
 * De onde veio o lead: Imoview (CRM), Site (formulários, agenda, calculadora,
 * curadoria) ou WhatsApp (atendimento da Gabi). O campo `source` de
 * agency_leads guarda o canal detalhado; aqui ele vira uma das quatro origens.
 */
export type OrigemLead = "imoview" | "site" | "whatsapp" | "meta" | "manual";

const WHATS = ["whatsapp_gabi", "whatsapp_captacao", "whatsapp", "gabi"];
const META = ["meta_lead_ads", "meta"];

export function origemDoLead(source?: string | null): OrigemLead {
  const s = String(source || "").toLowerCase();
  if (s === "imoview") return "imoview";
  if (s.startsWith("meta")) return "meta";
  if (WHATS.includes(s) || s.startsWith("whatsapp")) return "whatsapp";
  if (!s || s === "manual") return "manual";
  return "site";
}

/** Cor de cada origem (variável CSS com versão clara e escura, validada para daltonismo). */
export const COR_ORIGEM: Record<OrigemLead, string> = {
  imoview: "var(--origem-imoview)",
  site: "var(--origem-site)",
  whatsapp: "var(--origem-whatsapp)",
  meta: "var(--origem-meta)",
  manual: "var(--origem-manual)",
};

/* O texto fica sempre em tinta; a cor da origem vai só no marcador (dot). */
export const ORIGEM_INFO: Record<OrigemLead, { label: string; chip: string; dot: string }> = {
  imoview: { label: "Imoview", chip: "border-border text-foreground bg-transparent", dot: "bg-[var(--origem-imoview)]" },
  site: { label: "Site", chip: "border-border text-foreground bg-transparent", dot: "bg-[var(--origem-site)]" },
  whatsapp: { label: "WhatsApp · Gabi", chip: "border-border text-foreground bg-transparent", dot: "bg-[var(--origem-whatsapp)]" },
  meta: { label: "Meta Ads", chip: "border-border text-foreground bg-transparent", dot: "bg-[var(--origem-meta)]" },
  manual: { label: "Manual", chip: "border-border text-muted-foreground bg-transparent", dot: "bg-[var(--origem-manual)]" },
};

const CANAL: Record<string, string> = {
  imoview: "Atendimento no Imoview",
  whatsapp_gabi: "Conversa com a Gabi",
  whatsapp_captacao: "Captação com a Gabi",
  site_captacao: "Captação pelo site",
  site_property: "Ficha do imóvel",
  agendar_visita: "Agendar visita",
  vitrine: "Card do imóvel",
  calculadora: "Calculadora de valor",
  contato: "Contato",
  curadoria_24h: "Curadoria 24 h",
  buscar_24h: "Curadoria 24 h",
  anuncie: "Anuncie na MAFUZ",
  meta_lead_ads: "Formulário do Meta Ads",
  manual: "Cadastro manual",
};

export const canalDetalhado = (source?: string | null) => CANAL[String(source || "")] || String(source || "—").replace(/_/g, " ");

/** Filtro PostgREST por origem (para usar no `.or()` / `.in()`). */
export function aplicarFiltroOrigem<T extends { eq: any; in: any; not: any }>(q: T, origem: OrigemLead | "all"): T {
  if (origem === "all") return q;
  if (origem === "imoview") return q.eq("source", "imoview");
  if (origem === "whatsapp") return q.in("source", WHATS);
  if (origem === "manual") return q.eq("source", "manual");
  if (origem === "meta") return q.in("source", META);
  return q.not("source", "in", `(${["imoview", "manual", ...WHATS, ...META].join(",")})`);
}

export const dataHora = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" })} · ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};
