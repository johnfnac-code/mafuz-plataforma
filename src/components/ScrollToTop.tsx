/**
 * Volta a página ao topo a cada troca de rota.
 *
 * Sem isto o React Router preserva a posição do scroll ao navegar: quem estava
 * no meio da lista de imóveis e abria um anúncio caía no meio da ficha, já
 * passado o título e a foto. Não é uma tela quebrada — é pior, é uma tela que
 * parece ter carregado errado.
 *
 * Três detalhes que não são enfeite:
 *
 *  1. `scrollRestoration = "manual"`. O navegador também restaura scroll por
 *     conta própria no voltar/avançar, DEPOIS do nosso efeito. Sem desligar,
 *     ele desfaz o que fizemos.
 *  2. `hash` presente ⇒ não mexe. `/#planos` é um pedido explícito de ir a uma
 *     âncora; forçar o topo cancelaria exatamente o que a pessoa clicou.
 *  3. Segunda passada em `requestAnimationFrame` duplo. As páginas vêm de
 *     `React.lazy`: no primeiro commit a rota nova ainda é o fallback, de altura
 *     pequena, e o scroll pedido não tem para onde ir. O RAF duplo espera o
 *     layout do conteúdo real, não só o commit do React.
 */

import { useEffect } from "react";
import { useLocation } from "react-router-dom";

export const ScrollToTop = () => {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  useEffect(() => {
    if (hash) return;
    /* A rolagem suave (Lenis) guarda a própria posição: sem avisá-la, ela
       devolveria a página para onde estava. Por isso o topo vai pelos dois. */
    const topo = () => {
      const lenis = (window as unknown as { __mafuzLenis?: { scrollTo: (y: number, o?: { immediate?: boolean; force?: boolean }) => void } }).__mafuzLenis;
      lenis?.scrollTo(0, { immediate: true, force: true });
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    };
    topo();
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(topo);
    });
    // Páginas carregadas sob demanda crescem depois: mais uma passada curta.
    const t = setTimeout(topo, 180);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [pathname, hash]);

  return null;
};

export default ScrollToTop;
