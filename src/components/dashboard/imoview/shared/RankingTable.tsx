import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search } from "lucide-react";

export interface RankingColumn<T> {
  key: keyof T | string;
  header: string;
  align?: "left" | "right" | "center";
  render?: (row: T) => React.ReactNode;
  className?: string;
}

interface RankingTableProps<T> {
  rows: T[];
  columns: RankingColumn<T>[];
  searchPlaceholder?: string;
  /** Função de filtro custom (default: busca em todas as strings). */
  filterFn?: (row: T, q: string) => boolean;
  pageSize?: number;
  caption?: string;
  emptyText?: string;
}

export function RankingTable<T extends Record<string, any>>({
  rows, columns, searchPlaceholder = "Pesquisar…", filterFn,
  pageSize = 5, caption, emptyText = "Nenhum registro",
}: RankingTableProps<T>) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(pageSize);

  const filtered = useMemo(() => {
    if (!q.trim()) return rows;
    const term = q.toLowerCase();
    if (filterFn) return rows.filter((r) => filterFn(r, term));
    return rows.filter((r) =>
      Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(term)),
    );
  }, [rows, q, filterFn]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const current = useMemo(
    () => filtered.slice((page - 1) * size, page * size),
    [filtered, page, size],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder={searchPlaceholder}
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            className="pl-8 h-8 text-xs"
          />
        </div>
        <select
          value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}
          className="h-8 text-xs rounded-md border border-input bg-background px-2"
          aria-label="Itens por página"
        >
          <option value={5}>5</option>
          <option value={10}>10</option>
          <option value={20}>20</option>
        </select>
      </div>

      <div className="rounded-md border border-border overflow-hidden">
        <Table>
          {caption && <caption className="sr-only">{caption}</caption>}
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead
                  key={String(c.key)}
                  className={`text-[11px] uppercase tracking-wider ${c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : ""}`}
                >
                  {c.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {current.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="text-center text-sm text-muted-foreground py-6">
                  {emptyText}
                </TableCell>
              </TableRow>
            ) : current.map((row, idx) => (
              <TableRow key={idx}>
                {columns.map((c) => (
                  <TableCell
                    key={String(c.key)}
                    className={`${c.align === "right" ? "text-right tabular-nums" : c.align === "center" ? "text-center" : ""} ${c.className ?? ""}`}
                  >
                    {c.render ? c.render(row) : String(row[c.key as keyof T] ?? "")}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Exibindo {(page - 1) * size + 1}–{Math.min(page * size, filtered.length)} de {filtered.length}
        </span>
        <div className="flex items-center gap-1">
          <button
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded hover:bg-muted disabled:opacity-40"
            disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
          >‹</button>
          <span>{page}/{totalPages}</span>
          <button
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded hover:bg-muted disabled:opacity-40"
            disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >›</button>
        </div>
      </div>
    </div>
  );
}

export default RankingTable;
