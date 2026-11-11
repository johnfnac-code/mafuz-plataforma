/**
 * Item 107 — toda troca de rota começa no topo.
 *
 * O sintoma era: rolar a lista de imóveis, abrir um anúncio e cair no meio da
 * ficha, já passado o título e a foto. Duas causas somadas, e é por isso que o
 * teste cobre as duas separadamente:
 *
 *   • o `scrollTo` na troca de pathname (o óbvio, que já existia);
 *   • o `history.scrollRestoration = "manual"` (o que faltava) — sem ele o
 *     navegador restaura a posição da página anterior DEPOIS do nosso efeito, e
 *     quem manda é ele.
 *
 * E cobre a exceção: `/rota#secao` é pedido explícito de âncora. Forçar o topo
 * ali cancelaria exatamente o que a pessoa clicou.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";

import ScrollToTop from "@/components/ScrollToTop";

/** Botões de navegação: é a única forma de provocar uma troca real de rota. */
const Pagina = ({ nome }: { nome: string }) => {
  const navigate = useNavigate();
  return (
    <div>
      <span data-testid="rota">{nome}</span>
      <button type="button" onClick={() => navigate("/imovel/1")}>
        ir para o imóvel
      </button>
      <button type="button" onClick={() => navigate("/planos#tabela")}>
        ir para a âncora
      </button>
    </div>
  );
};

const montar = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Pagina nome="home" />} />
        <Route path="/imovel/:id" element={<Pagina nome="imovel" />} />
        <Route path="/planos" element={<Pagina nome="planos" />} />
      </Routes>
    </MemoryRouter>,
  );

let scrollTo: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollTo = vi.fn();
  Object.defineProperty(window, "scrollTo", {
    writable: true,
    configurable: true,
    value: scrollTo,
  });
  window.history.scrollRestoration = "auto";
});

describe("ScrollToTop", () => {
  it("desliga a restauração automática do navegador", () => {
    montar();
    expect(window.history.scrollRestoration).toBe("manual");
  });

  it("rola ao topo quando a rota muda", () => {
    montar();
    scrollTo.mockClear();

    fireEvent.click(screen.getByText("ir para o imóvel"));

    expect(screen.getByTestId("rota")).toHaveTextContent("imovel");
    expect(scrollTo).toHaveBeenCalled();
    expect(scrollTo.mock.calls.every(([arg]) => (arg as ScrollToOptions).top === 0)).toBe(true);
  });

  it("respeita a âncora explícita — /rota#secao não vai ao topo", () => {
    montar();
    scrollTo.mockClear();

    fireEvent.click(screen.getByText("ir para a âncora"));

    expect(screen.getByTestId("rota")).toHaveTextContent("planos");
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
