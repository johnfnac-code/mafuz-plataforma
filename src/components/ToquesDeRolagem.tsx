import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { motion, useScroll, useSpring } from "framer-motion";

/**
 * Toques de rolagem do site público:
 *  · rolagem nativa do navegador (a rolagem com inércia e o cursor customizado
 *    saíram: deixavam a navegação lenta);
 *  · âncoras (#busca) com rolagem suave e desconto do menu fixo;
 *  · fio de progresso no topo da página.
 */
const ToquesDeRolagem = () => {
  const local = useLocation();
  const noPainel = /^\/(painel|login|acesso-corretor|reset-password|auth)/.test(local.pathname);
  const { scrollYProgress } = useScroll();
  const progresso = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });

  useEffect(() => {
    if (noPainel) return;
    const clique = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href^='#']") as HTMLAnchorElement | null;
      const href = a?.getAttribute("href") || "";
      if (!a || href.length < 2) return;
      const alvo = document.querySelector(href);
      if (alvo) {
        e.preventDefault();
        window.scrollTo({ top: alvo.getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" });
      }
    };
    document.addEventListener("click", clique);
    return () => document.removeEventListener("click", clique);
  }, [noPainel]);

  if (noPainel) return null;
  return (
    <motion.div
      aria-hidden
      style={{ scaleX: progresso }}
      className="fixed inset-x-0 top-0 z-[70] h-[2px] origin-left bg-foreground/80 mix-blend-difference"
    />
  );
};

export default ToquesDeRolagem;
