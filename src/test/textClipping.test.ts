/**
 * Texto cortado — guarda das regras de `src/index.css`.
 *
 * O site cortava título em vários lugares e sempre pela mesma causa: a Playfair
 * Display itálica desenha fora da caixa que o CSS reserva, e quem recorta
 * naquela caixa come pedaço de letra. Foram corrigidos os dois recortes reais:
 *
 *   • `background-clip: text` (.text-gradient) — o gradiente só pinta dentro do
 *     box; ascendente que passa dele fica transparente e some. Foi o "Aprenda a
 *     usar a White Stone", onde o topo do "h" e do "t" de White desapareceu.
 *   • `overflow: hidden` de `truncate`/`line-clamp` — recorta na borda do
 *     padding. Foi o título "Painel" do dashboard.
 *
 * A técnica é `padding` para esticar a área de recorte + `margin` negativa de
 * mesmo valor para o layout não se mexer. Este teste existe porque é fácil
 * alguém "limpar" um padding que parece decorativo e devolver o corte — sem
 * quebrar nada visível em nenhuma outra tela.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

/**
 * Corpo da regra cujo seletor abre uma linha. A âncora de início de linha é
 * necessária: `.text-gradient {` também casa dentro de
 * `.theme-invert .text-gradient {`, que é o override de tema e vem antes no
 * arquivo — sem a âncora o teste leria a regra errada.
 */
const bloco = (seletor: string): string => {
  const m = css.match(new RegExp(`^[ \\t]*${seletor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "m"));
  if (!m || m.index === undefined) return "";
  const abre = css.indexOf("{", m.index);
  const fecha = css.indexOf("}", abre);
  return css.slice(abre + 1, fecha);
};

/** Extrai um valor em `em` de uma propriedade dentro do bloco. */
const emDe = (corpo: string, prop: string): number | null => {
  const m = corpo.match(new RegExp(`${prop}:\\s*(-?[\\d.]+)em`));
  return m ? Number(m[1]) : null;
};

describe(".text-gradient", () => {
  const corpo = bloco(".text-gradient {");

  it("existe e continua recortando o gradiente no texto", () => {
    expect(corpo).toContain("bg-clip-text");
    expect(corpo).toContain("text-transparent");
  });

  it("tem respiro vertical — é o que devolve o topo das ascendentes", () => {
    const padding = emDe(corpo, "padding-block");
    expect(padding).not.toBeNull();
    expect(padding!).toBeGreaterThan(0);
  });

  it("tem respiro horizontal para a inclinação do itálico", () => {
    expect(emDe(corpo, "padding-inline")!).toBeGreaterThan(0);
  });

  it("devolve o espaço com margem negativa — o layout não pode se mexer", () => {
    expect(emDe(corpo, "margin-block")).toBe(-emDe(corpo, "padding-block")!);
    expect(emDe(corpo, "margin-inline")).toBe(-emDe(corpo, "padding-inline")!);
  });
});

describe("display que trunca", () => {
  const corpo = bloco(".font-display.truncate,");

  it("cobre truncate, overflow-hidden e line-clamp", () => {
    const i = css.indexOf(".font-display.truncate,");
    const cabecalho = css.slice(i, css.indexOf("{", i));
    expect(cabecalho).toContain(".font-display.overflow-hidden");
    expect(cabecalho).toContain('.font-display[class*="line-clamp-"]');
  });

  it("dá padding no fim da linha — a inclinação do itálico cabe", () => {
    expect(emDe(corpo, "padding-inline-end")!).toBeGreaterThan(0);
  });

  it("compensa com margem negativa igual", () => {
    expect(emDe(corpo, "margin-inline-end")).toBe(-emDe(corpo, "padding-inline-end")!);
    expect(emDe(corpo, "margin-block")).toBe(-emDe(corpo, "padding-block")!);
  });
});

describe("densidade compacta", () => {
  it("continua fora do CSS — ela reduzia a raiz para 14px e apertava tudo", () => {
    expect(css).not.toContain("html.density-compact {");
  });
});
