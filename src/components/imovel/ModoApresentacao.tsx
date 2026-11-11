import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MafuzMonogram } from "@/components/BrandLogo";
import { IconeFechar, IconeSeta, IconePlay } from "@/components/icones/IconesMafuz";

/**
 * Modo apresentação: a ficha em tela cheia para o corretor mostrar ao cliente
 * no tablet ou na TV. As fotos passam sozinhas com um zoom lento, com título,
 * preço e medidas discretos no canto. Setas, espaço e Esc no teclado.
 */
type Props = {
  aberto: boolean;
  onFechar: () => void;
  fotos: string[];
  titulo: string;
  local: string;
  preco: string;
  medidas: string[];
  codigo?: string;
};

const DURACAO = 6500;

const ModoApresentacao = ({ aberto, onFechar, fotos, titulo, local, preco, medidas, codigo }: Props) => {
  const [i, setI] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [ui, setUi] = useState(true);
  const raiz = useRef<HTMLDivElement>(null);
  const esconder = useRef<ReturnType<typeof setTimeout>>();

  const total = fotos.length;
  const ir = useCallback((d: number) => setI((x) => (x + d + total) % total), [total]);

  // Tela cheia de verdade quando o navegador deixa.
  useEffect(() => {
    if (!aberto) return;
    setI(0);
    setPausado(false);
    const el = raiz.current;
    el?.requestFullscreen?.().catch(() => {});
    const saiu = () => {
      if (!document.fullscreenElement) onFechar();
    };
    document.addEventListener("fullscreenchange", saiu);
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", saiu);
      document.documentElement.style.overflow = "";
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, [aberto, onFechar]);

  useEffect(() => {
    if (!aberto || pausado || total < 2) return;
    const t = setTimeout(() => ir(1), DURACAO);
    return () => clearTimeout(t);
  }, [aberto, pausado, i, ir, total]);

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") ir(1);
      else if (e.key === "ArrowLeft") ir(-1);
      else if (e.key === " ") {
        e.preventDefault();
        setPausado((p) => !p);
      } else if (e.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aberto, ir, onFechar]);

  const mexeu = () => {
    setUi(true);
    clearTimeout(esconder.current);
    esconder.current = setTimeout(() => setUi(false), 2800);
  };

  if (!aberto) return null;

  return (
    <div
      ref={raiz}
      role="dialog"
      aria-modal="true"
      aria-label={`Apresentação de ${titulo}`}
      onPointerMove={mexeu}
      className={`fixed inset-0 z-[90] overflow-hidden bg-black text-white ${ui ? "" : "cursor-none"}`}
      data-lenis-prevent
    >
      <AnimatePresence initial={false}>
        <motion.img
          key={i}
          src={fotos[i]}
          alt={`${titulo}, foto ${i + 1}`}
          initial={{ opacity: 0, scale: 1.02 }}
          animate={{ opacity: 1, scale: pausado ? 1.04 : 1.1 }}
          exit={{ opacity: 0 }}
          transition={{ opacity: { duration: 1.2 }, scale: { duration: DURACAO / 1000 + 1.2, ease: "linear" } }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.45)_0%,transparent_22%,transparent_55%,rgba(0,0,0,0.75)_100%)]" />

      <motion.div animate={{ opacity: ui ? 1 : 0 }} transition={{ duration: 0.5 }} className="absolute inset-x-0 top-0 flex items-center justify-between p-6 md:p-10">
        <div className="flex items-center gap-3">
          <MafuzMonogram className="h-7 w-7" strokeWidth={3} />
          <span className="font-display text-[11px] uppercase tracking-[0.4em]">Mafuz</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setPausado((p) => !p)} className="h-11 border border-white/30 px-4 font-display text-[10px] uppercase tracking-[0.24em] hover:border-white">
            {pausado ? <span className="flex items-center gap-2"><IconePlay size={12} /> Continuar</span> : "Pausar"}
          </button>
          <button onClick={onFechar} aria-label="Sair da apresentação" className="flex h-11 w-11 items-center justify-center border border-white/30 hover:border-white">
            <IconeFechar size={16} />
          </button>
        </div>
      </motion.div>

      <div className="absolute inset-x-0 bottom-0 p-6 md:p-12">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="font-display text-[10px] uppercase tracking-[0.34em] text-white/70 md:text-xs">
              {[codigo && `Cód. ${codigo}`, local].filter(Boolean).join(" · ")}
            </p>
            <h2 className="mt-3 line-clamp-3 font-display text-3xl font-extralight uppercase leading-[1.04] tracking-[0.05em] md:text-5xl [text-wrap:balance]">{titulo}</h2>
            <p className="mt-4 text-sm text-white/80 md:text-lg">{[preco, ...medidas].filter(Boolean).join("  ·  ")}</p>
          </div>
          <motion.div animate={{ opacity: ui ? 1 : 0.3 }} className="flex items-center gap-2">
            <button onClick={() => ir(-1)} aria-label="Foto anterior" className="flex h-12 w-12 rotate-180 items-center justify-center border border-white/30 hover:border-white">
              <IconeSeta size={16} />
            </button>
            <span className="w-20 text-center font-display text-sm tabular-nums">
              {String(i + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
            </span>
            <button onClick={() => ir(1)} aria-label="Próxima foto" className="flex h-12 w-12 items-center justify-center border border-white/30 hover:border-white">
              <IconeSeta size={16} />
            </button>
          </motion.div>
        </div>
        {/* barra de progresso da foto */}
        <div className="mt-6 h-px w-full bg-white/20">
          <motion.div
            key={`${i}-${pausado}`}
            className="h-px bg-white"
            initial={{ width: "0%" }}
            animate={{ width: pausado ? "0%" : "100%" }}
            transition={{ duration: pausado ? 0 : DURACAO / 1000, ease: "linear" }}
          />
        </div>
      </div>
    </div>
  );
};

export default ModoApresentacao;
