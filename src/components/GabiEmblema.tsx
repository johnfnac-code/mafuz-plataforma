import { motion, useReducedMotion } from "framer-motion";

/**
 * Marca da Gabi IA: só o M da MAFUZ, em traço fino, sem moldura.
 * Em repouso é o monograma. Pensando, uma linha curta corre por baixo;
 * falando, três pontos respiram. Nada além disso.
 */
type Props = { tamanho?: number; ativo?: boolean; falando?: boolean; className?: string };

const M = "M18 90V10L50 66L82 10V90";

const GabiEmblema = ({ tamanho = 96, ativo = false, falando = false, className = "" }: Props) => {
  const reduce = useReducedMotion();
  const vivo = !reduce;
  const traco = tamanho >= 90 ? 2.2 : 2.8;

  return (
    <div className={`inline-flex flex-col items-center ${className}`} style={{ width: tamanho }} aria-hidden>
      <svg viewBox="0 0 100 100" width={tamanho * 0.62} height={tamanho * 0.62} className="text-foreground" fill="none">
        <motion.path
          d={M}
          stroke="currentColor"
          strokeWidth={traco}
          strokeLinecap="square"
          strokeLinejoin="miter"
          initial={vivo ? { pathLength: 0, opacity: 0.4 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 1.4, ease: [0.65, 0, 0.35, 1] }}
        />
      </svg>
      <div className="relative mt-4 h-px overflow-hidden bg-foreground/15" style={{ width: tamanho * 0.62 }}>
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
