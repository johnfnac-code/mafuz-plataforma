import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

interface SiriOrbProps {
  size?: string;
  className?: string;
  isActive?: boolean;
  isSpeaking?: boolean;
  colors?: {
    bg?: string;
    c1?: string;
    c2?: string;
    c3?: string;
  };
  animationDuration?: number;
}

const SiriOrb: React.FC<SiriOrbProps> = ({
  size = "192px",
  className,
  isActive = false,
  isSpeaking = false,
  colors,
  animationDuration = 20,
}) => {
  const defaultColors = {
    bg: "transparent",
    c1: "oklch(75% 0.15 350)",
    c2: "oklch(80% 0.12 200)",
    c3: "oklch(78% 0.14 280)",
  };

  const finalColors = { ...defaultColors, ...colors };
  const sizeValue = parseInt(size.replace("px", ""), 10);
  const blurAmount = Math.max(sizeValue * 0.08, 8);
  const contrastAmount = Math.max(sizeValue * 0.003, 1.8);

  const duration = isActive ? animationDuration * 0.4 : animationDuration;

  // Sound wave ring sizes
  const waveRings = [1.3, 1.55, 1.8];

  return (
    <div
      className={cn("relative flex items-center justify-center", className)}
      style={{ width: `calc(${size} * 1.9)`, height: `calc(${size} * 1.9)` }}
    >
      {/* Sound wave rings – visible only when speaking */}
      <AnimatePresence>
        {isSpeaking &&
          waveRings.map((scale, i) => (
            <motion.div
              key={`wave-${i}`}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{
                opacity: [0, 0.35, 0],
                scale: [1, scale, scale + 0.1],
              }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{
                duration: 1.8 + i * 0.3,
                repeat: Infinity,
                delay: i * 0.4,
                ease: "easeOut",
              }}
              className="absolute rounded-full border border-primary/30"
              style={{
                width: size,
                height: size,
                boxShadow: `0 0 ${8 + i * 4}px hsl(var(--primary) / 0.15)`,
              }}
            />
          ))}
      </AnimatePresence>

      <style>{`
        @property --orb-angle {
          syntax: "<angle>";
          inherits: false;
          initial-value: 0deg;
        }

        /* Item 101 — o orb virava um quadrado degradê no celular.
           A causa é de motor: no WebKit, \`overflow: hidden\` + \`border-radius\`
           do pai NÃO recorta um filho que tem \`filter\` e camada própria
           (\`will-change: transform\` + \`translateZ(0)\`) — e o ::before daqui tem
           os três. Sem o recorte, o que aparece é o retângulo inteiro dos
           conic-gradients, borrado: exatamente "quadrado/degradado".

           \`clip-path: circle(50%)\` recorta DEPOIS do filtro e é honrado mesmo
           com a camada promovida. Fica junto do border-radius, não no lugar
           dele: o border-radius ainda é o que arredonda a borda e o fundo em
           motores onde o recorte já funcionava.

           \`isolation: isolate\` é o segundo defeito da mesma tela: o ::after usa
           \`mix-blend-mode: overlay\`, e sem contexto de composição próprio ele
           mistura com o FUNDO DA PÁGINA — o orb ficava lavado sobre fundo claro
           e sujo sobre escuro, variando de tela em tela. */
        .siri-orb-ws {
          display: grid;
          grid-template-areas: "stack";
          overflow: hidden;
          border-radius: 50%;
          clip-path: circle(50%);
          isolation: isolate;
          position: relative;
          background: radial-gradient(
            circle,
            rgba(0, 0, 0, 0.06) 0%,
            rgba(0, 0, 0, 0.02) 30%,
            transparent 70%
          );
        }

        .dark .siri-orb-ws {
          background: radial-gradient(
            circle,
            rgba(255, 255, 255, 0.08) 0%,
            rgba(255, 255, 255, 0.02) 30%,
            transparent 70%
          );
        }

        .siri-orb-ws::before {
          content: "";
          display: block;
          grid-area: stack;
          width: 100%;
          height: 100%;
          border-radius: 50%;
          clip-path: circle(50%);
          background:
            conic-gradient(from calc(var(--orb-angle) * 1.2) at 30% 65%, var(--c1) 0deg, transparent 45deg 315deg, var(--c1) 360deg),
            conic-gradient(from calc(var(--orb-angle) * 0.8) at 70% 35%, var(--c2) 0deg, transparent 60deg 300deg, var(--c2) 360deg),
            conic-gradient(from calc(var(--orb-angle) * -1.5) at 65% 75%, var(--c3) 0deg, transparent 90deg 270deg, var(--c3) 360deg),
            conic-gradient(from calc(var(--orb-angle) * 2.1) at 25% 25%, var(--c2) 0deg, transparent 30deg 330deg, var(--c2) 360deg),
            conic-gradient(from calc(var(--orb-angle) * -0.7) at 80% 80%, var(--c3) 0deg, transparent 45deg 315deg, var(--c3) 360deg),
            radial-gradient(ellipse 120% 80% at 40% 60%, var(--c1) 0%, transparent 50%);
          filter: blur(var(--blur-amount)) contrast(var(--contrast-amount)) saturate(1.2);
          animation: orb-rotate var(--animation-duration) linear infinite;
          transform: translateZ(0);
          will-change: transform;
        }

        .siri-orb-ws::after {
          content: "";
          display: block;
          grid-area: stack;
          width: 100%;
          height: 100%;
          border-radius: 50%;
          clip-path: circle(50%);
          background: radial-gradient(
            circle at 45% 55%,
            rgba(255, 255, 255, 0.1) 0%,
            rgba(255, 255, 255, 0.05) 30%,
            transparent 60%
          );
          mix-blend-mode: overlay;
        }

        @keyframes orb-rotate {
          from { --orb-angle: 0deg; }
          to { --orb-angle: 360deg; }
        }

        @media (prefers-reduced-motion: reduce) {
          .siri-orb-ws::before { animation: none; }
        }
      `}</style>
      <div
        className={cn(
          /* `shrink-0`: o orb é item flex de largura fixa. Sem isso, numa tela
             estreita o flex reduz a largura e não a altura — e um círculo com
             largura menor que a altura é uma elipse. */
          "siri-orb-ws shrink-0 transition-transform duration-700",
          isActive && "scale-105"
        )}
        style={{
          width: size,
          height: size,
          "--c1": finalColors.c1,
          "--c2": finalColors.c2,
          "--c3": finalColors.c3,
          "--blur-amount": `${blurAmount}px`,
          "--contrast-amount": `${contrastAmount}`,
          "--animation-duration": `${duration}s`,
        } as React.CSSProperties}
      />
    </div>
  );
};

export default SiriOrb;
