import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import Lenis from "lenis";

/**
 * Toques de rolagem do site público:
 *  · rolagem suave com inércia (Lenis), desligada no painel e com "reduzir movimento";
 *  · fio de progresso no topo da página;
 *  · cursor MAFUZ no computador: um anel que cresce sobre links e mostra "Ver" nas fotos.
 */
const ToquesDeRolagem = () => {
  const local = useLocation();
  const reduce = useReducedMotion();
  const noPainel = /^\/(painel|login|acesso-corretor|reset-password|auth)/.test(local.pathname);
  const { scrollYProgress } = useScroll();
  const progresso = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });

  // Rolagem suave
  useEffect(() => {
    if (reduce || noPainel) return;
    const lenis = new Lenis({ duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4), smoothWheel: true, wheelMultiplier: 0.95 });
    (window as unknown as { __mafuzLenis?: Lenis }).__mafuzLenis = lenis;
    let raf = 0;
    const loop = (t: number) => {
      lenis.raf(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    // âncoras (#busca) com o mesmo movimento
    const clique = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href^='#']") as HTMLAnchorElement | null;
      if (!a) return;
      const alvo = document.querySelector(a.getAttribute("href") || "");
      if (alvo) {
        e.preventDefault();
        lenis.scrollTo(alvo as HTMLElement, { offset: -90 });
      }
    };
    document.addEventListener("click", clique);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("click", clique);
      lenis.destroy();
      delete (window as unknown as { __mafuzLenis?: Lenis }).__mafuzLenis;
    };
  }, [reduce, noPainel]);

  if (noPainel) return null;
  return (
    <>
      <motion.div
        aria-hidden
        style={{ scaleX: progresso }}
        className="fixed inset-x-0 top-0 z-[70] h-[2px] origin-left bg-foreground/80 mix-blend-difference"
      />
      {!reduce && <CursorMafuz />}
    </>
  );
};

const CursorMafuz = () => {
  const [ativo, setAtivo] = useState(false);
  const [modo, setModo] = useState<"normal" | "link" | "ver">("normal");
  const x = useSpring(-100, { stiffness: 500, damping: 40, mass: 0.4 });
  const y = useSpring(-100, { stiffness: 500, damping: 40, mass: 0.4 });
  const visivel = useRef(false);

  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    setAtivo(true);
    const mover = (e: PointerEvent) => {
      x.set(e.clientX);
      y.set(e.clientY);
      if (!visivel.current) {
        visivel.current = true;
        document.documentElement.classList.add("cursor-mafuz");
      }
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest?.("[data-cursor='ver'], a[href*='/imovel/']")) setModo("ver");
      else if (alvo?.closest?.("a, button, [role='button'], input, select, textarea, label")) setModo("link");
      else setModo("normal");
    };
    const sair = () => {
      visivel.current = false;
      document.documentElement.classList.remove("cursor-mafuz");
      x.set(-100);
      y.set(-100);
    };
    window.addEventListener("pointermove", mover, { passive: true });
    document.addEventListener("pointerleave", sair);
    return () => {
      window.removeEventListener("pointermove", mover);
      document.removeEventListener("pointerleave", sair);
      document.documentElement.classList.remove("cursor-mafuz");
    };
  }, [x, y]);

  if (!ativo) return null;
  const tamanho = modo === "ver" ? 76 : modo === "link" ? 44 : 14;
  return (
    <motion.div
      aria-hidden
      style={{ x, y }}
      className="pointer-events-none fixed left-0 top-0 z-[80] mix-blend-difference"
    >
      <motion.div
        animate={{ width: tamanho, height: tamanho, opacity: 1 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
        className={`flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${
          modo === "normal" ? "bg-white" : "border border-white bg-white/0"
        }`}
      >
        {modo === "ver" && <span className="font-display text-[10px] uppercase tracking-[0.25em] text-white">Ver</span>}
      </motion.div>
    </motion.div>
  );
};

export default ToquesDeRolagem;
