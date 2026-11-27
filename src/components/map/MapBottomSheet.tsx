/**
 * A folha inferior da busca no mapa, no celular (item 87).
 *
 * Substitui a gaveta que entrava pela esquerda em `w-full` e apagava o mapa. Aqui
 * o mapa nunca sai da tela: a folha tem três paradas e a menor delas mostra só a
 * alça e a contagem.
 *
 * Três detalhes de implementação que não são estilo:
 *
 *  • A ALTURA É ESTADO, não CSS. `height` num número em px permite arrastar,
 *    prender nos limites e animar para a parada — uma classe `h-1/2` não permite
 *    nenhuma das três.
 *  • O ARRASTO SÓ NASCE NA ALÇA. Se a folha inteira arrastasse, rolar a lista de
 *    imóveis moveria a folha e a lista nunca rolaria. Com a alça separada, o
 *    conteúdo rola com `overflow-y-auto` normal.
 *  • `touch-action: none` NA ALÇA. Sem isso o navegador entende o arrasto como
 *    rolagem da página e engole os eventos no meio do gesto.
 *
 * A matemática das paradas está em `@/lib/bottomSheet`.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";

import {
  dragHeight,
  nextSnapOnTap,
  sheetHeight,
  snapAfterDrag,
  type SheetSnap,
} from "@/lib/bottomSheet";
import { cn } from "@/lib/utils";

interface Props {
  /** Parada atual. Controlada por fora: tocar um pin no mapa abre na metade. */
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  /** Linha sempre visível na alça — a contagem de imóveis. */
  resumo: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Distância em px acima da qual o gesto é arrasto, não toque. */
const LIMIAR_TOQUE = 6;

export const MapBottomSheet = ({ snap, onSnapChange, resumo, children, className }: Props) => {
  const [viewport, setViewport] = useState(() =>
    typeof window === "undefined" ? 0 : window.innerHeight,
  );
  const [altura, setAltura] = useState(() => sheetHeight(snap, viewport));
  const [arrastando, setArrastando] = useState(false);

  const gesto = useRef<{
    pointerId: number;
    y0: number;
    alturaInicial: number;
    snapInicial: SheetSnap;
    t0: number;
    ultimoY: number;
    ultimoT: number;
    moveu: boolean;
  } | null>(null);

  /* As paradas são frações da ÁREA do mapa (abaixo da barra do topo), não da
     janela: medida pela janela, a folha cheia passava por baixo da barra. O
     teclado virtual e a rotação mudam essa área; o observador acompanha. Sem
     área medida (testes, primeiro quadro), vale a altura da janela. */
  const raizRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const area = raizRef.current?.parentElement;
    const medir = () => {
      const h = area?.getBoundingClientRect().height ?? 0;
      setViewport(h > 0 ? h : window.innerHeight);
    };
    medir();
    window.addEventListener("resize", medir);
    const obs = typeof ResizeObserver !== "undefined" && area ? new ResizeObserver(medir) : null;
    if (obs && area) obs.observe(area);
    return () => {
      window.removeEventListener("resize", medir);
      obs?.disconnect();
    };
  }, []);

  /* A altura acompanha a parada — inclusive quando ela muda de fora (um pin
     tocado no mapa). Não durante o arrasto: aí quem manda é o dedo. */
  useEffect(() => {
    if (arrastando) return;
    setAltura(sheetHeight(snap, viewport));
  }, [snap, viewport, arrastando]);

  const encerrar = useCallback(
    (clientY: number) => {
      const g = gesto.current;
      gesto.current = null;
      setArrastando(false);
      if (!g) return;

      if (!g.moveu) {
        onSnapChange(nextSnapOnTap(g.snapInicial));
        return;
      }

      /* Velocidade da ÚLTIMA amostra, não do gesto inteiro: um arrasto lento que
         termina num arremesso tem que valer como arremesso. */
      const dt = Math.max(1, performance.now() - g.ultimoT);
      const velocity = ((clientY - g.ultimoY) / dt) * 1000;
      const alturaFinal = dragHeight(g.alturaInicial, clientY - g.y0, viewport);
      onSnapChange(snapAfterDrag(g.snapInicial, alturaFinal, velocity, viewport));
    },
    [onSnapChange, viewport],
  );

  return (
    <motion.div
      /* `dvh` no máximo: o `100vh` do iOS inclui a barra de endereço e a folha
         cheia ficaria com o rodapé debaixo dela. */
      ref={raizRef}
      style={{ height: altura, maxHeight: "100%" }}
      animate={{ height: altura }}
      transition={arrastando ? { duration: 0 } : { type: "spring", damping: 30, stiffness: 320 }}
      className={cn(
        "absolute inset-x-0 bottom-0 z-30 flex flex-col",
        "rounded-t-3xl border-t border-border/40 bg-background shadow-[0_-12px_40px_rgba(0,0,0,0.25)]",
        className,
      )}
    >
      {/* Alça — o único elemento que arrasta. Ver o cabeçalho. */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Arrastar para abrir ou fechar a lista"
        aria-expanded={snap !== "peek"}
        style={{ touchAction: "none" }}
        className="shrink-0 cursor-grab select-none px-4 pb-2 pt-2.5 active:cursor-grabbing"
        onPointerDown={(e) => {
          if (gesto.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const agora = performance.now();
          gesto.current = {
            pointerId: e.pointerId,
            y0: e.clientY,
            alturaInicial: altura,
            snapInicial: snap,
            t0: agora,
            ultimoY: e.clientY,
            ultimoT: agora,
            moveu: false,
          };
          setArrastando(true);
        }}
        onPointerMove={(e) => {
          const g = gesto.current;
          if (!g || g.pointerId !== e.pointerId) return;
          const delta = e.clientY - g.y0;
          if (!g.moveu && Math.abs(delta) > LIMIAR_TOQUE) g.moveu = true;
          if (g.moveu) setAltura(dragHeight(g.alturaInicial, delta, viewport));
          g.ultimoY = e.clientY;
          g.ultimoT = performance.now();
        }}
        onPointerUp={(e) => {
          if (gesto.current?.pointerId !== e.pointerId) return;
          encerrar(e.clientY);
        }}
        /* Sistema tomando o toque (chamada, gesto do sistema): encerra no lugar,
           senão a folha fica presa numa altura de arrasto para sempre. */
        onPointerCancel={(e) => {
          if (gesto.current?.pointerId !== e.pointerId) return;
          encerrar(e.clientY);
        }}
        /* Teclado: a folha é um controle, e sem isto ela só existe para quem toca. */
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            onSnapChange(snapAfterDrag(snap, altura, e.key === "ArrowUp" ? -1e4 : 1e4, viewport));
          }
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSnapChange(nextSnapOnTap(snap));
          }
        }}
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-muted-foreground/40" />
        <div className="mt-2 flex items-center justify-between gap-3">{resumo}</div>
      </div>

      {/* Conteúdo — rola por conta própria, sem competir com o arrasto da alça. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </motion.div>
  );
};

export default MapBottomSheet;
