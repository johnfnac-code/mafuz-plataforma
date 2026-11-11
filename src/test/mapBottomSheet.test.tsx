/**
 * Item 87 — a folha inferior em uso.
 *
 * A matemática está em `bottomSheet.test.ts`. Aqui ficam as decisões do
 * componente, e as duas primeiras são as que decidem se a folha serve:
 *
 *   1. só a ALÇA arrasta. Se a folha inteira arrastasse, rolar a lista de imóveis
 *      moveria a folha e a lista nunca rolaria;
 *   2. um toque na alça (sem arrastar) abre — é como quase todo mundo tenta antes
 *      de descobrir o arrasto.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";

import MapBottomSheet from "@/components/map/MapBottomSheet";
import { SHEET_FRACTION, type SheetSnap } from "@/lib/bottomSheet";

const alca = () => screen.getByRole("button", { name: /arrastar para abrir/i });

/** Casca controlada, como na página do mapa. */
const Casca = ({ inicial = "peek" as SheetSnap, onSnap }: { inicial?: SheetSnap; onSnap?: (s: SheetSnap) => void }) => {
  const [snap, setSnap] = useState<SheetSnap>(inicial);
  return (
    <MapBottomSheet
      snap={snap}
      onSnapChange={(s) => { setSnap(s); onSnap?.(s); }}
      resumo={<span>12 imóveis nesta área</span>}
    >
      <button type="button">Primeiro imóvel</button>
    </MapBottomSheet>
  );
};

beforeEach(() => {
  Object.defineProperty(window, "innerHeight", { writable: true, configurable: true, value: 800 });
});

describe("MapBottomSheet", () => {
  it("mostra o resumo e o conteúdo", () => {
    render(<Casca />);
    expect(screen.getByText("12 imóveis nesta área")).toBeInTheDocument();
    expect(screen.getByText("Primeiro imóvel")).toBeInTheDocument();
  });

  it("um toque na alça abre a folha", () => {
    /* É como quase todo mundo tenta antes de descobrir o arrasto. Sem isto o
       toque não faz nada e a folha parece travada. */
    const onSnap = vi.fn();
    render(<Casca onSnap={onSnap} />);

    fireEvent.pointerDown(alca(), { pointerId: 1, clientY: 700 });
    fireEvent.pointerUp(alca(), { pointerId: 1, clientY: 700 });

    expect(onSnap).toHaveBeenCalledWith("half");
  });

  it("arrastar para cima abre; arrastar para baixo fecha", () => {
    const onSnap = vi.fn();
    render(<Casca onSnap={onSnap} />);

    /* De `peek` (128px) até a altura de `half` (400px): o dedo sobe 272px. */
    fireEvent.pointerDown(alca(), { pointerId: 1, clientY: 700 });
    fireEvent.pointerMove(alca(), { pointerId: 1, clientY: 700 - 272 });
    fireEvent.pointerUp(alca(), { pointerId: 1, clientY: 700 - 272 });
    expect(onSnap).toHaveBeenLastCalledWith("half");

    onSnap.mockClear();
    fireEvent.pointerDown(alca(), { pointerId: 1, clientY: 400 });
    fireEvent.pointerMove(alca(), { pointerId: 1, clientY: 400 + 272 });
    fireEvent.pointerUp(alca(), { pointerId: 1, clientY: 400 + 272 });
    expect(onSnap).toHaveBeenLastCalledWith("peek");
  });

  it("um arrasto de poucos pixels conta como toque, não como arrasto", () => {
    /* Nenhum dedo desce e sobe sem mexer: sem o limiar, todo toque seria um
       arrasto de 2px e a folha voltaria para onde estava. */
    const onSnap = vi.fn();
    render(<Casca onSnap={onSnap} />);

    fireEvent.pointerDown(alca(), { pointerId: 1, clientY: 700 });
    fireEvent.pointerMove(alca(), { pointerId: 1, clientY: 698 });
    fireEvent.pointerUp(alca(), { pointerId: 1, clientY: 698 });

    expect(onSnap).toHaveBeenCalledWith("half");
  });

  it("o conteúdo não arrasta a folha — é onde a lista rola", () => {
    /* A regra que faz a folha conviver com uma lista rolável. */
    const onSnap = vi.fn();
    render(<Casca onSnap={onSnap} />);
    const item = screen.getByText("Primeiro imóvel");

    fireEvent.pointerDown(item, { pointerId: 1, clientY: 700 });
    fireEvent.pointerMove(item, { pointerId: 1, clientY: 300 });
    fireEvent.pointerUp(item, { pointerId: 1, clientY: 300 });

    expect(onSnap).not.toHaveBeenCalled();
  });

  it("responde ao teclado — a folha é um controle, não só um alvo de dedo", () => {
    const onSnap = vi.fn();
    render(<Casca onSnap={onSnap} />);

    fireEvent.keyDown(alca(), { key: "ArrowUp" });
    expect(onSnap).toHaveBeenLastCalledWith("half");
  });

  it("a parada vinda de fora muda a altura — é como o pin do mapa levanta a folha", () => {
    const { container } = render(<Casca inicial="half" />);
    const folha = container.firstElementChild as HTMLElement;
    expect(folha.style.height).toBe(`${Math.round(800 * SHEET_FRACTION.half)}px`);
  });

  it("diz se está aberta para quem usa leitor de tela", () => {
    render(<Casca inicial="peek" />);
    expect(alca()).toHaveAttribute("aria-expanded", "false");
  });

  it("desliga o gesto de rolagem na alça", () => {
    /* Sem `touch-action: none` o navegador entende o arrasto como rolagem da
       página e engole os eventos no meio do gesto. */
    render(<Casca />);
    expect(alca().style.touchAction).toBe("none");
  });
});
