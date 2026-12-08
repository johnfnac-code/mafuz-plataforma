import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "@/contexts/AuthContext";
import WizardStepLayout from "@/components/onboarding/WizardStepLayout";
import AccountEmailField from "@/components/onboarding/AccountEmailField";
import SelfieCapture from "@/components/SelfieCapture";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Shield, Upload, FileText, ShieldCheck, AlertTriangle, Loader2, ScanFace } from "lucide-react";
import { BRAND_NAME, BRAND_PROFILE_LABEL } from "@/lib/brand";
import { BROKER_SPECIALTIES, readSpecialties, specialtyLabel } from "@/lib/brokerSpecialties";
import CitySelect from "@/components/CitySelect";
import AgencyLinkPicker from "@/components/AgencyLinkPicker";
import { LegalDocLink } from "@/components/LegalDocDialog";
import { isPlaceholderCity } from "@/lib/cities";
import { normalizeManualAgency, type AgencyOption } from "@/lib/agencyDirectory";
import { writeWithOptionalColumns, isUndefinedColumn } from "@/lib/dbError";
import {
  uploadCreciDocument,
  requestEnrollmentChallenge,
  submitEnrollment,
  formatCPF,
  isValidCPF,
  onlyDigits,
  type ChallengeStep,
} from "@/lib/faceVerification";
import {
  formatCreci,
  isValidCreci,
  CRECI_ERROR_MESSAGE,
  CRECI_HINT,
  CRECI_MAX_DIGITS,
  CRECI_PLACEHOLDER,
} from "@/lib/creci";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import { avisarLeadSite } from "@/lib/leadSite";

// list_agencies / request_agency_link ainda não estão nos types gerados
// (types.ts é UTF-16 e não deve ser editado à mão). Acessamos via cast.
const db = supabase as unknown as SupabaseClient;

/** Mensagem de erro legível, venha ela de Error, string ou de algo inesperado. */
const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

// Fases da verificação de identidade no passo 3.
type VerifyPhase = "idle" | "preparing" | "capturing" | "checking" | "verified" | "failed";

/** O que o pré-preenchimento lê de broker_profiles (via `db`, destipado). */
interface BrokerRow {
  creci: string | null;
  creci_uf: string | null;
  areas_of_operation: string[] | null;
  specialty: string | null;
  specialties: string[] | null;
  work_type: string | null;
  linked_company_name: string | null;
  years_experience: string | null;
  typical_ticket: string | null;
  availability: string | null;
}

/** Índice do passo "Verificação" — alvo do deep link vindo do painel. */
const VERIFY_STEP = 3;

/**
 * Todas as UFs. A lista antiga era MG/SP/RJ/"Outro", e "Outro" ia como string
 * literal para o servidor comparar com a sigla que o OCR leu da carteira — um
 * corretor do PR reprovava com "A UF do CRECI no documento (PR) é diferente da
 * informada (Outro)" sem ter como corrigir. Não existe UF fora destas 27.
 */
const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

const BrokerOnboarding = () => {
  const { user, refreshProfile, refreshRoles } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();

  // ?step=verify: corretor já cadastrado que voltou só para fazer a biometria.
  const deepLinkVerify = searchParams.get("step") === "verify";

  const [step, setStep] = useState(deepLinkVerify ? VERIFY_STEP : 0);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    full_name: "", phone: "", city: "", city_uf: "", cpf: "",
    // Sem default: a UF é comparada com a sigla impressa na carteira, então
    // deixar "MG" pré-marcado reprovaria em silêncio quem não reparasse no campo.
    creci: "", creci_uf: "",
    areas: [] as string[],
    // Corretor atua em mais de um segmento (residencial + lançamentos + alto
    // padrão é o caso comum). A coluna singular do banco segue espelhando a
    // primeira escolhida — ver a trigger em 20260806123000.
    specialties: [] as string[],
    work_type: "autonomous" as "autonomous" | "linked",
    linked_company_name: "", linked_company_cnpj: "", linked_agency_id: "",
    years_experience: "2-5", typical_ticket: "2m_5m",
    availability: "both",
  });

  const [docFile, setDocFile] = useState<File | null>(null);
  const [agencies, setAgencies] = useState<AgencyOption[]>([]);
  const [agenciesLoading, setAgenciesLoading] = useState(false);
  const [prefilling, setPrefilling] = useState(true);

  // Verificação de identidade (OCR do CRECI + biometria).
  const [verifyPhase, setVerifyPhase] = useState<VerifyPhase>("idle");
  const [verifySteps, setVerifySteps] = useState<ChallengeStep[]>([]);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [docPath, setDocPath] = useState<string | null>(null);
  const [verifyMessage, setVerifyMessage] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);

  /**
   * Carrega o que já existe do corretor. Importa principalmente no deep link:
   * sem isso o wizard reabriria vazio e o corretor redigitaria nome e CRECI — e
   * o que ele digita é exatamente o que a edge function confronta com o OCR da
   * carteira, então uma diferença de digitação vira reprova por "titular
   * divergente" e queima uma tentativa.
   *
   * O CPF não é carregado porque não fica em lugar nenhum do cadastro: só existe
   * como declared_cpf em broker_verifications, escrito pelo servidor. É o único
   * campo que o corretor sempre precisa digitar.
   */
  useEffect(() => {
    if (!user) { setPrefilling(false); return; }
    let active = true;
    (async () => {
      // O select pede city_uf, que é coluna nova. Se a migration ainda não
      // rodou, pedi-la derruba o SELECT inteiro (42703) e o wizard reabre VAZIO
      // — o corretor redigita nome e CRECI, e é justamente a diferença de
      // digitação que reprova a verificação por "titular divergente". Por isso
      // a consulta cai para as colunas antigas em vez de perder o prefill.
      const lerPerfil = async () => {
        const completo = await supabase.from("profiles")
          .select("full_name, phone, city, city_uf").eq("user_id", user.id).maybeSingle();
        if (!completo.error || !isUndefinedColumn(completo.error)) return completo;
        return supabase.from("profiles")
          .select("full_name, phone, city").eq("user_id", user.id).maybeSingle();
      };

      const [{ data: prof }, { data: broker }] = await Promise.all([
        lerPerfil(),
        // Via `db` (destipado): specialties é coluna nova e o types.ts gerado
        // ainda não a conhece — o cliente tipado rejeitaria o select inteiro.
        db.from("broker_profiles")
          .select("creci, creci_uf, areas_of_operation, specialty, specialties, work_type, linked_company_name, years_experience, typical_ticket, availability")
          .eq("user_id", user.id).maybeSingle(),
      ]) as [
        { data: { full_name: string; phone: string; city: string; city_uf?: string | null } | null },
        { data: BrokerRow | null },
      ];
      if (!active) return;

      // Lê das duas colunas: cadastros antigos só têm a singular.
      const savedSpecialties = readSpecialties(broker?.specialties, broker?.specialty);

      setForm(prev => ({
        ...prev,
        full_name: prof?.full_name || prev.full_name,
        // Normaliza na leitura: cadastros feitos antes da máscara podem ter
        // telefone e CRECI com lixo gravado, e reabrir o wizard é a chance de
        // o corretor ver o valor cortado e corrigir antes de verificar.
        phone: formatPhoneBR(prof?.phone || prev.phone),
        // "Outra" (o que o select antigo gravava) não é cidade: entra vazio
        // para o seletor pedir a real em vez de exibir o placeholder.
        city: isPlaceholderCity(prof?.city || "") ? prev.city : (prof?.city || prev.city),
        city_uf: prof?.city_uf || prev.city_uf,
        creci: formatCreci(broker?.creci || prev.creci),
        // Cadastros feitos com a lista antiga podem ter "Outro" gravado; nesse
        // caso não há sigla real para reaproveitar e o corretor precisa escolher.
        creci_uf: UFS.includes(broker?.creci_uf ?? "") ? broker!.creci_uf! : prev.creci_uf,
        areas: broker?.areas_of_operation?.length ? broker.areas_of_operation : prev.areas,
        specialties: savedSpecialties.length ? savedSpecialties : prev.specialties,
        work_type: (broker?.work_type as "autonomous" | "linked") || prev.work_type,
        linked_company_name: broker?.linked_company_name || prev.linked_company_name,
        years_experience: broker?.years_experience || prev.years_experience,
        typical_ticket: broker?.typical_ticket || prev.typical_ticket,
        availability: broker?.availability || prev.availability,
      }));
      setPrefilling(false);
    })();
    return () => { active = false; };
  }, [user]);

  // Carrega a lista de imobiliárias cadastradas para o corretor selecionar.
  useEffect(() => {
    if (form.work_type !== "linked" || agencies.length > 0 || agenciesLoading) return;
    setAgenciesLoading(true);
    db.rpc("list_agencies").then(({ data }: { data: typeof agencies | null }) => {
      setAgencies(data || []);
      setAgenciesLoading(false);
    });
  }, [form.work_type, agencies.length, agenciesLoading]);

  const steps = ["Identificação", "Credenciais", BRAND_PROFILE_LABEL, "Verificação", "Termos"];
  const titles = [
    "Seus dados",
    "Credenciais profissionais",
    `Padrão ${BRAND_NAME}`,
    "Documento e biometria",
    "Termos e conclusão",
  ];

  const toggleArea = (a: string) => {
    setForm(prev => ({
      ...prev,
      areas: prev.areas.includes(a) ? prev.areas.filter(x => x !== a) : [...prev.areas, a],
    }));
  };

  const toggleSpecialty = (s: string) => {
    setForm(prev => ({
      ...prev,
      specialties: prev.specialties.includes(s)
        ? prev.specialties.filter(x => x !== s)
        : [...prev.specialties, s],
    }));
  };

  const linkedAgency = form.work_type === "linked"
    ? agencies.find(a => a.user_id === form.linked_agency_id)
    : undefined;

  /**
   * Cria perfil, role e broker_profile. Idempotente: o passo 3 chama para que a
   * verificação tenha o que aprovar, e o passo final chama de novo caso o
   * corretor tenha pulado a verificação.
   */
  const ensureRecords = async () => {
    if (!user) throw new Error("Sessão expirada. Entre novamente.");

    const { data: existingProfile } = await supabase
      .from("profiles").select("id").eq("user_id", user.id).maybeSingle();
    if (!existingProfile) {
      // Regrava sem city_uf se a coluna ainda não existe (migration pendente).
      const { error } = await writeWithOptionalColumns(
        payload => db.from("profiles").insert(payload),
        {
          user_id: user.id, full_name: form.full_name, phone: form.phone,
          email: user.email ?? "", city: form.city || "",
          city_uf: form.city_uf || null,
          lgpd_consent: true, lgpd_consent_at: new Date().toISOString(),
        },
        ["city_uf"],
      );
      if (error) throw error;
    }

    await supabase.functions.invoke("assign-role", { body: { role: "broker" } });

    const { data: existingBroker } = await supabase
      .from("broker_profiles").select("id").eq("user_id", user.id).maybeSingle();
    if (!existingBroker) {
      await supabase.from("broker_profiles").insert({
        user_id: user.id, creci: form.creci, creci_uf: form.creci_uf,
        areas_of_operation: form.areas,
        // specialty (singular) sai da trigger sync_broker_primary_specialty:
        // ela copia specialties[1] e mantém a vitrine funcionando.
        specialties: form.specialties,
        work_type: form.work_type,
        // Da lista quando há vínculo; senão, o nome digitado — é o registro de
        // que o corretor é vinculado mesmo sem a imobiliária estar na base.
        linked_company_name: form.work_type === "linked"
          ? (linkedAgency?.company_name ?? normalizeManualAgency(form.linked_company_name))
          : null,
        linked_company_cnpj: null,
        years_experience: form.years_experience, typical_ticket: form.typical_ticket,
        availability: form.availability, approval_status: "pending",
      });

      // Vínculo com a imobiliária fica pendente até a agência aprovar.
      if (linkedAgency) {
        await db.rpc("request_agency_link", { p_agency_user_id: linkedAgency.user_id });
      }
    }
  };

  // --- Verificação de identidade ---------------------------------------------
  const startVerification = async () => {
    if (!user || !docFile) return;
    setVerifyMessage("");
    setVerifyPhase("preparing");
    try {
      // Os registros precisam existir antes: é broker_profiles que a edge
      // function aprova quando o OCR e a biometria fecham.
      await ensureRecords();
      const path = await uploadCreciDocument(docFile, user.id);
      setDocPath(path);

      const challenge = await requestEnrollmentChallenge();
      setChallengeId(challenge.challengeId);
      setVerifySteps(challenge.steps);
      setVerifyPhase("capturing");
    } catch (err: unknown) {
      setVerifyMessage(errorMessage(err, "Não foi possível iniciar a verificação."));
      setVerifyPhase("failed");
    }
  };

  const handleFrames = async (frames: string[]) => {
    if (!challengeId || !docPath) return;
    setVerifyPhase("checking");
    const result = await submitEnrollment({
      challengeId,
      frames,
      docPath,
      declared: {
        fullName: form.full_name,
        cpf: onlyDigits(form.cpf),
        creci: form.creci,
        creciUf: form.creci_uf,
      },
    });

    if (result.ok) {
      setVerifyPhase("verified");
      await refreshProfile();
      await refreshRoles();
    } else {
      setVerifyMessage(result.reason || "Não foi possível concluir a verificação.");
      setAttemptsLeft(result.attemptsLeft ?? null);
      setVerifyPhase("failed");
    }
  };

  const handleSubmit = async () => {
    if (!user) return;
    // Vinculado exige a imobiliária escolhida da lista OU o nome digitado —
    // antes só a primeira opção existia, e quem não achava a sua ficava preso
    // no passo sem nenhuma saída.
    if (form.work_type === "linked" && !form.linked_agency_id && !normalizeManualAgency(form.linked_company_name)) {
      toast({
        title: "Informe a imobiliária",
        description: "Escolha uma da lista ou digite o nome em “Minha imobiliária não está na lista”.",
        variant: "destructive",
      });
      setStep(1);
      return;
    }
    setLoading(true);
    try {
      await ensureRecords();

      // Registro do documento no painel. Guarda o CAMINHO no bucket privado —
      // o antigo getPublicUrl gerava link quebrado, já que o bucket é fechado.
      //
      // Só insere o que ainda não está lá: quem refaz o wizard para verificar
      // acumularia uma linha de creci_card por passada.
      if (docPath) {
        const { data: alreadyRegistered } = await supabase
          .from("documents").select("id").eq("user_id", user.id).eq("file_url", docPath).maybeSingle();
        if (!alreadyRegistered) {
          await supabase.from("documents").insert({
            user_id: user.id,
            doc_type: "creci_card",
            file_url: docPath,
            status: verifyPhase === "verified" ? "verified" : "pending",
          });
        }
      }

      await (supabase.rpc as unknown as (fn: string, a: Record<string, unknown>) => Promise<unknown>)("mafuz_registrar_evento", { _tipo: "onboarding_broker_complete" });

      void avisarLeadSite({ nome: form.full_name, telefone: form.phone, email: user.email ?? undefined, origem: "novo corretor cadastrado", mensagem: `CRECI ${form.creci} · aguarda aprovação no painel` });

      await refreshProfile();
      await refreshRoles();

      const linkNote = linkedAgency
        ? ` O vínculo com ${linkedAgency.company_name} aguarda aprovação da imobiliária.`
        : "";
      toast(
        verifyPhase === "verified"
          ? {
              title: "Cadastro aprovado!",
              description: `Identidade verificada — seu perfil já está ativo.${linkNote}`,
            }
          : {
              title: "Cadastro enviado!",
              description: `Conclua a verificação do CRECI para ativar seu perfil.${linkNote}`,
            },
      );
      navigate("/painel");
    } catch (err: unknown) {
      toast({
        title: "Erro",
        description: errorMessage(err, "Não foi possível concluir o cadastro."),
        variant: "destructive",
      });
    } finally { setLoading(false); }
  };

  /**
   * O que ainda falta para poder verificar. Antes o botão só ficava cinza, e a
   * única dica cobria o documento — CPF inválido ou CRECI em branco travavam a
   * tela em silêncio, e pelo deep link (que pula os passos 1 e 2) isso seria a
   * regra, não a exceção.
   */
  const verifyBlocker =
    !form.full_name.trim() ? "Informe seu nome completo, como está impresso na carteira."
    : !isValidCPF(form.cpf) ? "Informe um CPF válido."
    : !isValidCreci(form.creci) ? CRECI_ERROR_MESSAGE
    : !form.creci_uf ? "Selecione a UF do CRECI, como está na carteira."
    : !docFile ? "Envie a foto da carteira acima para liberar a verificação."
    : null;

  // Trava o avanço em pendências que geram erro adiante.
  const nextDisabled =
    (step === 0 && (!form.full_name.trim() || !isValidPhoneBR(form.phone) || !isValidCPF(form.cpf) || !form.city)) ||
    (step === 1 && (!isValidCreci(form.creci) || !form.creci_uf || form.specialties.length === 0)) ||
    (step === 3 && (verifyPhase === "preparing" || verifyPhase === "capturing" || verifyPhase === "checking"));

  // Segura a renderização até o pré-preenchimento chegar: se o corretor
  // começasse a digitar antes, a carga do banco sobrescreveria o que ele digitou.
  if (prefilling) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <WizardStepLayout
      currentStep={step} totalSteps={5} stepLabels={steps}
      title={titles[step]} onBack={() => step > 0 ? setStep(step - 1) : navigate("/acesso-corretor")}
      onNext={() => setStep(step + 1)} onSubmit={handleSubmit}
      isLastStep={step === 4} loading={loading} nextDisabled={nextDisabled}
    >
      {step === 0 && (
        <div className="space-y-4">
          <div><Label className="text-xs uppercase tracking-wider text-muted-foreground">Nome completo</Label><Input value={form.full_name} onChange={e => setForm({...form, full_name: e.target.value})} className="mt-1 h-12 rounded-xl" /></div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">CPF</Label>
            <Input
              value={form.cpf}
              onChange={e => setForm({ ...form, cpf: formatCPF(e.target.value) })}
              inputMode="numeric" placeholder="000.000.000-00"
              className="mt-1 h-12 rounded-xl"
            />
            <p className="text-[10px] text-muted-foreground mt-1 italic">
              {form.cpf && !isValidCPF(form.cpf)
                ? "CPF inválido — confira os números."
                : "Usado para conferir que o CRECI enviado está no seu nome."}
            </p>
          </div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Telefone</Label>
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PHONE_MAX_LENGTH}
              value={form.phone}
              onChange={e => setForm({ ...form, phone: formatPhoneBR(e.target.value) })}
              className="mt-1 h-12 rounded-xl"
              placeholder={PHONE_PLACEHOLDER}
            />
            {form.phone && !isValidPhoneBR(form.phone) && (
              <p className="text-[10px] text-amber-700 mt-1 italic">{PHONE_ERROR_MESSAGE}</p>
            )}
          </div>
          <AccountEmailField email={user?.email ?? ""} />
          {/* Cidade não era perguntada em lugar nenhum do wizard do corretor —
              o perfil nascia sem praça, e é a praça que ordena a sugestão de
              imobiliária no passo seguinte. */}
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Cidade onde atua</Label>
            <CitySelect
              value={form.city}
              uf={form.city_uf}
              onChange={c => setForm({ ...form, city: c?.name ?? "", city_uf: c?.uf ?? "" })}
              className="mt-1"
            />
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">CRECI</Label>
              <Input
                value={form.creci}
                onChange={e => setForm({ ...form, creci: formatCreci(e.target.value) })}
                inputMode="numeric"
                maxLength={CRECI_MAX_DIGITS}
                placeholder={CRECI_PLACEHOLDER}
                className="mt-1 h-12 rounded-xl"
              />
              <p className="text-[10px] text-muted-foreground mt-1 italic">
                {form.creci && !isValidCreci(form.creci) ? CRECI_ERROR_MESSAGE : CRECI_HINT}
              </p>
            </div>
            <div><Label className="text-xs uppercase tracking-wider text-muted-foreground">UF</Label>
              <select value={form.creci_uf} onChange={e => setForm({...form, creci_uf: e.target.value})} className="mt-1 w-full h-12 rounded-xl border border-input bg-background px-3 text-sm">
                <option value="">UF…</option>
                {UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
              </select>
            </div>
          </div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Área de atuação</Label>
            <div className="flex flex-wrap gap-2">
              {["BH", "Nova Lima", "Contagem", "Betim", "Outros"].map(a => (
                <button key={a} onClick={() => toggleArea(a)} className={`px-4 py-2 rounded-none text-xs border transition-all ${form.areas.includes(a) ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-primary/30"}`}>{a}</button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Especialidades</Label>
              <span className="text-[10px] text-muted-foreground">
                {form.specialties.length > 0
                  ? `${form.specialties.length} selecionada${form.specialties.length > 1 ? "s" : ""}`
                  : "Selecione uma ou mais"}
              </span>
            </div>
            {/* Múltipla escolha: corretor de alto padrão quase sempre também
                atende lançamento e residencial, e a escolha única obrigava a
                jogar fora dois terços do perfil dele. */}
            <div className="grid grid-cols-2 gap-3">
              {BROKER_SPECIALTIES.map(o => {
                const selected = form.specialties.includes(o.value);
                return (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleSpecialty(o.value)}
                    className={`p-3 rounded-xl border text-sm transition-all text-left ${
                      selected
                        ? "border-primary bg-primary/5 text-foreground"
                        : "border-border text-muted-foreground hover:border-primary/30"
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Vínculo</Label>
            <div className="grid grid-cols-2 gap-3">
              {[{v:"autonomous" as const,l:"Autônomo"},{v:"linked" as const,l:"Vinculado a imobiliária"}].map(o => (
                <button key={o.v} onClick={() => setForm({...form, work_type: o.v})} className={`p-3 rounded-xl border text-sm transition-all ${form.work_type === o.v ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/30"}`}>{o.l}</button>
              ))}
            </div>
          </div>
          {form.work_type === "linked" && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Imobiliária</Label>
              <AgencyLinkPicker
                agencies={agencies}
                loading={agenciesLoading}
                location={{ city: form.city, uf: form.city_uf || form.creci_uf }}
                selectedId={form.linked_agency_id}
                onSelect={a => setForm({ ...form, linked_agency_id: a?.user_id ?? "" })}
                manualName={form.linked_company_name}
                onManualName={n => setForm({ ...form, linked_company_name: n })}
              />
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Tempo de atuação</Label>
            <div className="grid grid-cols-3 gap-3">
              {[{v:"0-2",l:"0–2 anos"},{v:"2-5",l:"2–5 anos"},{v:"5+",l:"5+ anos"}].map(o => (
                <button key={o.v} onClick={() => setForm({...form, years_experience: o.v})} className={`p-3 rounded-xl border text-sm transition-all ${form.years_experience === o.v ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/30"}`}>{o.l}</button>
              ))}
            </div>
          </div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Ticket típico</Label>
            <div className="grid grid-cols-2 gap-3">
              {[
                {v:"up_to_500k",l:"Até R$ 500 mil"},
                {v:"500k_1m",l:"R$ 500 mil – R$ 1 milhão"},
                {v:"1m_3m",l:"R$ 1 milhão – R$ 3 milhões"},
                {v:"3m_6m",l:"R$ 3 milhões – R$ 6 milhões"},
                {v:"6m+",l:"Acima de R$ 6 milhões"},
              ].map(o => (
                <button key={o.v} onClick={() => setForm({...form, typical_ticket: o.v})} className={`p-3 rounded-xl border text-sm transition-all ${form.typical_ticket === o.v ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/30"}`}>{o.l}</button>
              ))}
            </div>
          </div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Disponibilidade para visitas</Label>
            <div className="grid grid-cols-3 gap-3">
              {[{v:"weekdays",l:"Semana"},{v:"weekends",l:"Fins de semana"},{v:"both",l:"Ambos"}].map(o => (
                <button key={o.v} onClick={() => setForm({...form, availability: o.v})} className={`p-3 rounded-xl border text-xs sm:text-sm transition-all ${form.availability === o.v ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/30"}`}>{o.l}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-5">
          {/* Aprovado — nada mais a fazer aqui. */}
          {verifyPhase === "verified" ? (
            <div className="p-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 text-center">
              <ShieldCheck className="w-10 h-10 mx-auto mb-3 text-emerald-600" />
              <h3 className="font-display text-lg font-semibold text-foreground mb-1">Identidade verificada</h3>
              <p className="text-sm text-muted-foreground">
                CRECI conferido e biometria registrada. Seu perfil já está ativo — é essa biometria
                que você vai usar para confirmar cada visita agendada.
              </p>
              {/* Quem veio do painel já terminou aqui: a aprovação sai da edge
                  function, não do fim do wizard. Empurrar para os Termos só
                  faria refazer o que já está no cadastro. */}
              {deepLinkVerify && (
                <Button onClick={() => navigate("/painel")} className="mt-4 rounded-xl h-11 px-6">
                  Voltar ao painel
                </Button>
              )}
            </div>
          ) : verifyPhase === "capturing" ? (
            <div className="p-5 rounded-2xl border border-border/50 bg-card">
              <SelfieCapture
                steps={verifySteps}
                onComplete={handleFrames}
                onCancel={() => setVerifyPhase("idle")}
              />
            </div>
          ) : verifyPhase === "preparing" || verifyPhase === "checking" ? (
            <div className="p-10 rounded-2xl border border-border/50 bg-card text-center">
              <Loader2 className="w-8 h-8 mx-auto mb-3 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">
                {verifyPhase === "preparing" ? "Enviando o documento…" : "Conferindo documento e biometria…"}
              </p>
            </div>
          ) : (
            <>
              {/* 0. Dados conferidos contra o documento.
                  Só no deep link: no fluxo normal do wizard o corretor acabou de
                  preencher isto nos passos 1 e 2. Aqui ele pulou direto, e são
                  justamente estes campos que o servidor compara com o OCR — ver
                  em tela evita a reprova boba por divergência de digitação. */}
              {deepLinkVerify && (
                <div className="p-5 rounded-2xl bg-secondary/30 border border-border/50">
                  <div className="flex items-center gap-3 mb-1">
                    <ShieldCheck className="w-5 h-5 text-foreground/60" />
                    <h3 className="font-display text-base font-semibold text-foreground">
                      Confira seus dados
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground mb-4">
                    Precisam bater com o que está <strong>impresso na carteira</strong> — é essa
                    comparação que aprova ou reprova a verificação.
                  </p>
                  <div className="space-y-3">
                    <div>
                      <Label className="text-xs uppercase tracking-wider text-muted-foreground">Nome completo</Label>
                      <Input
                        value={form.full_name}
                        onChange={e => setForm({ ...form, full_name: e.target.value })}
                        className="mt-1 h-11 rounded-xl"
                      />
                    </div>
                    <div>
                      <Label className="text-xs uppercase tracking-wider text-muted-foreground">CPF</Label>
                      <Input
                        value={form.cpf}
                        onChange={e => setForm({ ...form, cpf: formatCPF(e.target.value) })}
                        inputMode="numeric" placeholder="000.000.000-00"
                        className="mt-1 h-11 rounded-xl"
                      />
                      {form.cpf && !isValidCPF(form.cpf) && (
                        <p className="text-[10px] text-amber-700 mt-1 italic">CPF inválido — confira os números.</p>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        <Label className="text-xs uppercase tracking-wider text-muted-foreground">CRECI</Label>
                        <Input
                          value={form.creci}
                          onChange={e => setForm({ ...form, creci: formatCreci(e.target.value) })}
                          inputMode="numeric"
                          maxLength={CRECI_MAX_DIGITS}
                          placeholder={CRECI_PLACEHOLDER}
                          className="mt-1 h-11 rounded-xl"
                        />
                        {form.creci && !isValidCreci(form.creci) && (
                          <p className="text-[10px] text-amber-700 mt-1 italic">{CRECI_ERROR_MESSAGE}</p>
                        )}
                      </div>
                      <div>
                        <Label className="text-xs uppercase tracking-wider text-muted-foreground">UF</Label>
                        <select
                          value={form.creci_uf}
                          onChange={e => setForm({ ...form, creci_uf: e.target.value })}
                          className="mt-1 w-full h-11 rounded-xl border border-input bg-background px-3 text-sm"
                        >
                          <option value="">UF…</option>
                          {UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 1. Documento */}
              <div className="p-5 rounded-2xl bg-secondary/30 border border-border/50">
                <div className="flex items-center gap-3 mb-3">
                  <FileText className="w-5 h-5 text-foreground/60" />
                  <h3 className="font-display text-base font-semibold text-foreground">1. Carteira do CRECI</h3>
                </div>
                <p className="text-xs text-muted-foreground mb-4">
                  Fotografe o lado da carteira que tem sua <strong>foto</strong> e o número de inscrição.
                  Vamos ler os dados automaticamente e conferir com o que você preencheu.
                </p>
                <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-border/60 hover:border-primary/40 transition-colors cursor-pointer bg-secondary/20">
                  <Upload className="w-6 h-6 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground text-center px-2">
                    {docFile ? docFile.name : "Tire uma foto da carteira ou envie o arquivo (JPG ou PNG)"}
                  </span>
                  <input
                    type="file" accept="image/jpeg,image/png" capture="environment" className="hidden"
                    onChange={e => setDocFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              {/* 2. Biometria */}
              <div className="p-5 rounded-2xl bg-secondary/30 border border-border/50">
                <div className="flex items-center gap-3 mb-3">
                  <ScanFace className="w-5 h-5 text-foreground/60" />
                  <h3 className="font-display text-base font-semibold text-foreground">2. Selfie de verificação</h3>
                </div>
                <p className="text-xs text-muted-foreground mb-4">
                  Comparamos sua selfie com a foto do documento. A selfie aprovada vira sua
                  biometria de referência e passa a ser exigida toda vez que você confirmar uma visita.
                </p>
                <Button
                  onClick={startVerification}
                  disabled={!!verifyBlocker}
                  className="w-full h-11 rounded-xl gap-2"
                >
                  <ScanFace className="w-4 h-4" />
                  Verificar identidade
                </Button>
                {verifyBlocker && (
                  <p className="text-[10px] text-muted-foreground mt-2 text-center italic">
                    {verifyBlocker}
                  </p>
                )}
              </div>

              {verifyPhase === "failed" && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm text-amber-900">{verifyMessage}</p>
                    {attemptsLeft !== null && (
                      <p className="text-xs text-amber-700">
                        {attemptsLeft > 0
                          ? `Tentativas restantes: ${attemptsLeft}.`
                          : "Sem tentativas automáticas — nossa equipe vai analisar manualmente."}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <p className="text-[10px] text-muted-foreground text-center italic">
                {deepLinkVerify
                  ? "Seu perfil só fica ativo — e só recebe agendamentos — depois da verificação aprovada."
                  : "Pode concluir o cadastro sem verificar agora, mas o perfil só fica ativo — e só recebe agendamentos — depois da verificação aprovada."}
              </p>
            </>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-secondary/30 border border-border/50 text-center">
            {verifyPhase === "verified" ? (
              <>
                <ShieldCheck className="w-10 h-10 mx-auto mb-4 text-emerald-600" />
                <h3 className="font-display text-lg font-semibold text-foreground mb-2">Tudo certo</h3>
                <p className="text-sm text-muted-foreground">
                  Sua identidade foi verificada. Ao finalizar, seu perfil {BRAND_NAME} já entra ativo.
                </p>
              </>
            ) : (
              <>
                <Shield className="w-10 h-10 mx-auto mb-4 text-foreground/60" />
                <h3 className="font-display text-lg font-semibold text-foreground mb-2">Verificação pendente</h3>
                <p className="text-sm text-muted-foreground">
                  Sem a verificação do CRECI, sua conta será analisada pela equipe {BRAND_NAME} em até
                  48 horas úteis. Você pode voltar ao passo anterior e concluir agora.
                </p>
              </>
            )}
          </div>
          <div className="space-y-3">
            {[
              `Aceito o código de conduta e padrão de atendimento ${BRAND_NAME}`,
              "Comprometo-me com confidencialidade e não captação indevida",
              "Concordo com a coleta de dados conforme LGPD",
              "Autorizo o tratamento da minha imagem facial para verificação de identidade",
            ].map((t, i) => (
              <div key={i} className="flex items-start gap-3 p-3 rounded-xl border border-border/50">
                <Checkbox id={`term-${i}`} defaultChecked />
                <label htmlFor={`term-${i}`} className="text-xs text-muted-foreground leading-relaxed">{t}</label>
              </div>
            ))}
            {/* Os documentos citados nos aceites precisam ser legíveis daqui —
                concordar com o que não se consegue abrir não é consentimento. */}
            <p className="text-[10px] text-muted-foreground px-1">
              Leia os <LegalDocLink doc="termos">termos de uso</LegalDocLink> e a{" "}
              <LegalDocLink doc="privacidade">política de privacidade</LegalDocLink>.
            </p>
          </div>
        </div>
      )}
    </WizardStepLayout>
  );
};

export default BrokerOnboarding;
