// Verificação de identidade do corretor — camada cliente.
//
// O cliente aqui é burro de propósito: ele só sobe o documento, captura os
// quadros que o servidor pediu e mostra o resultado. Nenhuma decisão de
// aprovação acontece no front — quem valida OCR, vivacidade e match facial são
// as edge functions verify-creci e verify-broker-face, e é só o service role
// delas que consegue aprovar o corretor ou confirmar a visita.
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import imageCompression from "browser-image-compression";

// RPCs/tabelas novas ainda fora do types.ts gerado (UTF-16, não editado à mão).
const db = supabase as unknown as SupabaseClient;

export const VERIFICATION_BUCKET = "broker-verification";

export type LivenessStep = "center" | "turn" | "close_eyes";

export interface ChallengeStep {
  step: LivenessStep;
  instruction: string;
}

export interface Challenge {
  challengeId: string;
  steps: ChallengeStep[];
}

export interface VerificationOutcome {
  ok: boolean;
  /** Texto pronto para o usuário quando não passou. */
  reason?: string;
  code?: string;
  similarity?: number;
  attemptsLeft?: number;
}

/**
 * supabase.functions.invoke joga o corpo fora quando a função responde != 2xx —
 * e é justamente aí que mora a mensagem útil ("documento ilegível", "rosto não
 * detectado"). Este wrapper resgata o JSON do erro para o usuário não ficar com
 * um "erro desconhecido" na tela.
 */
const invokeVerification = async (
  fn: "verify-creci" | "verify-broker-face",
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (!error) return (data ?? {}) as Record<string, unknown>;

  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === "function") {
    try {
      return await ctx.json() as Record<string, unknown>;
    } catch {
      /* corpo não-JSON: cai no genérico abaixo */
    }
  }
  return { error: "Não foi possível concluir a verificação. Tente novamente." };
};

const toOutcome = (payload: Record<string, unknown>): VerificationOutcome => {
  if (payload.ok === true) {
    return { ok: true, similarity: payload.similarity as number | undefined };
  }
  return {
    ok: false,
    reason: (payload.reason as string) || (payload.error as string) ||
      "Não foi possível concluir a verificação. Tente novamente.",
    code: payload.code as string | undefined,
    attemptsLeft: payload.attemptsLeft as number | undefined,
  };
};

const toChallenge = (payload: Record<string, unknown>): Challenge => {
  if (!payload.challengeId) {
    throw new Error((payload.error as string) || "Não foi possível iniciar a verificação.");
  }
  return { challengeId: payload.challengeId as string, steps: payload.steps as ChallengeStep[] };
};

// ---------------------------------------------------------------------------
// Cadastro (enrollment)
// ---------------------------------------------------------------------------

/**
 * Sobe o documento do CRECI para o bucket privado e devolve o CAMINHO — nunca
 * uma URL pública. O bucket é fechado por RLS ({user_id}/...), então uma URL
 * pública seria só um link quebrado, além de ser o tipo de arquivo que não pode
 * mesmo ficar acessível sem autenticação.
 */
export const uploadCreciDocument = async (file: File, userId: string): Promise<string> => {
  const compressed = await compressForRekognition(file);
  const path = `${userId}/creci_${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(VERIFICATION_BUCKET)
    .upload(path, compressed, { upsert: true, contentType: "image/jpeg" });
  if (error) throw new Error("Não foi possível enviar o documento. Tente novamente.");
  return path;
};

/**
 * Foto de celular passa fácil dos 5 MB que o Rekognition aceita como Bytes — sem
 * reduzir, a verificação falharia sempre para quem fotografa em alta resolução.
 *
 * Não dá para reaproveitar o compressImage de lib/imageCompression: ele converte
 * para WebP, e o Rekognition só lê JPEG e PNG. 2048px de lado longo mantém o
 * rosto do cartão com folga acima dos 80px que o match exige.
 */
const compressForRekognition = async (file: File): Promise<File> => {
  try {
    return await imageCompression(file, {
      maxSizeMB: 3,
      maxWidthOrHeight: 2048,
      useWebWorker: true,
      fileType: "image/jpeg",
    });
  } catch {
    // Falhou a compressão (formato exótico, worker bloqueado): segue com o
    // original. O servidor ainda responde com um erro legível se for grande.
    return file;
  }
};

export const requestEnrollmentChallenge = async (): Promise<Challenge> =>
  toChallenge(await invokeVerification("verify-creci", { action: "challenge" }));

export interface EnrollmentSubmission {
  challengeId: string;
  frames: string[];
  docPath: string;
  declared: { fullName: string; cpf: string; creci: string; creciUf: string };
}

export const submitEnrollment = async (s: EnrollmentSubmission): Promise<VerificationOutcome> =>
  toOutcome(await invokeVerification("verify-creci", { action: "verify", ...s }));

// ---------------------------------------------------------------------------
// Confirmação de visita
// ---------------------------------------------------------------------------

export const requestConfirmChallenge = async (appointmentId: string): Promise<Challenge> =>
  toChallenge(
    await invokeVerification("verify-broker-face", { action: "challenge", appointmentId }),
  );

export const submitAppointmentConfirmation = async (
  appointmentId: string,
  challengeId: string,
  frames: string[],
): Promise<VerificationOutcome> =>
  toOutcome(
    await invokeVerification("verify-broker-face", {
      action: "verify",
      appointmentId,
      challengeId,
      frames,
    }),
  );

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export interface BrokerVerificationStatus {
  status: "pending" | "verified" | "rejected";
  ocr_status: "pending" | "passed" | "failed";
  ocr_reason: string | null;
  face_enrolled: boolean;
  rejection_reason: string | null;
  attempts: number;
  verified_at: string | null;
}

/** Status da verificação do corretor logado. null = nunca tentou. */
export const fetchMyVerification = async (): Promise<BrokerVerificationStatus | null> => {
  const { data, error } = await db.rpc("my_broker_verification");
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  return (row as BrokerVerificationStatus) ?? null;
};

// ---------------------------------------------------------------------------
// Validação local de CPF — feedback imediato no formulário.
// O servidor revalida; isto é só para não gastar uma tentativa à toa.
// ---------------------------------------------------------------------------

export const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

export const formatCPF = (s: string) => {
  const d = onlyDigits(s).slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
};

export const isValidCPF = (cpf: string): boolean => {
  const d = onlyDigits(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digit = (upTo: number) => {
    let sum = 0;
    for (let i = 0; i < upTo; i++) sum += Number(d[i]) * (upTo + 1 - i);
    const mod = (sum * 10) % 11;
    return mod === 10 ? 0 : mod;
  };
  return digit(9) === Number(d[9]) && digit(10) === Number(d[10]);
};
