import { useCallback, useSyncExternalStore } from "react";
import { storageKey } from "@/lib/brand";

/**
 * Tema claro/escuro do site inteiro.
 *
 * A escolha fica no navegador (localStorage). Sem escolha, segue o sistema do
 * visitante. A classe `dark` na tag <html> troca os tokens de cor em index.css;
 * o script em index.html aplica a classe antes do primeiro quadro, sem piscar.
 */
export type Tema = "light" | "dark";

const CHAVE = storageKey("tema");
const ouvintes = new Set<() => void>();

const temaDoSistema = (): Tema =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";

export const temaSalvo = (): Tema | null => {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === "dark" || v === "light" ? v : null;
  } catch {
    return null;
  }
};

export const temaAtual = (): Tema => {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
};

export const aplicarTema = (tema: Tema) => {
  if (typeof document === "undefined") return;
  const raiz = document.documentElement;
  raiz.classList.toggle("dark", tema === "dark");
  raiz.style.colorScheme = tema;
  ouvintes.forEach((f) => f());
};

export const definirTema = (tema: Tema) => {
  try {
    localStorage.setItem(CHAVE, tema);
  } catch {
    /* navegação privada: vale só nesta visita */
  }
  const raiz = document.documentElement;
  const reduz = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!reduz) {
    raiz.classList.add("tema-transicao");
    window.setTimeout(() => raiz.classList.remove("tema-transicao"), 500);
  }
  aplicarTema(tema);
};

/** Aplica o tema salvo (ou o do sistema) e acompanha a troca do sistema enquanto não houver escolha. */
export const iniciarTema = () => {
  aplicarTema(temaSalvo() ?? temaDoSistema());
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
      if (!temaSalvo()) aplicarTema(e.matches ? "dark" : "light");
    });
  } catch {
    /* navegadores antigos */
  }
};

const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};

export const useTema = () => {
  const tema = useSyncExternalStore(assinar, temaAtual, () => "light" as Tema);
  const alternar = useCallback(() => definirTema(temaAtual() === "dark" ? "light" : "dark"), []);
  return { tema, alternar, definir: definirTema };
};
