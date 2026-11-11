/**
 * Item 101 — o campo de texto da WS IA cresce com o conteúdo.
 *
 * No celular a linha do chat cabe umas cinco palavras. Com `rows={1}` e altura
 * fixa, quem escreve "procuro apartamento de 3 quartos no Vila da Serra até 2
 * milhões" vê só o fim da própria frase e não tem como reler antes de enviar.
 *
 * O que este teste protege são as três decisões que erram na mão — zerar antes
 * de medir, ter teto, e rolar só depois do teto. As três são invisíveis no
 * código do componente e óbvias no comportamento.
 */

import { describe, expect, it } from "vitest";
import {
  ajustarAlturaDoCampo,
  alturaDoCampo,
  CAMPO_MAX_PX,
  CAMPO_MIN_PX,
} from "@/lib/textareaAutosize";

/** `<textarea>` de mentira: só o que o autosize lê e escreve. */
const campoFalso = (scrollHeight: number) => {
  const style: Record<string, string> = {};
  return {
    style: style as unknown as CSSStyleDeclaration,
    /* Getter, não valor: o autosize escreve `height = "auto"` ANTES de medir, e
       é justamente essa ordem que o teste de encolher verifica. */
    get scrollHeight() {
      return style.height === "auto" ? scrollHeight : 0;
    },
    lidoComHeight: () => style.height,
  } as unknown as HTMLTextAreaElement & { lidoComHeight: () => string };
};

describe("alturaDoCampo", () => {
  it("uma linha fica no mínimo", () => {
    expect(alturaDoCampo(CAMPO_MIN_PX).altura).toBe(CAMPO_MIN_PX);
  });

  it("cresce junto com o conteúdo", () => {
    const duasLinhas = alturaDoCampo(CAMPO_MIN_PX * 2);
    expect(duasLinhas.altura).toBe(CAMPO_MIN_PX * 2);
    expect(duasLinhas.altura).toBeGreaterThan(alturaDoCampo(CAMPO_MIN_PX).altura);
  });

  it("para no teto — o campo não vira a página", () => {
    expect(alturaDoCampo(CAMPO_MAX_PX * 3).altura).toBe(CAMPO_MAX_PX);
  });

  it("só liga a rolagem depois do teto", () => {
    /* Barra sempre ligada faz o navegador reservar espaço e o texto "pula" a
       cada linha nova — o efeito colateral que quase sempre vem com o autosize. */
    expect(alturaDoCampo(CAMPO_MAX_PX - 1).overflowY).toBe("hidden");
    expect(alturaDoCampo(CAMPO_MAX_PX).overflowY).toBe("hidden");
    expect(alturaDoCampo(CAMPO_MAX_PX + 1).overflowY).toBe("auto");
  });

  it("medida inválida não colapsa o campo", () => {
    /* jsdom e o primeiro paint devolvem 0. Um campo de 0px é um campo que a
       pessoa não consegue tocar. */
    for (const medida of [0, -40, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(alturaDoCampo(medida).altura).toBe(CAMPO_MIN_PX);
    }
  });

  it("respeita limites customizados", () => {
    expect(alturaDoCampo(500, { min: 10, max: 90 }).altura).toBe(90);
    expect(alturaDoCampo(5, { min: 10, max: 90 }).altura).toBe(10);
  });
});

describe("ajustarAlturaDoCampo", () => {
  it("escreve altura e overflow no elemento", () => {
    const el = campoFalso(CAMPO_MIN_PX * 3);
    const r = ajustarAlturaDoCampo(el);

    expect(r?.altura).toBe(CAMPO_MIN_PX * 3);
    expect(el.style.height).toBe(`${CAMPO_MIN_PX * 3}px`);
    expect(el.style.overflowY).toBe("hidden");
  });

  it("zera a altura antes de medir — é o que permite ENCOLHER", () => {
    /* O campo falso só devolve `scrollHeight` real quando encontra
       `height: "auto"`. Se a implementação medisse antes de zerar, leria 0 e o
       campo que cresceu nunca voltaria ao tamanho de uma linha. */
    const el = campoFalso(CAMPO_MIN_PX * 4);
    el.style.height = "96px";

    expect(ajustarAlturaDoCampo(el)?.altura).toBe(CAMPO_MIN_PX * 4);
  });

  it("não quebra sem elemento — o ref é null no primeiro render", () => {
    expect(ajustarAlturaDoCampo(null)).toBeNull();
    expect(ajustarAlturaDoCampo(undefined)).toBeNull();
  });
});
