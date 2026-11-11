import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { consentimento, definirConsentimento, paginaVista, rastreamentoConfigurado } from "@/lib/rastreamento";

/**
 * Aviso de cookies (LGPD) e medição de página vista a cada rota.
 * Só aparece quando o GA4 ou o Meta Pixel estão configurados.
 */
const ConsentimentoCookies = () => {
  const local = useLocation();
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (!rastreamentoConfigurado() || consentimento()) return;
    const t = setTimeout(() => setAberto(true), 2500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    paginaVista(local.pathname + local.search);
  }, [local.pathname, local.search]);

  const escolher = (v: "sim" | "nao") => {
    definirConsentimento(v);
    setAberto(false);
  };

  return (
    <AnimatePresence>
      {aberto && (
        <motion.div
          role="dialog"
          aria-label="Cookies"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-2xl flex-col gap-4 border border-border bg-card p-5 shadow-[var(--shadow-elegant)] sm:flex-row sm:items-center"
        >
          <p className="flex-1 text-[13px] leading-relaxed text-muted-foreground">
            Usamos cookies para medir as visitas e melhorar o site. Você pode aceitar ou recusar.{" "}
            <a href="/institucional/privacidade" className="text-foreground underline underline-offset-4">Privacidade</a>
          </p>
          <div className="flex gap-2">
            <button onClick={() => escolher("nao")} className="h-10 flex-1 border border-border px-4 text-xs uppercase tracking-[0.16em] hover:border-foreground/60 sm:flex-none">
              Recusar
            </button>
            <button onClick={() => escolher("sim")} className="h-10 flex-1 bg-foreground px-4 text-xs uppercase tracking-[0.16em] text-background hover:bg-graphite sm:flex-none">
              Aceitar
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ConsentimentoCookies;
