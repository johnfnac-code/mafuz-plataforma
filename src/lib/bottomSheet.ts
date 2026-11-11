/**
 * Matemática da folha inferior arrastável (item 87).
 *
 * No celular, a página do mapa mostrava a lista de imóveis como uma gaveta que
 * entrava pela ESQUERDA ocupando `w-full`: o mapa desaparecia por completo. Para
 * ver o mapa era preciso fechar a lista; para ver a lista, esconder o mapa. Numa
 * busca por mapa, os dois juntos SÃO a tela — é isso que o Google Maps acertou e
 * que o item pede.
 *
 * A folha inferior resolve porque tem estados intermediários: encostada embaixo
 * (só a alça e a contagem), na metade (lista e mapa dividindo a tela) e cheia
 * (lista com os filtros). O dedo escolhe, e o mapa nunca some do campo de visão
 * sem que a pessoa peça.
 *
 * As três decisões que fazem uma folha inferior parecer nativa ou quebrada:
 *
 *  1. PONTOS DE PARADA. Arrastar e soltar onde deu não é aceitável: a folha
 *     precisa cair num dos estados, senão a tela vira uma altura arbitrária
 *     diferente a cada uso.
 *  2. ARREMESSO. Um arrasto curto e rápido para cima significa "abre", não "mexe
 *     um pouco". Decidir só pela posição final ignora a intenção: o gesto
 *     natural é um flick de 30 px, que pela posição cairia de volta.
 *  3. LIMITES DUROS. A folha não passa do topo (viraria um vão preto) nem afunda
 *     abaixo do mínimo (a alça sairia da tela e nada a traria de volta).
 *
 * Fica em `lib` porque nenhuma das três se testa com jsdom: layout não existe
 * ali. Aqui são números.
 */

/** Estados da folha, do mais fechado ao mais aberto. */
export type SheetSnap = "peek" | "half" | "full";

export const SHEET_SNAPS: readonly SheetSnap[] = ["peek", "half", "full"] as const;

/**
 * Fração da altura da janela que cada estado ocupa.
 *
 * `peek` em 16% é a alça, a contagem e o topo do primeiro cartão — o suficiente
 * para dizer "há uma lista aqui" sem tirar o mapa do lugar. `full` para em 88% e
 * não em 100% de propósito: a faixa de mapa que sobra é o que lembra a pessoa de
 * que ela ainda está numa busca por mapa, e é onde ela toca para voltar.
 */
export const SHEET_FRACTION: Record<SheetSnap, number> = {
  peek: 0.16,
  half: 0.5,
  full: 0.88,
};

/**
 * Velocidade (px/s) a partir da qual o gesto decide por conta própria.
 *
 * 420 px/s é rápido para um arrasto deliberado e lento para um arremesso. Abaixo
 * disso vale a posição; acima, a direção.
 */
export const FLICK_VELOCITY = 420;

const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max);

/** Altura em px de um estado, dada a altura da janela. */
export const sheetHeight = (snap: SheetSnap, viewportHeight: number): number => {
  const altura = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 0;
  return Math.round(altura * SHEET_FRACTION[snap]);
};

/**
 * Altura livre durante o arrasto, já presa entre o mínimo e o máximo.
 *
 * `delta` é o deslocamento do dedo no sentido da tela: para CIMA é negativo, e
 * subir o dedo tem que AUMENTAR a folha — daí o menos.
 */
export const dragHeight = (
  alturaInicial: number,
  delta: number,
  viewportHeight: number,
): number =>
  clamp(
    alturaInicial - delta,
    sheetHeight("peek", viewportHeight),
    sheetHeight("full", viewportHeight),
  );

/** O estado cuja altura está mais perto da altura atual. */
export const nearestSnap = (altura: number, viewportHeight: number): SheetSnap => {
  let melhor: SheetSnap = SHEET_SNAPS[0];
  let menorDistancia = Infinity;
  for (const snap of SHEET_SNAPS) {
    const d = Math.abs(sheetHeight(snap, viewportHeight) - altura);
    if (d < menorDistancia) {
      menorDistancia = d;
      melhor = snap;
    }
  }
  return melhor;
};

/** O vizinho imediato na direção pedida. Nos extremos, devolve o próprio. */
export const adjacentSnap = (snap: SheetSnap, direcao: "up" | "down"): SheetSnap => {
  const i = SHEET_SNAPS.indexOf(snap);
  const j = direcao === "up" ? i + 1 : i - 1;
  return SHEET_SNAPS[clamp(j, 0, SHEET_SNAPS.length - 1)];
};

/**
 * Onde a folha para quando o dedo solta.
 *
 * `velocity` em px/s, positiva quando o dedo desce (o sentido da tela).
 *
 * Um arremesso move UM estado a partir de onde a folha estava — não salta para o
 * extremo. Saltar transformaria um flick curto para cima, do meio, em tela cheia,
 * o que é quase sempre mais do que a pessoa pediu.
 */
export const snapAfterDrag = (
  snapInicial: SheetSnap,
  alturaFinal: number,
  velocity: number,
  viewportHeight: number,
  limiar = FLICK_VELOCITY,
): SheetSnap => {
  if (Number.isFinite(velocity) && Math.abs(velocity) >= limiar) {
    return adjacentSnap(snapInicial, velocity < 0 ? "up" : "down");
  }
  return nearestSnap(alturaFinal, viewportHeight);
};

/**
 * Próximo estado ao TOCAR na alça (sem arrastar).
 *
 * Sobe até o fim e volta ao início: um alvo de toque que às vezes sobe e às vezes
 * desce, dependendo de um estado que a pessoa não vê, é pior do que um ciclo
 * previsível.
 */
export const nextSnapOnTap = (snap: SheetSnap): SheetSnap => {
  const i = SHEET_SNAPS.indexOf(snap);
  return SHEET_SNAPS[(i + 1) % SHEET_SNAPS.length];
};

/**
 * Altura do MAPA no celular: a área toda menos a folha em repouso.
 *
 * Primeira versão do item 87: o mapa ocupava a área inteira e a folha ficava
 * por cima. Em repouso ela cobria os 16% de baixo — exatamente onde o Google
 * põe os botões de zoom, o boneco do Street View e o logo (que os termos de uso
 * exigem visível). Encurtando o mapa na altura da folha em repouso, tudo isso
 * fica à vista; quando a pessoa sobe a folha, ela cobre o mapa de propósito,
 * como no próprio Google Maps.
 *
 * `dvh` e não `vh`: a folha mede `innerHeight`, que acompanha a barra de
 * endereço do celular — e `100vh` no iOS não acompanha.
 */
export const mapHeightAboveSheet = (): string =>
  `calc(100% - ${Math.round(SHEET_FRACTION.peek * 100)}dvh)`;

/**
 * A folha esconde o mapa por inteiro?
 *
 * É a pergunta que o item 87 faz. Nenhum estado pode responder `true` — se um
 * responder, a folha reproduziu a gaveta que ela substituiu.
 */
export const cobreOMapa = (snap: SheetSnap): boolean => SHEET_FRACTION[snap] >= 1;
