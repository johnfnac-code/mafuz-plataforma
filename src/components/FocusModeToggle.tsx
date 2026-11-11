/**
 * Alternador de tema claro/escuro. Usado na Navbar (só ícone) e nas
 * configurações do painel (com rótulo).
 */

import { AnimatePresence, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useTema } from "@/lib/theme";

type FocusModeToggleProps = {
  iconOnly?: boolean;
  className?: string;
};

export default function FocusModeToggle({ iconOnly = false, className = "" }: FocusModeToggleProps) {
  const { tema, alternar } = useTema();
  const escuro = tema === "dark";
  const rotulo = escuro ? "Ativar modo claro" : "Ativar modo escuro";

  return (
    <button
      type="button"
      onClick={alternar}
      title={rotulo}
      aria-label={rotulo}
      aria-pressed={escuro}
      className={`relative inline-flex items-center justify-center gap-2 overflow-hidden transition-colors ${
        iconOnly
          ? "h-10 w-10"
          : "h-10 border border-border px-4 font-display text-[11px] uppercase tracking-[0.2em] hover:border-foreground/60"
      } ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={tema}
          initial={{ y: 12, opacity: 0, rotate: -30 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: -12, opacity: 0, rotate: 30 }}
          transition={{ duration: 0.25 }}
          className="inline-flex"
        >
          {escuro ? <Moon className="h-4 w-4" strokeWidth={1.5} /> : <Sun className="h-4 w-4" strokeWidth={1.5} />}
        </motion.span>
      </AnimatePresence>
      {!iconOnly && <span>{escuro ? "Escuro" : "Claro"}</span>}
    </button>
  );
}
