import { useQuery } from "@tanstack/react-query";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";

/**
 * Prontidão do lead (0 a 100): quão perto ele está de fechar.
 *
 * Leads do WhatsApp trazem a nota calculada pela Gabi (prazo, pagamento,
 * ticket, visita marcada, imóvel escolhido, pedido de corretor) — na linha
 * "Prontidão: NN/100" das notas e, ao vivo, pelo servidor da Gabi.
 * Os demais leads recebem uma nota pelos sinais do próprio pipeline.
 * O Pipeline ordena os cartões por essa nota: o corretor começa por quem
 * está pronto para comprar.
 */
export type Prontidao = { pontos: number; faixa: "alta" | "media" | "baixa"; motivos: string[]; fonte: "gabi" | "pipeline" };

type LeadLike = {
  stage?: string | null;
  priority?: string | null;
  budget_range?: string | null;
  property_interest?: string | null;
  email?: string | null;
  notes?: string | null;
  phone?: string | null;
  created_at?: string | null;
  last_contact_at?: string | null;
  next_follow_up_at?: string | null;
};

const ETAPA: Record<string, [number, string]> = {
  new: [0, ""],
  contacted: [10, "já em contato"],
  qualified: [18, "qualificado"],
  visit_scheduled: [30, "visita marcada"],
  visit_done: [40, "visitou"],
  proposal: [50, "proposta"],
  negotiation: [52, "em negociação"],
  documentation: [55, "documentação"],
};

const faixaDe = (p: number): Prontidao["faixa"] => (p >= 60 ? "alta" : p >= 30 ? "media" : "baixa");

export const digitos = (fone?: string | null) => String(fone || "").replace(/\D/g, "").slice(-11);

/** Nota escrita pela Gabi nas notas do lead ("Prontidão: 72/100 (alta) · ..."). */
export function prontidaoDasNotas(notas?: string | null): Prontidao | null {
  const m = String(notas || "").match(/Prontid[aã]o:\s*(\d{1,3})\/100(?:[^\n·]*)(?:·\s*([^\n]+))?/i);
  if (!m) return null;
  const pontos = Math.min(100, +m[1]);
  return { pontos, faixa: faixaDe(pontos), motivos: m[2] ? m[2].split(",").map((s) => s.trim()).filter(Boolean) : [], fonte: "gabi" };
}

export function prontidaoDoPipeline(l: LeadLike, agora = Date.now()): Prontidao {
  let p = 0;
  const motivos: string[] = [];
  const soma = (n: number, m?: string) => {
    p += n;
    if (m) motivos.push(m);
  };
  const [e, rot] = ETAPA[l.stage || "new"] ?? [12, ""];
  soma(e, rot || undefined);
  if (l.priority === "high") soma(20, "prioridade alta");
  else if (l.priority === "medium") soma(6);
  if (l.budget_range) soma(10, "orçamento informado");
  if (l.property_interest) soma(8, "imóvel de interesse");
  if (l.email) soma(3);
  const criado = l.created_at ? Date.parse(l.created_at) : 0;
  if (criado && agora - criado < 48 * 3600000) soma(10, "chegou nas últimas 48 h");
  const contato = l.last_contact_at ? Date.parse(l.last_contact_at) : 0;
  if (contato && agora - contato < 3 * 86400000) soma(6, "contato recente");
  if (l.next_follow_up_at && Date.parse(l.next_follow_up_at) - agora < 86400000) soma(4, "retorno marcado");
  if (criado && agora - criado > 30 * 86400000 && !contato) soma(-10, "parado há mais de 30 dias");
  const pontos = Math.max(0, Math.min(100, Math.round(p)));
  return { pontos, faixa: faixaDe(pontos), motivos: motivos.slice(0, 3), fonte: "pipeline" };
}

type ItemGabi = { fone: string; pontos: number; faixa: Prontidao["faixa"]; motivos: string[] };

/** Notas ao vivo da Gabi, por telefone. */
export function useProntidaoGabi() {
  return useQuery({
    queryKey: ["gabi-prontidao"],
    enabled: !!GABI_BASE,
    refetchInterval: 120000,
    retry: 0,
    queryFn: async () => {
      const r = await chamarPainel<{ itens: ItemGabi[] }>("/painel/leads/prontidao", { timeoutMs: 15000 });
      const m = new Map<string, ItemGabi>();
      for (const i of r.itens || []) m.set(digitos(i.fone), i);
      return m;
    },
  });
}

/** Nota final do lead: a maior entre a da Gabi (ao vivo ou nas notas) e a do pipeline. */
export function prontidaoDe(l: LeadLike, aoVivo?: Map<string, ItemGabi>): Prontidao {
  const pipe = prontidaoDoPipeline(l);
  if (["won", "lost"].includes(String(l.stage))) return { ...pipe, pontos: 0, faixa: "baixa" };
  const vivo = aoVivo?.get(digitos(l.phone));
  const gabi: Prontidao | null = vivo ? { pontos: vivo.pontos, faixa: vivo.faixa, motivos: vivo.motivos, fonte: "gabi" } : prontidaoDasNotas(l.notes);
  if (!gabi) return pipe;
  // Etapa do pipeline acima do que a Gabi viu (ex.: corretor já marcou proposta) também conta.
  const pontos = Math.min(100, Math.max(gabi.pontos, pipe.pontos));
  return { pontos, faixa: faixaDe(pontos), motivos: gabi.motivos.length ? gabi.motivos : pipe.motivos, fonte: "gabi" };
}

export const FAIXA_INFO: Record<Prontidao["faixa"], { label: string; barra: string; texto: string }> = {
  alta: { label: "Pronto", barra: "bg-emerald-600", texto: "text-emerald-700 dark:text-emerald-400" },
  media: { label: "Aquecendo", barra: "bg-amber-500", texto: "text-amber-700 dark:text-amber-400" },
  baixa: { label: "Início", barra: "bg-muted-foreground/50", texto: "text-muted-foreground" },
};
