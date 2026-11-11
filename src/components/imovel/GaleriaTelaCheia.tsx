import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import { IconeFechar, IconeSeta } from "@/components/icones/IconesMafuz";

/**
 * Galeria em tela cheia, preta de ponta a ponta.
 * Gestos: arrastar para os lados troca de foto, arrastar para baixo fecha,
 * pinçar ou tocar duas vezes amplia (e arrasta a foto ampliada).
 * Teclado: setas e Esc. Miniaturas embaixo no computador.
 */
type Props = { fotos: string[]; inicial?: number; aberta: boolean; onFechar: () => void; titulo?: string };

const GaleriaTelaCheia = ({ fotos, inicial = 0, aberta, onFechar, titulo }: Props) => {
  const [i, setI] = useState(inicial);
  const [direcao, setDirecao] = useState(0);
  const [zoom, setZoom] = useState(1);
  const pinca = useRef<{ dist: number; zoom: number } | null>(null);
  const ultimoToque = useRef(0);
  const trilho = useRef<HTMLDivElement>(null);
  const total = fotos.length;

  useEffect(() => {
    if (aberta) {
      setI(inicial);
      setZoom(1);
    }
  }, [aberta, inicial]);

  const ir = useCallback(
    (d: number) => {
      setDirecao(d);
      setZoom(1);
      setI((x) => (x + d + total) % total);
    },
    [total],
  );

  useEffect(() => {
    if (!aberta) return;
    document.documentElement.style.overflow = "hidden";
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") ir(1);
      else if (e.key === "ArrowLeft") ir(-1);
      else if (e.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", tecla);
    return () => {
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", tecla);
    };
  }, [aberta, ir, onFechar]);

  // Pré-carrega as vizinhas.
  useEffect(() => {
    if (!aberta || total < 2) return;
    [1, -1].forEach((d) => {
      const img = new Image();
      img.src = fotos[(i + d + total) % total];
    });
  }, [aberta, i, fotos, total]);

  // Miniatura ativa sempre à vista.
  useEffect(() => {
    trilho.current?.querySelector(`[data-mini="${i}"]`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [i]);

  const soltar = (_: unknown, info: PanInfo) => {
    if (zoom > 1) return;
    if (info.offset.y > 140 && Math.abs(info.offset.y) > Math.abs(info.offset.x)) return onFechar();
    if (info.offset.x < -70 || info.velocity.x < -500) ir(1);
    else if (info.offset.x > 70 || info.velocity.x > 500) ir(-1);
  };

  const distancia = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  if (!aberta) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label={`Fotos de ${titulo ?? "imóvel"}`} className="fixed inset-0 z-[85] flex flex-col bg-[#0a0a09] text-white" data-lenis-prevent>
      <div className="flex items-center justify-between px-4 py-4 md:px-8">
        <p className="min-w-0 truncate pr-4 font-display text-[10px] uppercase tracking-[0.3em] text-white/60">{titulo}</p>
        <div className="flex items-center gap-4">
          <span className="font-display text-sm tabular-nums text-white/80">
            {String(i + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
          </span>
          <button onClick={onFechar} aria-label="Fechar galeria" className="flex h-10 w-10 items-center justify-center border border-white/25 hover:border-white">
            <IconeFechar size={16} />
          </button>
        </div>
      </div>

      <div
        className="relative flex-1 touch-none select-none overflow-hidden"
        onTouchStart={(e) => {
          if (e.touches.length === 2) pinca.current = { dist: distancia(e.touches), zoom };
          else if (e.touches.length === 1) {
            const agora = Date.now();
            if (agora - ultimoToque.current < 280) setZoom((z) => (z > 1 ? 1 : 2.2));
            ultimoToque.current = agora;
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && pinca.current) {
            const z = Math.min(4, Math.max(1, (pinca.current.zoom * distancia(e.touches)) / pinca.current.dist));
            setZoom(z);
          }
        }}
        onTouchEnd={() => {
          pinca.current = null;
          if (zoom < 1.08) setZoom(1);
        }}
      >
        <AnimatePresence initial={false} custom={direcao}>
          <motion.div
            key={i}
            custom={direcao}
            initial={{ x: direcao > 0 ? "100%" : direcao < 0 ? "-100%" : 0, opacity: direcao ? 1 : 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direcao > 0 ? "-100%" : "100%", opacity: 1 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            drag
            dragElastic={zoom > 1 ? 0.2 : 0.6}
            dragConstraints={zoom > 1 ? { left: -400, right: 400, top: -300, bottom: 300 } : { left: 0, right: 0, top: 0, bottom: 0 }}
            onDragEnd={soltar}
            onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
            className="absolute inset-0 flex items-center justify-center px-0 md:px-24"
          >
            <motion.img
              src={fotos[i]}
              alt={`${titulo ?? "Imóvel"}, foto ${i + 1} de ${total}`}
              draggable={false}
              animate={{ scale: zoom }}
              transition={{ type: "spring", stiffness: 260, damping: 30 }}
              className={`max-h-full max-w-full object-contain ${zoom > 1 ? "cursor-grab" : "cursor-zoom-in"}`}
            />
          </motion.div>
        </AnimatePresence>

        {total > 1 && (
          <>
            <button onClick={() => ir(-1)} aria-label="Foto anterior" className="absolute left-6 top-1/2 hidden h-12 w-12 -translate-y-1/2 rotate-180 items-center justify-center border border-white/25 bg-black/30 hover:border-white md:flex">
              <IconeSeta size={16} />
            </button>
            <button onClick={() => ir(1)} aria-label="Próxima foto" className="absolute right-6 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center border border-white/25 bg-black/30 hover:border-white md:flex">
              <IconeSeta size={16} />
            </button>
          </>
        )}
      </div>

      <div ref={trilho} className="hidden gap-2 overflow-x-auto px-8 py-5 scrollbar-hide md:flex">
        {fotos.map((f, k) => (
          <button
            key={f + k}
            data-mini={k}
            onClick={() => {
              setDirecao(k > i ? 1 : -1);
              setZoom(1);
              setI(k);
            }}
            aria-label={`Ver foto ${k + 1}`}
            className={`h-16 w-24 shrink-0 overflow-hidden transition-opacity ${k === i ? "opacity-100 outline outline-1 outline-offset-2 outline-white" : "opacity-40 hover:opacity-80"}`}
          >
            <img src={f} alt="" loading="lazy" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
      <p className="pb-5 text-center text-[11px] text-white/40 md:hidden">Arraste para o lado · pince para ampliar · arraste para baixo para fechar</p>
    </div>
  );
};

export default GaleriaTelaCheia;
