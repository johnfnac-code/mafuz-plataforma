/**
 * Item 88 — o controle de toque na tela.
 *
 * A matemática está coberta em `joystick.test.ts`. Aqui ficam as três coisas que
 * só o componente pode errar, e que todas as três deixam a câmera andando sozinha
 * ou o controle mudo:
 *
 *   1. soltar o dedo tem que enviar ZERO — sem isso a câmera anda para sempre;
 *   2. `pointercancel` (chamada entrando, gesto do sistema) tem que valer como
 *      soltura, não como "o dedo ainda está aí";
 *   3. o dedo que sai do círculo desenhado tem que continuar comandando —
 *      isso é `setPointerCapture`, e o dedo escapa do desenho a cada uso.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import TouchJoystick from "@/components/TouchJoystick";
import { JOYSTICK_RADIUS } from "@/lib/joystick";

const R = JOYSTICK_RADIUS;

/** O jsdom devolve 0 em todo `getBoundingClientRect`; o controle mede o centro
    ali para saber de onde o dedo saiu. Sem isto todo toque parece o centro. */
const fixarRetangulo = (el: Element, centroX = 100, centroY = 400) => {
  el.getBoundingClientRect = () =>
    ({
      left: centroX - R,
      top: centroY - R,
      width: R * 2,
      height: R * 2,
      right: centroX + R,
      bottom: centroY + R,
      x: centroX - R,
      y: centroY - R,
      toJSON: () => ({}),
    }) as DOMRect;
};

const CENTRO = { x: 100, y: 400 };

let onChange: ReturnType<typeof vi.fn>;

const montar = () => {
  const r = render(<TouchJoystick onChange={onChange} />);
  const el = screen.getByRole("application");
  fixarRetangulo(el);
  /* O no-op vem do `setup.ts`; aqui só se espia a chamada, que é o que prova a
     captura do ponteiro. */
  (el as HTMLElement).setPointerCapture = vi.fn();
  return { el: el as HTMLElement, ...r };
};

const ponteiro = (x: number, y: number, pointerId = 1) => ({ pointerId, clientX: x, clientY: y });

beforeEach(() => {
  onChange = vi.fn();
});

/** Último vetor entregue ao consumidor. */
const ultimo = () => onChange.mock.calls[onChange.mock.calls.length - 1][0];

describe("TouchJoystick", () => {
  it("arrastar para cima comanda ir para frente", () => {
    const { el } = montar();
    fireEvent.pointerDown(el, ponteiro(CENTRO.x, CENTRO.y));
    fireEvent.pointerMove(el, ponteiro(CENTRO.x, CENTRO.y - R));

    expect(ultimo().y).toBeGreaterThan(0.9);
    expect(Math.abs(ultimo().x)).toBeLessThan(0.01);
  });

  it("soltar o dedo envia zero", () => {
    /* O evento mais importante do componente: sem ele a câmera não para. */
    const { el } = montar();
    fireEvent.pointerDown(el, ponteiro(CENTRO.x, CENTRO.y));
    fireEvent.pointerMove(el, ponteiro(CENTRO.x, CENTRO.y - R));
    expect(ultimo().magnitude).toBeGreaterThan(0);

    fireEvent.pointerUp(el, ponteiro(CENTRO.x, CENTRO.y - R));
    expect(ultimo()).toEqual({ x: 0, y: 0, magnitude: 0 });
  });

  it("pointercancel também para o movimento", () => {
    /* Chega quando o sistema toma o toque — chamada entrando, gesto do sistema,
       aba trocando. Sem tratar, a câmera fica andando sozinha. */
    const { el } = montar();
    fireEvent.pointerDown(el, ponteiro(CENTRO.x, CENTRO.y));
    fireEvent.pointerMove(el, ponteiro(CENTRO.x + R, CENTRO.y));
    expect(ultimo().magnitude).toBeGreaterThan(0);

    fireEvent.pointerCancel(el, ponteiro(CENTRO.x + R, CENTRO.y));
    expect(ultimo().magnitude).toBe(0);
  });

  it("captura o ponteiro — o dedo sai do círculo a cada uso", () => {
    const { el } = montar();
    fireEvent.pointerDown(el, ponteiro(CENTRO.x, CENTRO.y));
    expect(el.setPointerCapture).toHaveBeenCalledWith(1);

    /* Bem fora do desenho e ainda comandando, saturado em 1. */
    fireEvent.pointerMove(el, ponteiro(CENTRO.x, CENTRO.y - R * 4));
    expect(ultimo().magnitude).toBeCloseTo(1, 5);
  });

  it("ignora um segundo dedo — dois polegares não brigam pelo controle", () => {
    const { el } = montar();
    fireEvent.pointerDown(el, ponteiro(CENTRO.x, CENTRO.y, 1));
    fireEvent.pointerMove(el, ponteiro(CENTRO.x, CENTRO.y - R, 1));
    const comandado = ultimo();

    fireEvent.pointerMove(el, ponteiro(CENTRO.x, CENTRO.y + R, 2));
    expect(ultimo()).toEqual(comandado);
  });

  it("não comanda nada antes do primeiro toque", () => {
    montar();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("desliga o gesto de rolagem da página", () => {
    /* Sem `touch-action: none` o navegador entende o arrasto como rolagem e
       engole os eventos no meio do movimento. */
    const { el } = montar();
    expect(el.style.touchAction).toBe("none");
  });
});
