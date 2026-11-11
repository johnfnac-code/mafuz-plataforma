// Status da verificação documental no painel da imobiliária.
//
// Par do BrokerVerificationCard, com duas diferenças que vêm do que se está
// provando: aqui não há biometria (pessoa jurídica não tem rosto a comparar) e
// o envio acontece na própria tela, sem deep link para o wizard — a imobiliária
// não tem um passo de "verificação" no cadastro para onde voltar.
import { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, Clock, Upload, Loader2, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchMyAgencyVerification,
  submitAgencyVerification,
  uploadAgencyDocument,
  type AgencyDocType,
  type AgencyVerificationStatus,
} from "@/lib/agencyVerification";

/** Espelha o MAX_ATTEMPTS da edge function verify-creci-j — mexeu lá, mexa aqui. */
const MAX_ATTEMPTS = 6;

interface AgencyRecord {
  company_name: string;
  cnpj: string | null;
  creci_j: string | null;
  creci_uf: string | null;
}

const DOC_TYPES: { value: AgencyDocType; label: string }[] = [
  { value: "creci_j_card", label: "CRECI-J (inscrição jurídica)" },
  { value: "cnpj_card", label: "Cartão CNPJ" },
];

const AgencyVerificationCard = () => {
  const { user } = useAuth();
  const [status, setStatus] = useState<AgencyVerificationStatus | null>(null);
  const [agency, setAgency] = useState<AgencyRecord | null>(null);
  const [loading, setLoading] = useState(true);

  const [open, setOpen] = useState(false);
  const [docType, setDocType] = useState<AgencyDocType>("creci_j_card");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const [verification, agencyRow] = await Promise.all([
      fetchMyAgencyVerification(),
      user
        ? supabase.from("agency_profiles")
            .select("company_name, cnpj, creci_j, creci_uf")
            .eq("user_id", user.id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    setStatus(verification);
    setAgency((agencyRow.data as AgencyRecord | null) ?? null);
    setLoading(false);
  };

  useEffect(() => {
    reload();
    // reload lê o user do closure; refazer a cada troca de usuário basta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const submit = async () => {
    if (!user || !file || !agency) return;
    setSending(true);
    setError(null);
    try {
      const path = await uploadAgencyDocument(file, user.id);
      const result = await submitAgencyVerification({
        docPath: path,
        docType,
        declared: {
          companyName: agency.company_name ?? "",
          cnpj: agency.cnpj ?? "",
          creciJ: agency.creci_j ?? "",
          creciUf: agency.creci_uf ?? "",
        },
      });
      if (result.ok) {
        setOpen(false);
        setFile(null);
        await reload();
      } else {
        setError(result.reason ?? "Não foi possível concluir a verificação.");
        await reload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o documento.");
    } finally {
      setSending(false);
    }
  };

  // Nada de esqueleto piscando no topo do painel a cada carregamento.
  if (loading) return null;
  // Sem cadastro de imobiliária não há o que verificar (nem contra o que
  // comparar): o OCR confronta o documento com company_name/CNPJ/CRECI-J.
  if (!agency) return null;

  // Aprovado: uma linha discreta, só para a imobiliária saber que está em dia.
  if (status?.status === "verified") {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-emerald-500/20 bg-emerald-500/5">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
        <p className="text-xs text-foreground">
          Imobiliária verificada
          {status.verified_at && (
            <span className="text-muted-foreground">
              {" "}em {new Date(status.verified_at).toLocaleDateString("pt-BR")}
            </span>
          )}
          <span className="text-muted-foreground"> · CRECI-J conferido no documento</span>
        </p>
      </div>
    );
  }

  const exhausted = (status?.attempts ?? 0) >= MAX_ATTEMPTS;
  const manualReview = status?.status === "rejected" || exhausted;
  const attemptsLeft = Math.max(0, MAX_ATTEMPTS - (status?.attempts ?? 0));
  const reason = status?.rejection_reason || status?.ocr_reason;

  // Sem CNPJ nem CRECI-J no cadastro não há identificador forte para o OCR
  // confrontar — a verificação reprovaria por falta de dado nosso, não dele.
  const missingData = !agency.cnpj && !agency.creci_j;

  return (
    <>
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
                  : "Verifique sua imobiliária"}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {manualReview
                  ? "Nossa equipe vai revisar seu cadastro. Você recebe um aviso assim que houver retorno."
                  : "Envie o CRECI-J ou o cartão CNPJ. Conferimos o documento com os dados do cadastro e aprovamos na hora."}
              </p>
            </div>

            {/* O motivo da última reprova — é o que falta para saber o que
                corrigir antes de gastar outra tentativa. */}
            {reason && (
              <p className="text-xs text-amber-900 bg-amber-500/10 rounded-xl px-3 py-2">
                <span className="font-medium">Última tentativa: </span>{reason}
              </p>
            )}

            {missingData && !manualReview && (
              <p className="text-xs text-amber-900 bg-amber-500/10 rounded-xl px-3 py-2">
                Preencha o CNPJ ou o CRECI-J no perfil da imobiliária abaixo antes de enviar o
                documento — é com eles que a leitura é conferida.
              </p>
            )}

            {!manualReview && (
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <Button
                  onClick={() => { setError(null); setOpen(true); }}
                  disabled={missingData}
                  className="rounded-xl h-9 gap-2 text-xs"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  {status ? "Tentar de novo" : "Enviar documento"}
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

      <Dialog open={open} onOpenChange={(o) => { if (!sending) setOpen(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Verificação da imobiliária</DialogTitle>
            <DialogDescription>
              Conferimos o documento contra {agency.company_name}
              {agency.cnpj ? ` · CNPJ ${agency.cnpj}` : ""}
              {agency.creci_j ? ` · CRECI-J ${agency.creci_j}` : ""}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground mb-2 block">
                Tipo de documento
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {DOC_TYPES.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDocType(d.value)}
                    className={`p-3 rounded-xl border text-xs transition-all ${
                      docType === d.value
                        ? "border-primary bg-primary/5 text-foreground"
                        : "border-border text-muted-foreground hover:border-primary/30"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-border/60 hover:border-primary/40 transition-colors cursor-pointer bg-secondary/20">
              <Upload className="w-6 h-6 text-muted-foreground" />
              <span className="text-xs text-muted-foreground text-center px-2">
                {file ? file.name : "Tire uma foto do documento ou envie o arquivo (JPG ou PNG)"}
              </span>
              <input
                type="file" accept="image/jpeg,image/png" capture="environment" className="hidden"
                onChange={(e) => { setFile(e.target.files?.[0] || null); setError(null); }}
              />
            </label>

            {error && (
              <p className="text-xs text-amber-900 bg-amber-500/10 rounded-xl px-3 py-2">{error}</p>
            )}

            <Button onClick={submit} disabled={!file || sending} className="w-full h-11 rounded-xl gap-2">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCheck2 className="w-4 h-4" />}
              {sending ? "Conferindo documento…" : "Verificar agora"}
            </Button>

            <p className="text-[10px] text-muted-foreground text-center italic">
              Não pedimos biometria da imobiliária — a prova de vida fica na confirmação de visita,
              que é sempre feita pelo corretor.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AgencyVerificationCard;
