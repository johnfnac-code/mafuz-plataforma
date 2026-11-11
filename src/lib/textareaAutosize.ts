/**
 * Campo de texto que cresce com o conteúdo.
 *
 * O chat da Gabi IA usava `<textarea rows={1}>` com `min-h`/`max-h` no CSS e nada
 * mais. `rows={1}` fixa a ALTURA em uma linha; o texto que passa disso rola por
 * dentro do campo. No desktop passa quase batido — a linha é longa. No celular
 * a linha cabe umas cinco palavras, e a pessoa escrevendo "procuro apartamento
 * de 3 quartos no Vila da Serra até 2 milhões" vê só o fim da própria frase, sem
 * como reler o que digitou antes de enviar.
 *
 * `<textarea>` não cresce sozinho em CSS nenhum: a altura automática exige medir
 * `scrollHeight` e escrever `style.height`. O cálculo mora aqui, separado do
 * componente, porque é ele que tem as três decisões que erram na mão:
 *
 *   1. zerar a altura antes de medir — sem isso `scrollHeight` nunca DIMINUI, e
 *      o campo que cresceu não volta quando a pessoa apaga o texto;
 *   2. um teto, senão uma mensagem longa empurra a conversa inteira para fora
 *      da tela e o campo vira a página;
 *   3. rolagem só depois do teto: `overflow-y: auto` sempre ligado faz o
 *      navegador reservar espaço de barra e o texto "pula" a cada linha nova.
 */

/** Uma linha do campo de chat, com o `line-height` que ele usa (`text-sm`). */
export const CAMPO_MIN_PX = 24;

/**
 * Teto em ~6 linhas. Acima disso o campo rola por dentro.
 *
 * Vale para celular: 160px de campo + a barra de sugestões ainda deixam a última
 * resposta da IA visível numa tela de 667px de altura com o teclado aberto.
 */
export const CAMPO_MAX_PX = 160;

export interface LimitesDoCampo {
  min?: number;
  max?: number;
}

export interface AlturaDoCampo {
  /** Altura em px a escrever em `style.height`. */
  altura: number;
  /** `"auto"` só quando o conteúdo passou do teto. Ver decisão 3. */
  overflowY: "auto" | "hidden";
}

/**
 * Altura para um dado `scrollHeight`, presa entre o mínimo e o teto.
 *
 * `scrollHeight` inválido (0, negativo, NaN — jsdom e o primeiro paint devolvem
 * 0) cai no mínimo em vez de colapsar o campo.
 */
export const alturaDoCampo = (
  scrollHeight: number,
  { min = CAMPO_MIN_PX, max = CAMPO_MAX_PX }: LimitesDoCampo = {},
): AlturaDoCampo => {
  const medido = Number.isFinite(scrollHeight) && scrollHeight > 0 ? scrollHeight : min;
  return {
    altura: Math.min(Math.max(medido, min), max),
    overflowY: medido > max ? "auto" : "hidden",
  };
};

/**
 * Aplica a altura ao elemento. Chamar a cada mudança de valor.
 *
 * A ordem importa: `height = "auto"` primeiro (decisão 1), medir depois.
 */
export const ajustarAlturaDoCampo = (
  el: HTMLTextAreaElement | null | undefined,
  limites?: LimitesDoCampo,
): AlturaDoCampo | null => {
  if (!el) return null;
  el.style.height = "auto";
  const resultado = alturaDoCampo(el.scrollHeight, limites);
  el.style.height = `${resultado.altura}px`;
  el.style.overflowY = resultado.overflowY;
  return resultado;
};
