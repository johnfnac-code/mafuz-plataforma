// Util pequeno para parsear "R$ 10.000,00" → 10000
export function parseBRL(v: string | undefined | null): number {
  if (!v) return 0;
  const s = String(v).replace(/[R$\s.]/g, "").replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

export function formatBRL(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

export function formatNumber(n: number): string {
  return n.toLocaleString("pt-BR");
}

/**
 * Abrevia números grandes para caber em cards/charts:
 * 4_500_000_000 → "4,5 BI"
 * 12_300_000    → "12,3 MI"
 * 845_000       → "845 mil"
 * 999           → "999"
 */
export function formatCompactNumber(n: number, opts: { decimals?: number } = {}): string {
  const d = opts.decimals ?? 1;
  const abs = Math.abs(n);
  const fmt = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: d });
  if (abs >= 1_000_000_000) return `${fmt(n / 1_000_000_000)} BI`;
  if (abs >= 1_000_000) return `${fmt(n / 1_000_000)} MI`;
  if (abs >= 10_000) return `${fmt(n / 1_000)} mil`;
  return n.toLocaleString("pt-BR");
}

/**
 * Versão monetária abreviada — sempre com prefixo R$.
 * 4_500_000_000 → "R$ 4,5 BI"
 */
export function formatCompactBRL(n: number, opts: { decimals?: number } = {}): string {
  const d = opts.decimals ?? 1;
  const abs = Math.abs(n);
  const fmt = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: d });
  if (abs >= 1_000_000_000) return `R$ ${fmt(n / 1_000_000_000)} BI`;
  if (abs >= 1_000_000) return `R$ ${fmt(n / 1_000_000)} MI`;
  if (abs >= 10_000) return `R$ ${fmt(n / 1_000)} mil`;
  return formatBRL(n);
}

/** Sufixo curto para tooltips de gráficos. */
export function compactTickBRL(n: number): string {
  return formatCompactBRL(n, { decimals: 1 });
}
export function compactTick(n: number): string {
  return formatCompactNumber(n, { decimals: 1 });
}
