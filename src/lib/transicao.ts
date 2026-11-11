import { flushSync } from "react-dom";
import type { NavigateFunction } from "react-router-dom";
import type { MouseEvent } from "react";

/**
 * Card que vira ficha: a foto clicada ganha o nome "foto-imovel" e a navegação
 * acontece dentro de uma View Transition. Na ficha, a capa usa o mesmo nome,
 * então o navegador anima a foto do card até o lugar da capa.
 * Sem suporte (Firefox, Safari antigo) ou com "reduzir movimento", navega normal.
 */
export const prefetchFicha = () => {
  void import("@/pages/PropertyDetail");
};

export function abrirFicha(e: MouseEvent<HTMLElement>, navigate: NavigateFunction, to: string, state?: unknown) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduzir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduzir) return; // deixa o Link navegar
  e.preventDefault();
  const foto = e.currentTarget.querySelector("img") as HTMLImageElement | null;
  if (foto) foto.style.viewTransitionName = "foto-imovel";
  doc.startViewTransition(async () => {
    if (foto) foto.style.viewTransitionName = "";
    flushSync(() => navigate(to, { state }));
    // Espera a capa da ficha aparecer (a página pode levar um instante para montar).
    const inicio = performance.now();
    while (!document.querySelector("[data-capa-imovel]") && performance.now() - inicio < 900) {
      await new Promise((r) => requestAnimationFrame(r));
    }
  });
}
