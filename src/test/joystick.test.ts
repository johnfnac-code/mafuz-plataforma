/**
 * Item 88 — o joystick de toque do mundo 3D.
 *
 * No celular a pessoa girava a câmera e não saía do lugar: os três modos de
 * movimento do motor leem WASD, e dois deles exigem `pointerLock`, que não existe
 * em toque.
 *
 * O que este arquivo protege são as quatro decisões que separam um joystick
 * usável de um frustrante — zona morta, saturação, curva de resposta e magnitude
 * na diagonal. Nenhuma delas aparece no código como algo óbvio, e todas as quatro
 * são invisíveis em revisão e evidentes na mão.
 */

import { describe, expect, it } from "vitest";
import {
  DEAD_ZONE,
  JOYSTICK_RADIUS,
  KEY_THRESHOLD,
  SEM_MOVIMENTO,
  joystickKnob,
  joystickToKeys,
  joystickVector,
  temMovimento,
} from "@/lib/joystick";

const R = JOYSTICK_RADIUS;

describe("zona morta", () => {
  it("dedo parado no centro não move nada", () => {
    expect(joystickVector(0, 0).magnitude).toBe(0);
  });

  it("tremor de quem segura o telefone não move", () => {
    /* Sem isto a câmera nunca para, e a pessoa não consegue LER a tela enquanto
       mantém o dedo no controle. */
    const tremor = R * (DEAD_ZONE - 0.05);
    expect(joystickVector(tremor, 0).magnitude).toBe(0);
    expect(joystickVector(0, tremor).magnitude).toBe(0);
  });

  it("logo depois da zona morta o comando começa perto de zero, não em degrau", () => {
    /* O erro comum: sair do repouso e o comando já valer 0,18 — o controle
       "salta" no primeiro milímetro. */
    const logoDepois = R * (DEAD_ZONE + 0.02);
    const v = joystickVector(0, -logoDepois);
    expect(v.magnitude).toBeGreaterThan(0);
    expect(v.magnitude).toBeLessThan(0.02);
  });
});

describe("saturação", () => {
  it("na borda entrega o comando cheio", () => {
    expect(joystickVector(0, -R).magnitude).toBeCloseTo(1, 5);
  });

  it("além da borda continua valendo 1 — o dedo sai do círculo o tempo todo", () => {
    /* Travar em zero fora do desenho parece que o controle quebrou. */
    expect(joystickVector(0, -R * 3).magnitude).toBeCloseTo(1, 5);
    expect(joystickVector(R * 10, 0).magnitude).toBeCloseTo(1, 5);
  });
});

describe("curva de resposta", () => {
  it("é mais precisa perto do centro que na borda", () => {
    /* Resposta linear dá meia velocidade ao primeiro movimento. Ao quadrado, o
       meio do curso entrega bem menos que metade. */
    const meio = joystickVector(0, -R * 0.6).magnitude;
    expect(meio).toBeLessThan(0.5);
    expect(meio).toBeGreaterThan(0);
  });

  it("é monotônica — mais dedo nunca é menos comando", () => {
    let anterior = -1;
    for (let d = 0; d <= R * 1.5; d += 2) {
      const m = joystickVector(0, -d).magnitude;
      expect(m).toBeGreaterThanOrEqual(anterior);
      anterior = m;
    }
  });
});

describe("direção", () => {
  it("para cima é para FRENTE", () => {
    /* O bug de joystick mais comum, e ele não aparece em teste nenhum que não
       seja sobre isso: `dy` chega no sentido da tela (baixo positivo). */
    expect(joystickVector(0, -R).y).toBeGreaterThan(0);
    expect(joystickVector(0, R).y).toBeLessThan(0);
  });

  it("direita é direita", () => {
    expect(joystickVector(R, 0).x).toBeGreaterThan(0);
    expect(joystickVector(-R, 0).x).toBeLessThan(0);
  });

  it("a diagonal não anda mais rápido que a reta", () => {
    /* `x` e `y` valendo 1 cada dariam velocidade 1,41 — a diagonal ficaria 41%
       mais rápida que ir reto. */
    const diagonal = joystickVector(R, -R);
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeLessThanOrEqual(1.0001);
    expect(diagonal.magnitude).toBeCloseTo(1, 5);
    /* E continua sendo diagonal: os dois eixos com o mesmo peso. */
    expect(diagonal.x).toBeCloseTo(diagonal.y, 5);
  });

  it("preserva a direção em ângulos quaisquer", () => {
    const v = joystickVector(R * 0.6, -R * 0.8);
    /* 0.6 / 0.8 = 0.75 na entrada; a razão sobrevive à curva de resposta. */
    expect(v.x / v.y).toBeCloseTo(0.75, 5);
  });

  it("entrada inválida não vira NaN na câmera", () => {
    for (const [dx, dy] of [[Number.NaN, 0], [0, Number.NaN], [Infinity, 0]]) {
      const v = joystickVector(dx, dy);
      expect(v).toEqual({ x: 0, y: 0, magnitude: 0 });
    }
    expect(joystickVector(10, 10, 0).magnitude).toBe(0);
  });
});

describe("desenho do bastão", () => {
  it("segue o dedo, não o comando", () => {
    /* Usar a curva de resposta para desenhar faria o bastão parecer preso perto
       do centro enquanto o dedo já está longe. */
    const d = R * 0.6;
    expect(joystickKnob(0, -d).y).toBeCloseTo(-d, 5);
    expect(joystickVector(0, -d).magnitude).toBeLessThan(0.6);
  });

  it("não escapa do círculo", () => {
    const k = joystickKnob(R * 5, R * 5);
    expect(Math.hypot(k.x, k.y)).toBeCloseTo(R, 5);
  });

  it("entrada inválida fica no centro", () => {
    expect(joystickKnob(Number.NaN, 0)).toEqual({ x: 0, y: 0 });
  });
});

describe("tradução para as teclas do motor", () => {
  it("neutro não pressiona nada", () => {
    expect(joystickToKeys(joystickVector(0, 0))).toEqual(SEM_MOVIMENTO);
    expect(temMovimento(SEM_MOVIMENTO)).toBe(false);
  });

  it("cada direção aciona a sua tecla", () => {
    expect(joystickToKeys(joystickVector(0, -R)).KeyW).toBe(true);
    expect(joystickToKeys(joystickVector(0, R)).KeyS).toBe(true);
    expect(joystickToKeys(joystickVector(R, 0)).KeyD).toBe(true);
    expect(joystickToKeys(joystickVector(-R, 0)).KeyA).toBe(true);
  });

  it("nunca aciona duas teclas opostas", () => {
    /* W e S juntos zeram o movimento no motor: o vetor soma e cancela. */
    for (const [dx, dy] of [[R, -R], [-R, R], [R * 0.4, -R * 0.9], [-R, -R]]) {
      const k = joystickToKeys(joystickVector(dx, dy));
      expect(k.KeyW && k.KeyS).toBe(false);
      expect(k.KeyA && k.KeyD).toBe(false);
    }
  });

  it("a diagonal aciona as duas teclas certas", () => {
    const k = joystickToKeys(joystickVector(R, -R));
    expect(k.KeyW).toBe(true);
    expect(k.KeyD).toBe(true);
    expect(k.KeyS).toBe(false);
    expect(k.KeyA).toBe(false);
  });

  it("toque de raspão não dispara movimento cheio", () => {
    /* O motor anda em velocidade cheia ou nada — é o preço de passar por teclas.
       O limiar existe por isso: sem ele, roçar o controle faz a câmera disparar. */
    const raspao = joystickVector(0, -R * 0.4);
    expect(raspao.magnitude).toBeLessThan(KEY_THRESHOLD);
    expect(temMovimento(joystickToKeys(raspao))).toBe(false);
  });

  it("o curso cheio sempre dispara", () => {
    expect(temMovimento(joystickToKeys(joystickVector(0, -R)))).toBe(true);
  });
});
