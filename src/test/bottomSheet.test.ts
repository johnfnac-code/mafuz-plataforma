/**
 * Item 87 — a folha inferior da busca no mapa, no celular.
 *
 * A lista de imóveis era uma gaveta que entrava pela ESQUERDA com `w-full`: o
 * mapa desaparecia por completo. Para ver o mapa, fechar a lista; para ver a
 * lista, esconder o mapa. Numa página chamada "Buscar no Mapa", os dois juntos SÃO
 * a tela.
 *
 * A folha resolve por ter estados intermediários. Este arquivo fixa as três
 * decisões que fazem uma folha inferior parecer nativa ou quebrada — pontos de
 * parada, arremesso e limites duros — nenhuma delas testável em jsdom, que não
 * calcula layout.
 */

import { describe, expect, it } from "vitest";
import {
  FLICK_VELOCITY,
  mapHeightAboveSheet,
  SHEET_FRACTION,
  SHEET_SNAPS,
  adjacentSnap,
  cobreOMapa,
  dragHeight,
  nearestSnap,
  nextSnapOnTap,
  sheetHeight,
  snapAfterDrag,
} from "@/lib/bottomSheet";

/** Uma tela de celular comum, de pé. */
const VH = 800;

describe("as paradas", () => {
  it("nenhuma delas cobre o mapa — é o item inteiro", () => {
    /* Se qualquer parada chegasse a 100%, a folha teria reproduzido a gaveta que
       ela substituiu. */
    for (const snap of SHEET_SNAPS) {
      expect(cobreOMapa(snap)).toBe(false);
      expect(SHEET_FRACTION[snap]).toBeLessThan(1);
    }
  });

  it("crescem na ordem, sem empate", () => {
    const alturas = SHEET_SNAPS.map((s) => sheetHeight(s, VH));
    for (let i = 1; i < alturas.length; i++) {
      expect(alturas[i]).toBeGreaterThan(alturas[i - 1]);
    }
  });

  it("a menor mostra a alça e a contagem, não uma tira inútil", () => {
    /* Abaixo de uns 100px a alça e a linha de resumo não caberiam, e a folha
       viraria um enfeite na borda da tela. */
    expect(sheetHeight("peek", VH)).toBeGreaterThanOrEqual(100);
  });

  it("altura de janela inválida não vira NaN no layout", () => {
    for (const vh of [0, -100, Number.NaN]) {
      expect(sheetHeight("half", vh)).toBe(0);
    }
  });
});

describe("limites do arrasto", () => {
  it("subir o dedo aumenta a folha", () => {
    /* O sinal: `delta` é o deslocamento na tela, e para cima é NEGATIVO. Trocar
       isso inverte o gesto inteiro e é invisível em revisão. */
    const inicial = sheetHeight("half", VH);
    expect(dragHeight(inicial, -100, VH)).toBeGreaterThan(inicial);
    expect(dragHeight(inicial, 100, VH)).toBeLessThan(inicial);
  });

  it("não passa do topo — não abre vão preto acima da folha", () => {
    expect(dragHeight(sheetHeight("full", VH), -5000, VH)).toBe(sheetHeight("full", VH));
  });

  it("não afunda abaixo do mínimo — a alça não sai da tela", () => {
    /* Sem o piso, a folha desce até fora e nada a traz de volta. */
    expect(dragHeight(sheetHeight("peek", VH), 5000, VH)).toBe(sheetHeight("peek", VH));
  });
});

describe("onde a folha para ao soltar", () => {
  it("arrasto lento cai na parada mais próxima", () => {
    const quaseMetade = sheetHeight("half", VH) - 10;
    expect(snapAfterDrag("peek", quaseMetade, 0, VH)).toBe("half");

    const quasePeek = sheetHeight("peek", VH) + 10;
    expect(snapAfterDrag("half", quasePeek, 0, VH)).toBe("peek");
  });

  it("arremesso para cima abre, mesmo com deslocamento curto", () => {
    /* O gesto natural é um flick de 30 px. Decidindo só pela posição, ele cairia
       de volta — e o controle pareceria não responder. */
    const quaseParado = sheetHeight("peek", VH) + 20;
    expect(snapAfterDrag("peek", quaseParado, -FLICK_VELOCITY - 1, VH)).toBe("half");
  });

  it("arremesso para baixo fecha", () => {
    const quaseParado = sheetHeight("half", VH) - 20;
    expect(snapAfterDrag("half", quaseParado, FLICK_VELOCITY + 1, VH)).toBe("peek");
  });

  it("o arremesso move UMA parada, não salta para o extremo", () => {
    /* Um flick curto para cima, do meio, virando tela cheia é quase sempre mais
       do que a pessoa pediu. */
    expect(snapAfterDrag("half", sheetHeight("half", VH), -5000, VH)).toBe("full");
    expect(snapAfterDrag("peek", sheetHeight("peek", VH), -5000, VH)).toBe("half");
  });

  it("arremesso nos extremos não sai da lista de paradas", () => {
    expect(snapAfterDrag("full", sheetHeight("full", VH), -5000, VH)).toBe("full");
    expect(snapAfterDrag("peek", sheetHeight("peek", VH), 5000, VH)).toBe("peek");
  });

  it("velocidade abaixo do limiar deixa a posição decidir", () => {
    const naMetade = sheetHeight("half", VH);
    expect(snapAfterDrag("peek", naMetade, FLICK_VELOCITY - 1, VH)).toBe("half");
  });

  it("velocidade inválida não trava a folha no lugar", () => {
    const naMetade = sheetHeight("half", VH);
    expect(snapAfterDrag("peek", naMetade, Number.NaN, VH)).toBe("half");
  });
});

describe("parada mais próxima", () => {
  it("acerta cada parada exata", () => {
    for (const snap of SHEET_SNAPS) {
      expect(nearestSnap(sheetHeight(snap, VH), VH)).toBe(snap);
    }
  });

  it("alturas fora da faixa caem no extremo mais próximo", () => {
    expect(nearestSnap(-500, VH)).toBe("peek");
    expect(nearestSnap(VH * 5, VH)).toBe("full");
  });
});

describe("o mapa termina onde a folha começa", () => {
  it("reserva exatamente a altura da folha em repouso", () => {
    /* Os botões de zoom, o Street View e o logo do Google ficam no pé do mapa.
       Com a folha por cima, sumiam — e o logo visível é exigência de uso. */
    expect(mapHeightAboveSheet()).toBe(`calc(100% - ${Math.round(SHEET_FRACTION.peek * 100)}dvh)`);
  });

  it("usa dvh — acompanha a barra de endereço do celular, como a folha", () => {
    expect(mapHeightAboveSheet()).toContain("dvh");
    expect(mapHeightAboveSheet()).not.toMatch(/\d+vh/);
  });
});

describe("vizinhos e toque na alça", () => {
  it("o vizinho respeita os extremos", () => {
    expect(adjacentSnap("peek", "down")).toBe("peek");
    expect(adjacentSnap("full", "up")).toBe("full");
    expect(adjacentSnap("half", "up")).toBe("full");
    expect(adjacentSnap("half", "down")).toBe("peek");
  });

  it("tocar a alça é um ciclo previsível", () => {
    /* Um alvo de toque que às vezes sobe e às vezes desce, dependendo de um
       estado que a pessoa não vê, é pior que um ciclo. */
    expect(nextSnapOnTap("peek")).toBe("half");
    expect(nextSnapOnTap("half")).toBe("full");
    expect(nextSnapOnTap("full")).toBe("peek");
  });

  it("o ciclo passa por todas as paradas e volta", () => {
    let s = SHEET_SNAPS[0];
    const visitadas = new Set([s]);
    for (let i = 0; i < SHEET_SNAPS.length; i++) {
      s = nextSnapOnTap(s);
      visitadas.add(s);
    }
    expect(visitadas.size).toBe(SHEET_SNAPS.length);
    expect(s).toBe(SHEET_SNAPS[0]);
  });
});
