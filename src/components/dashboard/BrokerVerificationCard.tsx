// Status da verificação de identidade no painel do corretor.
//
// Sem isto o corretor não verificado ficava sem saída: a tela de biometria mora
// dentro do wizard de onboarding, e a barra de progresso só oferece o atalho
// enquanto broker_profiles.creci está vazio — quem preencheu o CRECI mas nunca
// verificou não via link nenhum, nem o motivo de ter reprovado.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldCheck, ShieldAlert, ScanFace, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchMyVerification, type BrokerVerificationStatus } from "@/lib/faceVerification";

/**
 * Espelha o MAX_ATTEMPTS da edge function verify-creci. Fica duplicado porque o
 * cliente não tem como ler a constante do servidor — mexeu lá, mexa aqui.
 */
const MAX_ATTEMPTS = 6;

/** Leva direto ao passo de biometria, com o cadastro já preenchido. */
const VERIFY_ROUTE = "/acesso-corretor?step=verify";

const BrokerVerificationCard = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<BrokerVerificationStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchMyVerification().then((s) => {
      if (!active) return;
      setStatus(s);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  // Nada de esqueleto piscando no topo do painel a cada carregamento.
  if (loading) return null;

  // Aprovado: uma linha discreta, só para o corretor saber que está em dia.
  if (status?.status === "verified") {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-emerald-500/20 bg-emerald-500/5">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
        <p className="text-xs text-foreground">
          Identidade verificada
          {status.verified_at && (
            <span className="text-muted-foreground">
              {" "}em {new Date(status.verified_at).toLocaleDateString("pt-BR")}
            </span>
          )}
          <span className="text-muted-foreground"> · biometria ativa para confirmar visitas</span>
        </p>
      </div>
    );
  }

  // Recusado pela equipe, ou tentativas automáticas esgotadas: sem CTA, porque
  // insistir no botão não resolve — o caso está na fila manual.
  const exhausted = (status?.attempts ?? 0) >= MAX_ATTEMPTS;
  const manualReview = status?.status === "rejected" || exhausted;

  const attemptsLeft = Math.max(0, MAX_ATTEMPTS - (status?.attempts ?? 0));
  const reason = status?.rejection_reason || status?.ocr_reason;

  return (
    <div className="p-5 rounded-3xl border border-amber-500/25 bg-amber-500/5">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
          {manualReview
            ? <Clock className="w-4 h-4 text-amber-600" />
            : <ShieldAlert className="w-4 h-4 text-amber-600" />}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <h3 className="font-display text-base font-semibold text-foreground">
              {manualReview
                ? "Verificação em análise manual"
                : status
                ? "Verificação não concluída"
                : "Verifique sua identidade"}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {manualReview
                ? "Nossa equipe vai revisar seu cadastro. Você recebe um aviso assim que houver retorno."
                : "Seu perfil só recebe agendamentos, e você só consegue confirmar visitas, depois da verificação do CRECI com biometria."}
            </p>
          </div>

          {/* O motivo da última reprova — é o que faltava para o corretor saber
              o que corrigir antes de gastar outra tentativa. */}
          {reason && (
            <p className="text-xs text-amber-900 bg-amber-500/10 rounded-xl px-3 py-2">
              <span className="font-medium">Última tentativa: </span>{reason}
            </p>
          )}

          {!manualReview && (
            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              <Button onClick={() => navigate(VERIFY_ROUTE)} className="rounded-xl h-9 gap-2 text-xs">
                <ScanFace className="w-3.5 h-3.5" />
                {status ? "Tentar de novo" : "Verificar agora"}
              </Button>
              {status && (
                <span className="text-[11px] text-muted-foreground">
                  {attemptsLeft} {attemptsLeft === 1 ? "tentativa restante" : "tentativas restantes"}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BrokerVerificationCard;
