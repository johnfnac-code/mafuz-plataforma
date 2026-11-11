import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

interface IntroAnimationProps {
  onComplete: () => void;
}

const LETRAS = ["M", "A", "F", "U", "Z"];

/**
 * Abertura da MAFUZ (uma vez por sessão).
 * Fundo preto; o monograma M se desenha em traço fino com um brilho que percorre o traço,
 * as letras do nome surgem uma a uma, a linha se abre e a cortina sobe revelando o site.
 * Clique ou tecla pulam a abertura; com "reduzir movimento" ela é quase instantânea.
 */
const IntroAnimation = ({ onComplete }: IntroAnimationProps) => {
  const [saindo, setSaindo] = useState(false);

  useEffect(() => {
    const reduz = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const duracao = reduz ? 400 : 3200;
    const t1 = setTimeout(() => setSaindo(true), duracao);
    const pular = () => setSaindo(true);
    window.addEventListener("keydown", pular, { once: true });
    return () => {
      clearTimeout(t1);
      window.removeEventListener("keydown", pular);
    };
  }, []);

  useEffect(() => {
    if (!saindo) return;
    const t = setTimeout(onComplete, 900);
    return () => clearTimeout(t);
  }, [saindo, onComplete]);

  return (
    <AnimatePresence>
      {!saindo && (
        <motion.div
          key="intro"
          initial={{ y: 0 }}
          exit={{ y: "-100%" }}
          transition={{ duration: 0.9, ease: [0.76, 0, 0.24, 1] }}
          onClick={() => setSaindo(true)}
          className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#050505] text-[#F8F7F4]"
          aria-hidden
        >
          {/* halo muito sutil atrás do monograma */}
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 2.4, ease: "easeOut" }}
            className="pointer-events-none absolute h-[60vmin] w-[60vmin] rounded-full bg-[radial-gradient(circle,rgba(248,247,244,0.07)_0%,rgba(248,247,244,0)_65%)]"
          />

          <svg viewBox="0 0 100 100" className="relative h-24 w-24 md:h-32 md:w-32" fill="none">
            <defs>
              <linearGradient id="intro-brilho" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0%" stopColor="#F8F7F4" stopOpacity="0" />
                <stop offset="50%" stopColor="#FFFFFF" stopOpacity="1" />
                <stop offset="100%" stopColor="#F8F7F4" stopOpacity="0" />
              </linearGradient>
            </defs>
            <motion.path
              d="M18 90V10L50 66L82 10V90"
              stroke="#F8F7F4"
              strokeWidth={1.6}
              strokeLinecap="square"
              initial={{ pathLength: 0, opacity: 0.4 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.5, ease: [0.65, 0, 0.35, 1] }}
            />
            <motion.path
              d="M18 90V10L50 66L82 10V90"
              stroke="url(#intro-brilho)"
              strokeWidth={2.4}
              strokeLinecap="square"
              initial={{ pathLength: 0.12, pathOffset: 0, opacity: 0 }}
              animate={{ pathOffset: 1, opacity: [0, 1, 1, 0] }}
              transition={{ duration: 1.6, delay: 1.2, ease: "easeInOut" }}
            />
          </svg>

          <div className="relative mt-8 flex pl-[0.6em] font-display text-2xl font-extralight uppercase tracking-[0.6em] md:text-3xl">
            {LETRAS.map((l, i) => (
              <motion.span
                key={i}
                initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ duration: 0.7, delay: 1.1 + i * 0.09 }}
              >
                {l}
              </motion.span>
            ))}
          </div>

          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1, delay: 1.7, ease: [0.65, 0, 0.35, 1] }}
            className="mt-6 h-px w-40 origin-center bg-[#F8F7F4]/35 md:w-56"
          />
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 2.1 }}
            className="mt-5 pl-[0.5em] font-display text-[10px] uppercase tracking-[0.5em] text-[#F8F7F4]/55 md:text-[11px]"
          >
            Imóveis de luxo
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default IntroAnimation;
