import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface PaginationBarProps {
  /** Página atual, base 0. */
  currentPage: number;
  totalPages: number;
  /** Recebe a página em base 0, já dentro do intervalo válido. */
  onPageChange: (page: number) => void;
  /** Trava os controles enquanto a busca está em voo. */
  disabled?: boolean;
  className?: string;
}

/** Quantos números cabem na barra antes de precisarmos das reticências. */
const MAX_SLOTS = 7;

/**
 * Janela de páginas com reticências: sempre a primeira, a última e a atual com
 * um vizinho de cada lado. Perto das pontas a janela estica para o lado oposto,
 * senão a barra encolheria e mudaria de largura a cada clique.
 */
export function pageWindow(current: number, total: number): (number | "gap")[] {
  if (total <= MAX_SLOTS) return Array.from({ length: total }, (_, i) => i);

  let left = Math.max(1, current - 1);
  let right = Math.min(total - 2, current + 1);
  if (current <= 2) right = 3;
  if (current >= total - 3) left = total - 4;

  const out: (number | "gap")[] = [0];
  if (left > 1) out.push("gap");
  for (let i = left; i <= right; i++) out.push(i);
  if (right < total - 2) out.push("gap");
  out.push(total - 1);
  return out;
}

/**
 * Paginação numerada com salto direto. Com 100+ páginas, "Anterior/Próxima"
 * sozinhos obrigam a percorrer o catálogo de um em um.
 */
const PaginationBar = ({ currentPage, totalPages, onPageChange, disabled, className = "" }: PaginationBarProps) => {
  const jumpId = useId();
  const [draft, setDraft] = useState("");

  // A página também muda por fora (clique num número, filtro que reseta para a
  // primeira): o campo volta a mostrar a página atual em vez de um valor velho.
  useEffect(() => setDraft(""), [currentPage]);

  if (totalPages <= 1) return null;

  const slots = pageWindow(currentPage, totalPages);

  const jump = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(draft, 10);
    if (!Number.isFinite(n)) return;
    onPageChange(Math.min(Math.max(n, 1), totalPages) - 1);
    setDraft("");
  };

  return (
    <nav aria-label="Paginação" className={`flex flex-col items-center gap-3 ${className}`}>
      <div className="flex items-center justify-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 0 || disabled}
          className="rounded-full gap-1.5"
          aria-label="Página anterior"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Anterior</span>
        </Button>

        {/* Números só no desktop; no mobile não cabem e viram "3 / 114". */}
        <div className="hidden sm:flex items-center gap-1">
          {slots.map((slot, i) =>
            slot === "gap" ? (
              <span key={`gap-${i}`} className="px-1 text-muted-foreground select-none" aria-hidden="true">…</span>
            ) : (
              <Button
                key={slot}
                variant={slot === currentPage ? "default" : "ghost"}
                size="sm"
                onClick={() => onPageChange(slot)}
                disabled={disabled}
                aria-label={`Página ${slot + 1}`}
                aria-current={slot === currentPage ? "page" : undefined}
                className={`rounded-none h-9 min-w-9 px-3 tabular-nums ${slot === currentPage ? "" : "text-muted-foreground"}`}
              >
                {slot + 1}
              </Button>
            )
          )}
        </div>

        <span className="sm:hidden text-sm text-muted-foreground px-2 tabular-nums">
          {currentPage + 1} <span className="text-muted-foreground/50">/</span> {totalPages}
        </span>

        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages - 1 || disabled}
          className="rounded-full gap-1.5"
          aria-label="Próxima página"
        >
          <span className="hidden sm:inline">Próxima</span>
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {totalPages > MAX_SLOTS && (
        <form onSubmit={jump} className="flex items-center gap-2">
          <label htmlFor={jumpId} className="text-xs text-muted-foreground">Ir para a página</label>
          <Input
            id={jumpId}
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
            placeholder={String(currentPage + 1)}
            aria-label={`Ir para a página, de 1 a ${totalPages}`}
            className="h-9 w-16 rounded-full text-center tabular-nums"
          />
          <span className="text-xs text-muted-foreground">de {totalPages}</span>
          <Button type="submit" variant="outline" size="sm" disabled={disabled || draft === ""} className="rounded-full h-9">
            Ir
          </Button>
        </form>
      )}
    </nav>
  );
};

export default PaginationBar;
