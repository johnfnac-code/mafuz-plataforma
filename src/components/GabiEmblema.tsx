import { motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import { LOGO_ANIM } from "@/components/BrandLogo";

/**
 * Marca da Gabi IA: o M da logo oficial da MAFUZ, sem moldura.
 * Ao aparecer, os quatro traços do monograma se desenham na ordem do traçado.
 * Pensando, uma linha curta corre por baixo; falando, três pontos respiram.
 */
type Props = { tamanho?: number; ativo?: boolean; falando?: boolean; className?: string };

const GabiEmblema = ({ tamanho = 96, ativo = false, falando = false, className = "" }: Props) => {
  const reduce = useReducedMotion();
  const vivo = !reduce;
  const clip = `gabi-m-${useId().replace(/:/g, "")}`;
  const c = LOGO_ANIM.monoClip;
  const lado = tamanho * 0.62;

  return (
    <div className={`inline-flex flex-col items-center ${className}`} style={{ width: tamanho }} aria-hidden>
      <svg viewBox={LOGO_ANIM.monoViewBox} width={lado} height={lado * (c.height / c.width)} className="text-foreground" fill="none">
        <defs>
          <clipPath id={clip}>
            <rect x={c.x} y={c.y} width={c.width} height={c.height} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          {LOGO_ANIM.monoStrokes.map((t, i) => (
            <motion.path
              key={i}
              d={t.d}
              stroke="currentColor"
              strokeWidth={t.width}
              strokeLinecap="butt"
              initial={vivo ? { pathLength: 0 } : false}
              animate={{ pathLength: 1 }}
              transition={{ duration: i % 3 === 0 ? 0.5 : 0.32, delay: [0, 0.45, 0.74, 1][i], ease: [0.65, 0, 0.35, 1] }}
            />
          ))}
        </g>
      </svg>
      <div className="relative mt-4 h-px overflow-hidden bg-foreground/15" style={{ width: lado }}>
        {vivo && ativo && (
          <motion.span
            className="absolute inset-y-0 w-1/3 bg-foreground"
            initial={{ x: "-100%" }}
            animate={{ x: ["-100%", "300%"] }}
            transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
      </div>
      <div className="mt-2 flex h-1.5 gap-1.5">
        {falando &&
          [0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="h-1 w-1 bg-foreground"
              animate={vivo ? { opacity: [0.2, 1, 0.2] } : undefined}
              transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
            />
          ))}
      </div>
    </div>
  );
};

export default GabiEmblema;
