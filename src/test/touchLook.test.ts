/**
 * Item 88 — girar a câmera pelo toque no modo rua e no voo livre.
 *
 * O joystick fazia andar, mas nesses dois modos a câmera só girava com o mouse
 * travado — que não existe em toque. No celular a pessoa andava sempre na mesma
 * direção. A auditoria pegou isso depois de o item ter sido dado como pronto; os
 * testes abaixo fixam o gesto que resolve.
 */

import { describe, expect, it } from "vitest";
import {
  PITCH_LIMIT,
  TOUCH_LOOK_SENSITIVITY,
  aplicarOlharPorToque,
  podeTravarPonteiro,
  usaOlharPorToque,
} from "@/lib/touchLook";

const RETO = { yaw: 0, pitch: 0 };

describe("sentido do giro — o conteúdo segue o dedo", () => {
  it("dedo para a direita gira a vista para a esquerda (yaw sobe)", () => {
    /* Mesmo sentido da órbita do modo voo nesta mesma tela. Sentidos opostos
       entre modos seriam o pior dos mundos. */
    expect(aplicarOlharPorToque(RETO, 100, 0).yaw).toBeGreaterThan(0);
    expect(aplicarOlharPorToque(RETO, -100, 0).yaw).toBeLessThan(0);
  });

  it("dedo para baixo levanta a vista (pitch sobe)", () => {
    expect(aplicarOlharPorToque(RETO, 0, 100).pitch).toBeGreaterThan(0);
    expect(aplicarOlharPorToque(RETO, 0, -100).pitch).toBeLessThan(0);
  });

  it("arrasto horizontal não mexe na inclinação, e vice-versa", () => {
    expect(aplicarOlharPorToque(RETO, 150, 0).pitch).toBe(0);
    expect(aplicarOlharPorToque(RETO, 0, 150).yaw).toBe(0);
  });

  it("a sensibilidade é proporcional ao arrasto", () => {
    const um = aplicarOlharPorToque(RETO, 40, 0).yaw;
    const dois = aplicarOlharPorToque(RETO, 80, 0).yaw;
    expect(dois).toBeCloseTo(um * 2, 10);
    expect(um).toBeCloseTo(40 * TOUCH_LOOK_SENSITIVITY, 10);
  });

  it("atravessar a tela de um celular dá um giro útil, não uma volta inteira", () => {
    /* 360 px de arrasto: bem mais que 45° (senão exige arrastar muitas vezes) e
       bem menos que 180° (senão um arrasto vira de costas). */
    const giro = Math.abs(aplicarOlharPorToque(RETO, 360, 0).yaw);
    expect(giro).toBeGreaterThan(Math.PI / 4);
    expect(giro).toBeLessThan(Math.PI);
  });
});

describe("limites", () => {
  it("não passa da vertical — a câmera não vira de ponta-cabeça", () => {
    /* Além da vertical, o "para frente" do joystick passa a ser para trás. */
    expect(aplicarOlharPorToque(RETO, 0, 1e6).pitch).toBe(PITCH_LIMIT);
    expect(aplicarOlharPorToque(RETO, 0, -1e6).pitch).toBe(-PITCH_LIMIT);
    expect(PITCH_LIMIT).toBeLessThan(Math.PI / 2);
  });

  it("o giro horizontal é livre, mas o número não cresce sem fim", () => {
    let o = RETO;
    for (let i = 0; i < 500; i++) o = aplicarOlharPorToque(o, 300, 0);
    expect(o.yaw).toBeGreaterThan(-Math.PI - 1e-9);
    expect(o.yaw).toBeLessThanOrEqual(Math.PI + 1e-9);
  });

  it("dar a volta completa volta ao mesmo lugar", () => {
    const voltaEmPx = (Math.PI * 2) / TOUCH_LOOK_SENSITIVITY;
    const o = aplicarOlharPorToque({ yaw: 0.3, pitch: 0 }, voltaEmPx, 0);
    expect(o.yaw).toBeCloseTo(0.3, 6);
  });

  it("entrada inválida não vira NaN na câmera", () => {
    /* Um NaN na orientação apaga a cena até recarregar a página. */
    const atual = { yaw: 0.4, pitch: 0.1 };
    for (const [dx, dy] of [[Number.NaN, 0], [0, Number.NaN], [Infinity, 0]]) {
      expect(aplicarOlharPorToque(atual, dx, dy)).toEqual(atual);
    }
    expect(aplicarOlharPorToque({ yaw: Number.NaN, pitch: 0 }, 10, 10).yaw).toBeNaN();
  });
});

describe("quando o arrasto gira a câmera", () => {
  it("no modo rua, sem mouse travado — o caso do item", () => {
    expect(usaOlharPorToque({ mode: "walk", freeFlight: false, pointerLocked: false })).toBe(true);
  });

  it("no voo livre, sem mouse travado", () => {
    expect(usaOlharPorToque({ mode: "fly", freeFlight: true, pointerLocked: false })).toBe(true);
  });

  it("não no voo normal — ali a órbita já gira, e os dois juntos dobrariam o giro", () => {
    expect(usaOlharPorToque({ mode: "fly", freeFlight: false, pointerLocked: false })).toBe(false);
  });

  it("não com o mouse travado — no desktop quem manda é ele", () => {
    expect(usaOlharPorToque({ mode: "walk", freeFlight: false, pointerLocked: true })).toBe(false);
    expect(usaOlharPorToque({ mode: "fly", freeFlight: true, pointerLocked: true })).toBe(false);
  });

  it("não no interior — lá a navegação tem regra própria", () => {
    expect(usaOlharPorToque({ mode: "interior", freeFlight: false, pointerLocked: false })).toBe(false);
  });
});

describe("quando pedir o ponteiro travado", () => {
  it("no desktop com suporte, pede", () => {
    expect(podeTravarPonteiro({ ponteiroGrosso: false, suportaTravamento: true })).toBe(true);
  });

  it("no celular, nunca — no iPhone a chamada nem existe e lança erro", () => {
    expect(podeTravarPonteiro({ ponteiroGrosso: true, suportaTravamento: true })).toBe(false);
    expect(podeTravarPonteiro({ ponteiroGrosso: true, suportaTravamento: false })).toBe(false);
  });

  it("sem suporte, não pede nem no desktop", () => {
    expect(podeTravarPonteiro({ ponteiroGrosso: false, suportaTravamento: false })).toBe(false);
  });
});
