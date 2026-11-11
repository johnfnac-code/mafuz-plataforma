/** Utilitários de exportação client-side: CSV e JSON. */

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(v: unknown): string {
  if (v == null) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Exporta um array de objetos como CSV (UTF-8 BOM, separador `;` p/ Excel BR). */
export function exportCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (!rows?.length) return;
  const cols = Array.from(rows.reduce((set, r) => { Object.keys(r).forEach((k) => set.add(k)); return set; }, new Set<string>()));
  const header = cols.map(csvCell).join(";");
  const body = rows.map((r) => cols.map((c) => csvCell(r[c])).join(";")).join("\n");
  const csv = "\ufeff" + header + "\n" + body;
  downloadBlob(filename.endsWith(".csv") ? filename : `${filename}.csv`, new Blob([csv], { type: "text/csv;charset=utf-8" }));
}

/** Exporta JSON formatado. */
export function exportJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  downloadBlob(filename.endsWith(".json") ? filename : `${filename}.json`, blob);
}

/** Timestamp curto p/ nomes de arquivo. */
export function tsTag() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
