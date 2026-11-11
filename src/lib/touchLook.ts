/**
 * Olhar em volta pelo toque, no mundo 3D (item 88).
 *
 * O joystick resolveu ANDAR no celular, mas no modo rua e no voo livre a pessoa
 * não conseguia GIRAR: nesses dois modos a câmera só gira com o mouse travado
 * (`PointerLockControls`), e travar o ponteiro não existe em tela de toque. O
 * resultado era andar sempre na mesma direção, sem poder olhar para a fachada ao
 * lado.
 *
 * A solução é o gesto que todo mundo já conhece do Street View: arrastar o dedo
 * na tela gira a vista. As decisões que importam:
 *
 *  1. O CONTEÚDO SEGUE O DEDO. Arrastar para a direita traz o que estava à
 *     esquerda — como no Street View e, principalmente, como o próprio modo voo
 *     desta tela (a órbita do OrbitControls funciona assim). Dois sentidos opostos
 *     na mesma experiência, dependendo do modo, seriam o pior dos mundos.
 *  2. INCLINAÇÃO PRESA. Sem limite, olhar para cima além da vertical vira a
 *     câmera de ponta-cabeça e o joystick passa a andar "para trás".
 *  3. SÓ TOQUE GIRA ASSIM. No desktop o mouse continua travando o ponteiro — é
 *     melhor lá, e mudar isso seria mexer no que funciona.
 *
 * Funções puras: nenhuma delas se testa com WebGL, e todas se testam com números.
 */

/**
 * Radianos por pixel de arrasto.
 *
 * O mouse travado usa 0,002; o dedo precisa de mais porque a tela é pequena.
 * Com 0,005, atravessar um celular de 360 px gira ~103° — meia volta em dois
 * arrastos, sem que um tremor de dedo mexa a vista de forma visível.
 */
export const TOUCH_LOOK_SENSITIVITY = 0.005;

/** Quanto se pode inclinar para cima ou para baixo, a partir do horizonte. */
export const PITCH_LIMIT = Math.PI / 2 - 0.05;

export interface Olhar {
  /** Giro horizontal, em radianos. */
  yaw: number;
  /** Inclinação, em radianos. Positivo olha para cima. */
  pitch: number;
}

/** Leva um ângulo para (-π, π]: sem isso o yaw cresce sem fim a cada volta. */
const normalizarAngulo = (a: number): number => {
  const volta = Math.PI * 2;
  let r = a % volta;
  if (r > Math.PI) r -= volta;
  if (r <= -Math.PI) r += volta;
  return r;
};

/**
 * Nova orientação depois de um arrasto de `dx`, `dy` pixels (sentido da tela).
 *
 * Conteúdo segue o dedo (decisão 1): dedo para a direita aumenta o yaw (a vista
 * gira para a esquerda); dedo para baixo aumenta o pitch (a vista sobe).
 *
 * Entrada inválida devolve a orientação intacta — um NaN aqui vira NaN na
 * câmera, e a cena some até recarregar a página.
 */
export const aplicarOlharPorToque = (
  atual: Olhar,
  dx: number,
  dy: number,
  sensibilidade = TOUCH_LOOK_SENSITIVITY,
): Olhar => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(sensibilidade)) return atual;
  if (!Number.isFinite(atual.yaw) || !Number.isFinite(atual.pitch)) return atual;

  const yaw = normalizarAngulo(atual.yaw + dx * sensibilidade);
  const pitch = Math.min(Math.max(atual.pitch + dy * sensibilidade, -PITCH_LIMIT), PITCH_LIMIT);
  return { yaw, pitch };
};

export interface EstadoDoMundo {
  mode: string;
  freeFlight: boolean;
  pointerLocked: boolean;
}

/**
 * O arrasto de toque deve girar a câmera agora?
 *
 * Só nos dois modos que dependiam do ponteiro travado — rua e voo livre. No voo
 * normal quem gira é a órbita do OrbitControls, que já funciona com o dedo; girar
 * pelos dois ao mesmo tempo daria o dobro da rotação. E se o ponteiro estiver
 * travado (mouse), quem manda é ele.
 */
export const usaOlharPorToque = ({ mode, freeFlight, pointerLocked }: EstadoDoMundo): boolean =>
  !pointerLocked && (mode === "walk" || (mode === "fly" && freeFlight));

/**
 * Pode pedir o ponteiro travado?
 *
 * O motor pedia o travamento a cada toque no modo rua. No iPhone o Safari não
 * tem `requestPointerLock` — a chamada lança erro dentro do handler de clique —
 * e no Android ela falha sem mouse. Com ponteiro "grosso" (dedo) como principal,
 * nem tenta: o giro é pelo arrasto.
 */
export const podeTravarPonteiro = ({
  ponteiroGrosso,
  suportaTravamento,
}: {
  ponteiroGrosso: boolean;
  suportaTravamento: boolean;
}): boolean => suportaTravamento && !ponteiroGrosso;
