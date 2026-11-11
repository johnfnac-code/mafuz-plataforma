// Desafio de vivacidade — o que separa "a pessoa está na frente da câmera" de
// "alguém segurou uma foto do corretor".
//
// O servidor sorteia uma sequência de ações, o cliente captura um quadro por
// ação e devolve tudo junto. Cada quadro é analisado pelo Rekognition DetectFaces
// e conferido contra a ação que deveria representar. Uma foto impressa não vira
// o rosto nem fecha os olhos; um print de tela também não.
//
// LIMITE CONHECIDO: isto não é vivacidade certificada. Um vídeo gravado sob
// medida, com a pessoa executando todas as ações, ainda pode ser recortado e
// reenviado. Para antifraude forte o caminho é o AWS Face Liveness (sessão
// dedicada + componente FaceLivenessDetector do Amplify no front). A sequência
// sorteada no servidor e consumida uma única vez limita esse ataque, não o mata.
import { detectSingleFace, VerificationError, type DetectedFace } from "./rekognition.ts";

export type LivenessStep = "center" | "turn" | "close_eyes";

export const STEP_INSTRUCTIONS: Record<LivenessStep, string> = {
  center: "Olhe para a câmera, rosto centralizado",
  turn: "Vire o rosto para o lado",
  close_eyes: "Feche os olhos",
};

/**
 * Sorteia a sequência. "center" é sempre o primeiro — é o quadro usado no match
 * biométrico, e queremos o rosto de frente para isso. As outras duas ações vêm
 * embaralhadas, então o cliente não sabe de antemão o que será pedido.
 */
export const pickChallenge = (): LivenessStep[] => {
  const rest: LivenessStep[] = ["turn", "close_eyes"];
  if (crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 1) rest.reverse();
  return ["center", ...rest];
};

// Limiares. Nitidez baixa demais costuma ser foto de tela ou câmera suja;
// ambos atrapalham o match e merecem falha explícita em vez de "não bateu".
const MIN_SHARPNESS = 10;
const MIN_FACE_CONFIDENCE = 90;
const CENTER_MAX_YAW = 18;      // graus — de frente
const TURN_MIN_YAW = 20;        // graus — virado de verdade
const EYES_CLOSED_MIN_CONFIDENCE = 70;

export interface LivenessResult {
  ok: boolean;
  reason?: string;
  /** Quadro "center" — é ele que vai para o CompareFaces. */
  centerFrame: string;
}

const checkStep = (step: LivenessStep, face: DetectedFace): string | null => {
  if (face.confidence < MIN_FACE_CONFIDENCE) return "Não deu para enxergar o rosto com clareza.";
  if (face.sharpness < MIN_SHARPNESS) return "Imagem borrada. Segure o aparelho firme e tente de novo.";

  switch (step) {
    case "center":
      if (Math.abs(face.yaw) > CENTER_MAX_YAW) return "Olhe direto para a câmera no primeiro passo.";
      if (!face.eyesOpen) return "Mantenha os olhos abertos no primeiro passo.";
      return null;

    case "turn":
      // Só a MAGNITUDE do yaw é checada, nunca o lado. O sinal que o Rekognition
      // usa e o espelhamento do preview da câmera se combinam de forma diferente
      // por dispositivo — exigir "esquerda" reprovaria gente honesta virando
      // corretamente. Virar de verdade, para qualquer lado, já é o que uma foto
      // estática não consegue fazer.
      if (Math.abs(face.yaw) < TURN_MIN_YAW) return "Vire o rosto mais para o lado.";
      return null;

    case "close_eyes":
      if (face.eyesOpen) return "Feche os olhos no passo indicado.";
      if (face.eyesOpenConfidence < EYES_CLOSED_MIN_CONFIDENCE) {
        return "Não deu para confirmar que os olhos estavam fechados. Tente de novo.";
      }
      return null;
  }
};

/**
 * Roda o desafio. `frames` precisa vir na mesma ordem de `steps` — o cliente
 * captura um quadro por instrução exibida.
 */
export const verifyLiveness = async (
  steps: LivenessStep[],
  frames: string[],
): Promise<LivenessResult> => {
  if (frames.length !== steps.length) {
    throw new VerificationError("Captura incompleta. Refaça a verificação.", "captura_incompleta");
  }

  const faces = await Promise.all(frames.map((f) => detectSingleFace(f)));

  for (let i = 0; i < steps.length; i++) {
    const reason = checkStep(steps[i], faces[i]);
    if (reason) return { ok: false, reason, centerFrame: frames[0] };
  }

  // Todos os quadros idênticos = a mesma foto reenviada três vezes. Se pose e
  // abertura dos olhos não variaram nada entre os passos, não houve movimento.
  const yawSpread = Math.max(...faces.map((f) => f.yaw)) - Math.min(...faces.map((f) => f.yaw));
  const blinked = faces.some((f) => !f.eyesOpen) && faces.some((f) => f.eyesOpen);
  if (yawSpread < 5 && !blinked) {
    return {
      ok: false,
      reason: "Não detectamos movimento entre os passos. Refaça seguindo cada instrução.",
      centerFrame: frames[0],
    };
  }

  return { ok: true, centerFrame: frames[0] };
};
