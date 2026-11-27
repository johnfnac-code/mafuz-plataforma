import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { LOGO_ANIM } from "@/components/BrandLogo";

interface IntroAnimationProps {
  onComplete: () => void;
}

const EASE = [0.65, 0, 0.35, 1] as const;

/**
 * Abertura da MAFUZ (uma vez por sessão), com a logo oficial.
 * Fundo preto; o monograma M se desenha traço a traço (hastes e diagonais, na ordem do traçado),
 * um brilho atravessa o M, o nome MAFUZ surge letra a letra, a linha se abre e a cortina sobe.
 * Clique ou tecla pulam a abertura; com "reduzir movimento" ela é quase instantânea.
 */
const IntroAnimation = ({ onComplete }: IntroAnimationProps) => {
  const [saindo, setSaindo] = useState(false);

  useEffect(() => {
    const reduz = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const duracao = reduz ? 400 : 3300;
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

  const c = LOGO_ANIM.monoClip;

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

          {/* monograma: os quatro traços da logo oficial, desenhados em sequência */}
          <svg viewBox={LOGO_ANIM.monoViewBox} className="relative h-20 w-auto md:h-28" fill="none">
            <defs>
              <clipPath id="intro-m">
                <rect x={c.x} y={c.y} width={c.width} height={c.height} />
              </clipPath>
              <linearGradient id="intro-brilho" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </linearGradient>
              <mask id="intro-mascara">
                {LOGO_ANIM.monoStrokes.map((t, i) => (
                  <path key={i} d={t.d} stroke="#fff" strokeWidth={t.width} strokeLinecap="butt" />
                ))}
              </mask>
            </defs>
            <g clipPath="url(#intro-m)">
              {LOGO_ANIM.monoStrokes.map((t, i) => (
                <motion.path
                  key={i}
                  d={t.d}
                  stroke="#F8F7F4"
                  strokeWidth={t.width}
                  strokeLinecap="butt"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: i % 3 === 0 ? 0.55 : 0.35, delay: [0, 0.5, 0.82, 1.1][i], ease: EASE }}
                />
              ))}
              {/* brilho que atravessa o M depois de desenhado */}
              <g mask="url(#intro-mascara)">
                <motion.rect
                  y={0}
                  height={c.height}
                  width={c.width * 0.45}
                  fill="url(#intro-brilho)"
                  initial={{ x: c.x - c.width * 0.5 }}
                  animate={{ x: c.x + c.width * 1.05 }}
                  transition={{ duration: 1.1, delay: 1.75, ease: "easeInOut" }}
                />
              </g>
            </g>
          </svg>

          {/* nome MAFUZ: as letras da logo, uma a uma */}
          <svg viewBox={LOGO_ANIM.wordViewBox} className="relative mt-[3.2vmin] h-7 w-auto md:h-9" fill="#F8F7F4" fillRule="evenodd">
            {LOGO_ANIM.letters.map((d, i) => (
              <motion.path
                key={i}
                d={d}
                initial={{ opacity: 0, y: 40, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ duration: 0.7, delay: 1.3 + i * 0.09 }}
              />
            ))}
          </svg>

          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1, delay: 1.9, ease: EASE }}
            className="mt-7 h-px w-40 origin-center bg-[#F8F7F4]/35 md:w-56"
          />
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 2.3 }}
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
