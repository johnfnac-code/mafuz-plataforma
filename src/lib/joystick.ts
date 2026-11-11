/**
 * Matemática de um joystick de toque (itens 88 e 89).
 *
 * O mundo 3D e o walkthrough foram desenhados para teclado: `moveWithKeyboard`,
 * `moveFreeFlight` e `moveOnFoot` leem WASD. No celular não existe WASD, e não
 * existe `pointerLock` — que é o que os dois modos de caminhada exigem para
 * mover. Resultado: no telefone a pessoa gira a câmera e não sai do lugar.
 *
 * Um joystick na tela resolve, mas só se a matemática estiver certa. Os quatro
 * problemas que separam um joystick usável de um frustrante:
 *
 *  1. ZONA MORTA. O dedo apoiado no controle nunca fica parado — há sempre um
 *     ou dois pixels de tremor. Sem zona morta a câmera nunca para, e a pessoa
 *     não consegue LER a tela enquanto segura o controle.
 *  2. SATURAÇÃO. Arrastar o dedo além da borda do controle tem que continuar
 *     valendo: o dedo sai do círculo desenhado o tempo todo, e travar em zero
 *     lá fora parece que o controle quebrou.
 *  3. CURVA DE RESPOSTA. Deslocamento linear dá controle grosseiro no começo —
 *     o mínimo movimento já é meia velocidade. Elevar ao quadrado (mantendo o
 *     sinal) dá precisão perto do centro e força total na borda.
 *  4. MAGNITUDE, NÃO SOMA. Na diagonal, `x` e `y` valendo 1 cada dariam
 *     velocidade 1,41 — a diagonal ficaria 41% mais rápida. A magnitude é presa
 *     em 1 e a direção preservada.
 *
 * Tudo aqui é função pura sobre números. É o que permite testar as quatro
 * decisões sem WebGL, sem toque e sem dispositivo.
 */

/** Deslocamento normalizado do joystick. `y` positivo é PARA FRENTE. */
export interface JoystickVector {
  x: number;
  y: number;
  /** Comprimento do vetor, 0..1. É a "intensidade" do comando. */
  magnitude: number;
}

export const NEUTRO: JoystickVector = { x: 0, y: 0, magnitude: 0 };

/**
 * Fração do raio abaixo da qual o comando é zero.
 *
 * 18% é largo para um controle de dedo: o polegar apoiado cobre uns 12 mm, e o
 * tremor de quem segura o telefone com uma mão só passa dos 10%.
 */
export const DEAD_ZONE = 0.18;

/**
 * Raio do controle em px — a distância do centro que equivale a 100%.
 *
 * 52 px é o que o polegar alcança sem soltar o telefone, medido do canto
 * inferior. Maior que isso exige reposicionar a mão, que é o oposto do "uso com
 * uma mão só" que o item 89 pede.
 */
export const JOYSTICK_RADIUS = 52;

/** A partir de que magnitude um eixo vira "tecla pressionada". Ver `joystickToKeys`. */
export const KEY_THRESHOLD = 0.35;

const clamp = (v: number, min: number, max: number): number =>
  Math.min(Math.max(v, min), max);

/**
 * Converte o deslocamento do dedo (em px, relativo ao centro) num vetor de
 * comando.
 *
 * `dy` chega no sentido da tela (para baixo é positivo) e sai invertido: para
 * cima é para frente. Errar esse sinal é o bug de joystick mais comum, e ele não
 * aparece em teste nenhum que não seja sobre isso.
 */
export const joystickVector = (
  dx: number,
  dy: number,
  raio = JOYSTICK_RADIUS,
  deadZone = DEAD_ZONE,
): JoystickVector => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || raio <= 0) return NEUTRO;

  const distancia = Math.hypot(dx, dy);
  if (distancia === 0) return NEUTRO;

  /* Saturação (problema 2): além da borda vale 1, não zero. */
  const bruta = clamp(distancia / raio, 0, 1);

  /* Zona morta (problema 1) reescalada: logo depois dela o comando começa em 0,
     não em 0,18 — senão o controle "salta" ao sair do repouso. */
  if (bruta <= deadZone) return NEUTRO;
  const normalizada = (bruta - deadZone) / (1 - deadZone);

  /* Curva de resposta (problema 3). */
  const magnitude = normalizada * normalizada;

  /* Direção unitária × magnitude (problema 4): a diagonal não acelera. */
  const ux = dx / distancia;
  const uy = dy / distancia;

  return { x: ux * magnitude, y: -uy * magnitude, magnitude };
};

/**
 * Posição visual do bastão dentro do controle, em px relativos ao centro.
 *
 * Não é `joystickVector` de volta: o desenho segue o DEDO (linear, saturado no
 * raio), enquanto o comando segue a curva de resposta. Usar o comando para
 * desenhar faria o bastão parecer preso perto do centro.
 */
export const joystickKnob = (
  dx: number,
  dy: number,
  raio = JOYSTICK_RADIUS,
): { x: number; y: number } => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, y: 0 };
  const distancia = Math.hypot(dx, dy);
  if (distancia <= raio || distancia === 0) return { x: dx, y: dy };
  return { x: (dx / distancia) * raio, y: (dy / distancia) * raio };
};

/** As teclas de movimento que o motor 3D já entende. */
export interface MovementKeys {
  KeyW: boolean;
  KeyA: boolean;
  KeyS: boolean;
  KeyD: boolean;
}

export const SEM_MOVIMENTO: MovementKeys = {
  KeyW: false,
  KeyA: false,
  KeyS: false,
  KeyD: false,
};

/**
 * Traduz o vetor para as quatro teclas do motor.
 *
 * Por que passar por teclas em vez de mexer na câmera direto: os três modos de
 * movimento do `WorldEngine` (voo, voo livre, a pé) já leem `this.keys`, cada um
 * com a sua velocidade, o seu turbo e a sua colagem no terreno. Alimentar as
 * teclas herda os três de graça. Uma via paralela de movimento significaria
 * reimplementar — e divergir — de tudo isso.
 *
 * O preço é que a intensidade analógica se perde: o motor anda em velocidade
 * cheia ou nada. É uma troca consciente, e o limiar de 0,35 existe por ela — com
 * limiar baixo, um toque de raspão dispara movimento total.
 */
export const joystickToKeys = (v: JoystickVector, limiar = KEY_THRESHOLD): MovementKeys => ({
  KeyW: v.y > limiar,
  KeyS: v.y < -limiar,
  KeyD: v.x > limiar,
  KeyA: v.x < -limiar,
});

/** Alguma direção acionada? É o que decide se o controle está "em uso". */
export const temMovimento = (keys: MovementKeys): boolean =>
  keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD;
