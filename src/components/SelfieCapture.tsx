import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Camera, CameraOff, CheckCircle2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChallengeStep } from "@/lib/faceVerification";

/**
 * Captura os quadros do desafio de vivacidade.
 *
 * O desafio (quais ações, em que ordem) vem SORTEADO DO SERVIDOR — este
 * componente só executa a sequência recebida. Ele não decide nada e não conhece
 * os critérios de aprovação: manda os quadros e espera o veredito.
 *
 * A captura é automática, com contagem regressiva, porque um dos passos é
 * "feche os olhos" — não daria para pedir um clique no momento certo.
 */

// Largura de saída dos quadros. 720px dá folga sobrando para o rosto ficar acima
// dos 80px que o Rekognition pede, e mantém o JPEG na casa das centenas de KB —
// três desses ainda cabem no payload da edge function.
const CAPTURE_WIDTH = 720;
const JPEG_QUALITY = 0.85;
const COUNTDOWN_SECONDS = 3;

interface SelfieCaptureProps {
  steps: ChallengeStep[];
  onComplete: (frames: string[]) => void;
  onCancel: () => void;
  /** Trava os controles enquanto o servidor analisa. */
  busy?: boolean;
}

type CameraState = "idle" | "starting" | "ready" | "denied" | "unavailable";

const SelfieCapture = ({ steps, onComplete, onCancel, busy }: SelfieCaptureProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const framesRef = useRef<string[]>([]);
  // onComplete costuma vir como arrow inline do pai; guardar em ref evita que
  // uma nova identidade a cada render reinicie a contagem no meio.
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [stepIndex, setStepIndex] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("unavailable");
      return;
    }
    setCameraState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraState("ready");
    } catch (err) {
      // NotAllowedError = usuário negou; o resto (sem câmera, em uso por outro
      // app) cai em "unavailable", que sugere outra saída na UI.
      setCameraState((err as DOMException)?.name === "NotAllowedError" ? "denied" : "unavailable");
    }
  }, []);

  useEffect(() => {
    startCamera();
    return stopCamera;
  }, [startCamera, stopCamera]);

  /** Quadro atual do vídeo → JPEG data URL, reduzido para CAPTURE_WIDTH. */
  const grabFrame = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;

    const scale = Math.min(1, CAPTURE_WIDTH / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // O preview é espelhado (espelho é o que a pessoa espera ver), mas o quadro
    // enviado NÃO pode ser: espelhar altera o sinal do yaw que o Rekognition lê
    // e atrapalharia a leitura da pose no desafio.
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  }, []);

  // Cada passo abre uma contagem nova.
  useEffect(() => {
    if (cameraState !== "ready" || busy) return;
    if (stepIndex >= steps.length) return;
    setCountdown(COUNTDOWN_SECONDS);
  }, [cameraState, busy, stepIndex, steps.length]);

  // A contagem desce de segundo em segundo; ao zerar, captura e avança.
  // Separado do effect acima de propósito — disparar a captura de dentro de um
  // updater de setState quebraria sob StrictMode, que invoca updaters duas vezes.
  useEffect(() => {
    if (countdown === null || cameraState !== "ready") return;

    if (countdown > 0) {
      const t = window.setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => window.clearTimeout(t);
    }

    setCountdown(null);
    const frame = grabFrame();
    if (frame) {
      framesRef.current = [...framesRef.current, frame];
      setFlash(true);
      window.setTimeout(() => setFlash(false), 180);
    }

    const next = stepIndex + 1;
    setStepIndex(next);
    if (next >= steps.length) {
      const captured = framesRef.current;
      // Solta a câmera antes de entregar: o LED apagando na hora certa é o sinal
      // visível de que paramos de filmar.
      stopCamera();
      setCameraState("idle");
      window.setTimeout(() => onCompleteRef.current(captured), 200);
    }
  }, [countdown, cameraState, stepIndex, steps.length, grabFrame, stopCamera]);

  const retry = () => {
    framesRef.current = [];
    setStepIndex(0);
    setCountdown(null);
    startCamera();
  };

  if (cameraState === "denied" || cameraState === "unavailable") {
    return (
      <div className="text-center py-8 px-4">
        <CameraOff className="w-10 h-10 mx-auto mb-4 text-muted-foreground/60" />
        <h3 className="font-display text-base font-semibold text-foreground mb-2">
          {cameraState === "denied" ? "Acesso à câmera negado" : "Câmera indisponível"}
        </h3>
        <p className="text-sm text-muted-foreground mb-5 max-w-sm mx-auto">
          {cameraState === "denied"
            ? "A verificação facial precisa da câmera. Libere o acesso nas permissões do navegador e tente de novo."
            : "Não encontramos uma câmera disponível. Verifique se outro aplicativo não está usando-a, ou tente por outro dispositivo."}
        </p>
        <div className="flex gap-2 justify-center">
          <Button variant="outline" onClick={onCancel} className="rounded-xl">Cancelar</Button>
          <Button onClick={retry} className="rounded-xl gap-2">
            <RefreshCw className="w-4 h-4" /> Tentar de novo
          </Button>
        </div>
      </div>
    );
  }

  const current = steps[Math.min(stepIndex, steps.length - 1)];

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl bg-black aspect-[4/3]">
        <video
          ref={videoRef}
          playsInline
          muted
          // scale-x-[-1]: só o preview é espelhado, para a pessoa se enxergar
          // como num espelho. O canvas captura o vídeo original.
          className="w-full h-full object-cover scale-x-[-1]"
        />

        {/* Guia de enquadramento */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-[52%] aspect-[3/4] rounded-[50%] border-2 border-white/50" />
        </div>

        <AnimatePresence>
          {flash && (
            <motion.div
              initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }}
              className="absolute inset-0 bg-white"
            />
          )}
        </AnimatePresence>

        {cameraState === "starting" && (
          <div className="absolute inset-0 grid place-items-center bg-black/60 text-white text-sm">
            <span className="flex items-center gap-2">
              <Camera className="w-4 h-4 animate-pulse" /> Iniciando a câmera…
            </span>
          </div>
        )}

        {countdown !== null && countdown > 0 && cameraState === "ready" && (
          <motion.div
            key={countdown}
            initial={{ scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            className="absolute inset-x-0 bottom-4 flex justify-center"
          >
            <span className="w-12 h-12 rounded-full bg-black/70 text-white font-display text-2xl grid place-items-center">
              {countdown}
            </span>
          </motion.div>
        )}
      </div>

      {/* Passo atual */}
      <div className="text-center">
        <div className="flex items-center justify-center gap-1.5 mb-2">
          {steps.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i < stepIndex ? "w-6 bg-primary" : i === stepIndex ? "w-6 bg-primary/50" : "w-1.5 bg-border"
              }`}
            />
          ))}
        </div>
        <p className="font-display text-base font-semibold text-foreground">
          {busy ? "Analisando…" : current?.instruction}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {busy
            ? "Estamos conferindo sua identidade."
            : `Passo ${Math.min(stepIndex + 1, steps.length)} de ${steps.length} — a foto é tirada sozinha`}
        </p>
      </div>

      {stepIndex >= steps.length && !busy && (
        <p className="flex items-center justify-center gap-2 text-sm text-emerald-600">
          <CheckCircle2 className="w-4 h-4" /> Captura concluída
        </p>
      )}

      <Button variant="ghost" onClick={onCancel} disabled={busy} className="w-full rounded-xl text-muted-foreground">
        Cancelar
      </Button>
    </div>
  );
};

export default SelfieCapture;
