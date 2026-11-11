// Verificação documental da imobiliária — camada cliente.
//
// Mesmo desenho de src/lib/faceVerification.ts: o cliente só sobe o arquivo e
// mostra o resultado. Quem confere o OCR e aprova é a edge function
// verify-creci-j, com service role. Nenhuma decisão de aprovação no front.
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import imageCompression from "browser-image-compression";

// RPC nova, ainda fora do types.ts gerado (UTF-16, não editado à mão).
const db = supabase as unknown as SupabaseClient;

export const AGENCY_VERIFICATION_BUCKET = "agency-verification";

export type AgencyDocType = "creci_j_card" | "cnpj_card";

export interface AgencyVerificationOutcome {
  ok: boolean;
  /** Texto pronto para o usuário quando não passou. */
  reason?: string;
  code?: string;
  attemptsLeft?: number;
}

/**
 * supabase.functions.invoke joga o corpo fora quando a função responde != 2xx —
 * e é justamente aí que mora a mensagem útil ("CNPJ divergente", "documento
 * ilegível"). Este wrapper resgata o JSON do erro.
 */
const invoke = async (body: Record<string, unknown>): Promise<Record<string, unknown>> => {
  const { data, error } = await supabase.functions.invoke("verify-creci-j", { body });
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

/**
 * Sobe o documento para o bucket privado e devolve o CAMINHO — nunca uma URL
 * pública. O bucket é fechado por RLS ({user_id}/...) e o conteúdo é documento
 * fiscal da empresa.
 */
export const uploadAgencyDocument = async (file: File, userId: string): Promise<string> => {
  const compressed = await compressDocument(file);
  const path = `${userId}/creci_j_${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(AGENCY_VERIFICATION_BUCKET)
    .upload(path, compressed, { upsert: true, contentType: "image/jpeg" });
  if (error) throw new Error("Não foi possível enviar o documento. Tente novamente.");
  return path;
};

/**
 * Cartão CNPJ fotografado no celular passa fácil de 5 MB. 2048px de lado longo
 * mantém legível o corpo de texto que o OCR precisa ler (é documento de texto,
 * não foto de rosto — resolução importa mais que fidelidade de cor).
 */
const compressDocument = async (file: File): Promise<File> => {
  try {
    return await imageCompression(file, {
      maxSizeMB: 3,
      maxWidthOrHeight: 2048,
      useWebWorker: true,
      fileType: "image/jpeg",
    });
  } catch {
    return file;
  }
};

export interface AgencySubmission {
  docPath: string;
  docType: AgencyDocType;
  declared: { companyName: string; cnpj: string; creciJ: string; creciUf: string };
}

export const submitAgencyVerification = async (
  s: AgencySubmission,
): Promise<AgencyVerificationOutcome> => {
  const payload = await invoke({ action: "verify", ...s });
  if (payload.ok === true) return { ok: true };
  return {
    ok: false,
    reason: (payload.reason as string) || (payload.error as string) ||
      "Não foi possível concluir a verificação. Tente novamente.",
    code: payload.code as string | undefined,
    attemptsLeft: payload.attemptsLeft as number | undefined,
  };
};

export interface AgencyVerificationStatus {
  status: "pending" | "verified" | "rejected";
  ocr_status: "pending" | "passed" | "failed";
  ocr_reason: string | null;
  rejection_reason: string | null;
  attempts: number;
  verified_at: string | null;
}

/** Status da imobiliária logada. null = nunca enviou documento. */
export const fetchMyAgencyVerification = async (): Promise<AgencyVerificationStatus | null> => {
  const { data, error } = await db.rpc("my_agency_verification");
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  return (row as AgencyVerificationStatus) ?? null;
};

// ---------------------------------------------------------------------------
// Validação local de CNPJ — feedback imediato, sem gastar tentativa.
// O servidor revalida.
// ---------------------------------------------------------------------------

export const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

export const formatCNPJ = (s: string) => {
  const d = onlyDigits(s).slice(0, 14);
  return d
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
};

export const isValidCNPJ = (cnpj: string): boolean => {
  const d = onlyDigits(cnpj);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digit = (len: number) => {
    let pos = len - 7;
    let sum = 0;
    for (let i = len; i >= 1; i--) {
      sum += Number(d[len - i]) * pos--;
      if (pos < 2) pos = 9;
    }
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  return digit(12) === Number(d[12]) && digit(13) === Number(d[13]);
};
