import { origemDoLead, type OrigemLead } from "@/lib/origemLead";

/**
 * Cliente único entre origens.
 *
 * O mesmo cliente pode chegar pelo Imoview, pelo site, pelo WhatsApp da Gabi e
 * pelo Meta Ads, e cada entrada vira uma linha em agency_leads. A chave do
 * cliente é o telefone normalizado: DDD + 8 últimos dígitos, sem o 55 e sem o
 * 9 extra (o WhatsApp às vezes omite), igual à regra da Gabi.
 */
export const chaveFone = (fone?: string | null): string => {
  let d = String(fone || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : d;
};

export type LeadComFone = { id: string; phone: string; source?: string | null; created_at: string; email?: string | null };

/** Chave do cliente: telefone; sem telefone válido, o e-mail; sem nada, o próprio lead. */
export const chaveCliente = (l: LeadComFone) => {
  const f = chaveFone(l.phone);
  if (f.length >= 10) return `f:${f}`;
  if (l.email) return `e:${l.email.trim().toLowerCase()}`;
  return `l:${l.id}`;
};

export type GrupoCliente<T extends LeadComFone> = { chave: string; principal: T; leads: T[]; origens: OrigemLead[] };

/**
 * Agrupa os leads por cliente. O principal é o mais recente (é ele que aparece
 * na lista); as outras entradas viram os chips "também veio por".
 */
export function agruparPorCliente<T extends LeadComFone>(leads: T[]): GrupoCliente<T>[] {
  const mapa = new Map<string, T[]>();
  for (const l of leads) {
    const k = chaveCliente(l);
    const lista = mapa.get(k);
    if (lista) lista.push(l);
    else mapa.set(k, [l]);
  }
  const grupos: GrupoCliente<T>[] = [];
  for (const [chave, lista] of mapa) {
    const ordenada = [...lista].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const origens = [...new Set(ordenada.map((l) => origemDoLead(l.source)))];
    grupos.push({ chave, principal: ordenada[0], leads: ordenada, origens });
  }
  return grupos;
}

/** Para cada lead, as outras origens em que o mesmo cliente aparece. */
export function outrasOrigens<T extends LeadComFone>(leads: T[]): Map<string, OrigemLead[]> {
  const out = new Map<string, OrigemLead[]>();
  for (const g of agruparPorCliente(leads)) {
    if (g.leads.length < 2) continue;
    for (const l of g.leads) {
      const minha = origemDoLead(l.source);
      const outras = [...new Set(g.leads.filter((x) => x.id !== l.id).map((x) => origemDoLead(x.source)))].filter((o) => o !== minha || g.leads.filter((x) => origemDoLead(x.source) === o).length > 1);
      out.set(l.id, outras);
    }
  }
  return out;
}
