import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ShieldCheck, AlertTriangle, Loader2 } from "lucide-react";
import SelfieCapture from "@/components/SelfieCapture";
import {
  requestConfirmChallenge,
  submitAppointmentConfirmation,
  type ChallengeStep,
} from "@/lib/faceVerification";

/**
 * Verificação facial na confirmação de uma visita.
 *
 * O corretor não consegue confirmar sem passar por aqui: a transição
 * 'pending' → 'confirmed' é bloqueada no banco para qualquer origem que não seja
 * a edge function que roda o match (migration 20260730120000).
 */

type Phase = "intro" | "capturing" | "checking" | "done" | "error";

interface FaceVerificationDialogProps {
  appointmentId: string | null;
  /** Rótulo da visita ("21/07 às 10:30 — Ana Paula"), só para dar contexto. */
  summary?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmed: () => void;
}

const FaceVerificationDialog = ({
  appointmentId,
  summary,
  open,
  onOpenChange,
  onConfirmed,
}: FaceVerificationDialogProps) => {
  const [phase, setPhase] = useState<Phase>("intro");
  const [steps, setSteps] = useState<ChallengeStep[]>([]);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [message, setMessage] = useState<string>("");

  // Reabrir sempre recomeça do zero — desafio velho já foi consumido no servidor.
  useEffect(() => {
    if (!open) {
      setPhase("intro");
      setSteps([]);
      setChallengeId(null);
      setMessage("");
    }
  }, [open]);

  const start = async () => {
    if (!appointmentId) return;
    setPhase("checking");
    setMessage("");
    try {
      const challenge = await requestConfirmChallenge(appointmentId);
      setChallengeId(challenge.challengeId);
      setSteps(challenge.steps);
      setPhase("capturing");
    } catch (err) {
      setMessage((err as Error).message);
      setPhase("error");
    }
  };

  const handleFrames = async (frames: string[]) => {
    if (!appointmentId || !challengeId) return;
    setPhase("checking");
    const result = await submitAppointmentConfirmation(appointmentId, challengeId, frames);
    if (result.ok) {
      setPhase("done");
      onConfirmed();
      window.setTimeout(() => onOpenChange(false), 1600);
    } else {
      setMessage(result.reason || "Não foi possível confirmar.");
      setPhase("error");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
            Confirmar visita
          </DialogTitle>
          <DialogDescription>
            {summary
              ? `${summary} — confirme sua identidade para fechar o horário.`
              : "Confirme sua identidade para fechar o horário."}
          </DialogDescription>
        </DialogHeader>

        {phase === "intro" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/50 bg-secondary/30 p-4 space-y-2">
              <p className="text-sm text-foreground">
                Vamos comparar uma selfie com a biometria do seu cadastro. São 3 passos rápidos
                e as fotos são tiradas automaticamente.
              </p>
              <p className="text-xs text-muted-foreground">
                A selfie desta conferência não é armazenada — guardamos apenas o registro de que
                a verificação aconteceu e foi aprovada.
              </p>
            </div>
            <Button onClick={start} className="w-full rounded-xl h-11">Iniciar verificação</Button>
          </div>
        )}

        {phase === "capturing" && (
          <SelfieCapture steps={steps} onComplete={handleFrames} onCancel={() => onOpenChange(false)} />
        )}

        {phase === "checking" && (
          <div className="py-10 text-center">
            <Loader2 className="w-8 h-8 mx-auto mb-3 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Conferindo sua identidade…</p>
          </div>
        )}

        {phase === "done" && (
          <div className="py-10 text-center">
            <ShieldCheck className="w-10 h-10 mx-auto mb-3 text-emerald-500" />
            <h3 className="font-display text-lg font-semibold text-foreground">Visita confirmada</h3>
            <p className="text-sm text-muted-foreground mt-1">Identidade verificada com sucesso.</p>
          </div>
        )}

        {phase === "error" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-sm text-amber-900">{message}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1 rounded-xl">
                Fechar
              </Button>
              <Button onClick={start} className="flex-1 rounded-xl">Tentar de novo</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default FaceVerificationDialog;
