/**
 * Funil com valores: VGV em cada etapa, comissão potencial e previsão
 * ponderada pela chance de fechamento de cada etapa.
 *
 * O valor de cada lead vem da faixa de orçamento (painel, site, Imoview:
 * "R$ 1.200.000 a R$ 2.000.000", "R$ 2M - 5M", "Até R$ 500K", "até R$ 3 mi"),
 * pelo ponto médio da faixa. Lead sem faixa não entra na soma e aparece
 * como "sem valor". Locação usa o aluguel mensal (não soma ao VGV de venda).
 */

const MIL = 1000;
const MI = 1000000;

/** "R$ 1.200.000", "1,2 mi", "500K", "2M", "3 milhões", "800 mil" → número. */
export function numeroBR(txt: string): number | null {
  const t = txt.toLowerCase().replace(/r\$\s*/g, "").trim();
  const m = t.match(/(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)\s*(mil\b|mi(?:lh[õo]es|lh[aã]o)?|m\b|k\b)?/);
  if (!m) return null;
  let n = Number(m[1].includes(".") && !m[1].includes(",") && /\.\d{3}/.test(m[1]) ? m[1].replace(/\./g, "") : m[1].replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const suf = m[2] || "";
  if (/^mil$|^k$/.test(suf)) n *= MIL;
  else if (/^mi|^m$/.test(suf)) n *= MI;
  return n > 0 ? n : null;
}

/** Valor estimado do lead (ponto médio da faixa), ou null. */
export function valorDoLead(budget?: string | null): number | null {
  const b = String(budget || "").trim();
  if (!b) return null;
  const partes = b
    .split(/\s+(?:a|at[ée]|-|—|–)\s+|\s*[-—–]\s*/i)
    .map((p) => p.trim())
    .filter((p) => p && p !== "—");
  // Sufixo compartilhado: "R$ 1M - 2M" ou "R$ 500K - 1M".
  const nums = partes.map(numeroBR).filter((x): x is number => x !== null);
  if (!nums.length) return null;
  if (/acima de/i.test(b)) return nums[0] * 1.2;
  if (/^at[ée]/i.test(b) && nums.length === 1) return nums[0] * 0.8;
  if (nums.length === 1) return nums[0];
  return (Math.min(...nums) + Math.max(...nums)) / 2;
}

/** Chance de fechamento por etapa (padrão da MAFUZ; etapas novas ficam em 10%). */
export const CHANCE_PADRAO: Record<string, number> = {
  new: 0.05,
  contacted: 0.1,
  visit_scheduled: 0.2,
  visit_done: 0.35,
  negotiation: 0.6,
  documentation: 0.85,
  won: 1,
  lost: 0,
};

export const chanceDaEtapa = (etapa: string, perdido = false, ganho = false) =>
  ganho ? 1 : perdido ? 0 : CHANCE_PADRAO[etapa] ?? 0.1;

export type ResumoValores = { vgv: number; comValor: number; semValor: number; previsao: number };

export function somarEtapa(leads: { budget_range?: string | null; interest?: string | null }[], chance: number, comissao: number): ResumoValores {
  let vgv = 0;
  let comValor = 0;
  for (const l of leads) {
    if (/rent|alug|loca/i.test(String(l.interest || ""))) continue; // locação não soma ao VGV
    const v = valorDoLead(l.budget_range);
    if (v) {
      vgv += v;
      comValor++;
    }
  }
  return { vgv, comValor, semValor: leads.length - comValor, previsao: vgv * chance * comissao };
}

export const brlCurto = (v: number) => {
  if (!v) return "R$ 0";
  if (v >= MI) return `R$ ${(v / MI).toLocaleString("pt-BR", { maximumFractionDigits: v >= 100 * MI ? 0 : 1 })} mi`;
  if (v >= MIL) return `R$ ${Math.round(v / MIL).toLocaleString("pt-BR")} mil`;
  return `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
};

const CHAVE = "mafuz-comissao-pct";
export const lerComissao = (): number => {
  try {
    const v = Number(localStorage.getItem(CHAVE));
    return v > 0 && v <= 20 ? v : 5;
  } catch {
    return 5;
  }
};
export const salvarComissao = (pct: number) => {
  try {
    localStorage.setItem(CHAVE, String(pct));
  } catch {
    /* navegação privada */
  }
};
