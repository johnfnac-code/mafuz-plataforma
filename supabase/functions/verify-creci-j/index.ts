// verify-creci-j — verificação documental da imobiliária.
//
// Uma chamada só:
//
//   POST { action: "verify", docPath, docType, declared{...} }
//     → 1. OCR do cartão CRECI-J ou do cartão CNPJ (Gemini vision)
//       → 2. conferência do CNPJ / número do CRECI-J / UF / razão social
//       Passando, a imobiliária é aprovada automaticamente. Falhando, fica
//       pendente com o motivo registrado — o super admin ainda aprova pela fila
//       manual, que continua existindo.
//
// Por que não tem biometria (diferente de verify-creci): imobiliária é pessoa
// jurídica. Quem confirma visita presencialmente é sempre o corretor, e é lá
// que a prova de vida importa. Aqui o que se prova é que a empresa existe e que
// o CRECI-J/CNPJ declarado é mesmo dela.
//
// A decisão de aprovar é sempre do servidor: o cliente só envia o arquivo.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { bytesToBase64, normalizeImageInput, VerificationError } from "../_shared/rekognition.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Mesmo teto do corretor: cada tentativa custa uma chamada de OCR, e insistir
// em variações de documento até passar é exatamente o que se quer barrar.
const MAX_ATTEMPTS = 6;

// ---------------------------------------------------------------------------
// Normalização e comparação
// ---------------------------------------------------------------------------

const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

/** Maiúsculas, sem acento, sem pontuação, espaços colapsados. */
const normalizeName = (s: string) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Tipo societário e ruído de razão social não identificam ninguém: "IMÓVEIS
// ALFA LTDA" e "Imoveis Alfa Ltda ME" são a mesma empresa, e exigir string
// idêntica reprovaria praticamente todo mundo.
const COMPANY_NOISE = new Set([
  "LTDA", "ME", "EPP", "EIRELI", "SA", "S", "A", "SS", "CIA", "COMPANHIA",
  "EMPRESA", "SOCIEDADE", "E", "DE", "DA", "DO", "DAS", "DOS",
  "IMOBILIARIA", "IMOVEIS", "NEGOCIOS", "EMPREENDIMENTOS", "CONSULTORIA",
]);

const companyTokens = (s: string) =>
  normalizeName(s).split(" ").filter((t) => t.length > 1 && !COMPANY_NOISE.has(t));

/**
 * Razões sociais batem quando a maior parte dos tokens significativos aparecem dos dois
 * lados. Tolerante de propósito: o nome fantasia digitado no cadastro raramente
 * é a razão social impressa no cartão, e o CNPJ já é a prova forte.
 */
const companiesMatch = (a: string, b: string): boolean => {
  const ta = companyTokens(a);
  const tb = companyTokens(b);
  if (!ta.length || !tb.length) return false;
  const setB = new Set(tb);
  const shared = ta.filter((t) => setB.has(t)).length;
  return shared / Math.min(ta.length, tb.length) >= 0.5;
};

/** Valida os dígitos verificadores — barra CNPJ inventado que "parece" válido. */
const isValidCNPJ = (cnpj: string): boolean => {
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

// ---------------------------------------------------------------------------
// OCR do documento da empresa
// ---------------------------------------------------------------------------

interface OcrResult {
  is_company_document: boolean;
  document_kind: "creci_j" | "cnpj_card" | "other" | null;
  cnpj: string | null;
  creci_j: string | null;
  creci_uf: string | null;
  company_name: string | null;
  confidence: number;
  notes: string | null;
}

const runOcr = async (imageB64: string, mimeType: string): Promise<OcrResult> => {
  const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
  if (!GEMINI_API_KEY) {
    throw new VerificationError(
      "Verificação de documento indisponível no momento.",
      "ocr_nao_configurado",
    );
  }

  const prompt = `Você está lendo a imagem de um documento de uma imobiliária brasileira: ou a inscrição jurídica no CRECI (CRECI-J / pessoa jurídica), ou o Comprovante de Inscrição e Situação Cadastral do CNPJ (Cartão CNPJ da Receita Federal).

Extraia EXATAMENTE o que está escrito no documento. Não invente nem complete dados.

- is_company_document: true somente se for mesmo um destes dois documentos de PESSOA JURÍDICA. Se for carteira de CRECI de pessoa física, CNH, RG, contrato social, cartão de visita ou qualquer outro documento, retorne false.
- document_kind: "creci_j" para a inscrição jurídica no CRECI, "cnpj_card" para o cartão CNPJ, "other" para o resto.
- cnpj: o CNPJ, apenas dígitos (14). null se não aparecer.
- creci_j: o número da inscrição jurídica no CRECI, apenas os dígitos (sem UF, sem "J", sem pontos). null se não aparecer.
- creci_uf: a sigla do estado emissor do CRECI (2 letras). null se não aparecer.
- company_name: a razão social ou nome empresarial, como impresso.
- confidence: 0 a 1, o quanto você confia na leitura. Use valor baixo se a imagem estiver borrada, cortada ou ilegível.
- notes: em português, o que atrapalhou a leitura, ou null.`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: imageB64 } },
          ],
        }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              is_company_document: { type: "BOOLEAN" },
              document_kind: { type: "STRING", nullable: true },
              cnpj: { type: "STRING", nullable: true },
              creci_j: { type: "STRING", nullable: true },
              creci_uf: { type: "STRING", nullable: true },
              company_name: { type: "STRING", nullable: true },
              confidence: { type: "NUMBER" },
              notes: { type: "STRING", nullable: true },
            },
            required: ["is_company_document", "confidence"],
          },
        },
      }),
    },
  );

  if (!res.ok) {
    throw new Error(`Gemini OCR falhou (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new VerificationError(
      "Não foi possível ler o documento. Envie uma foto nítida do documento inteiro.",
      "ocr_sem_resposta",
    );
  }
  return JSON.parse(text) as OcrResult;
};

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let userId: string | null = null;

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const supabaseUser = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await supabaseUser.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) return json({ error: "Unauthorized" }, 401);
    userId = claimsData.claims.sub as string;

    const body = await req.json();
    if (body.action !== "verify") return json({ error: "Ação inválida." }, 400);

    const { docPath, docType, declared } = body as {
      docPath: string;
      docType: "creci_j_card" | "cnpj_card";
      declared: { companyName: string; cnpj: string; creciJ: string; creciUf: string };
    };

    if (!docPath || !declared) {
      return json({ error: "Dados incompletos para a verificação." }, 400);
    }

    // Só quem tem o perfil de imobiliária verifica CRECI-J. Sem esta trava, um
    // usuário qualquer criaria a linha em agency_verifications e o UPDATE final
    // em agency_profiles não acharia nada para aprovar — ficaria um "verificado"
    // órfão no banco.
    const { data: agency } = await admin
      .from("agency_profiles")
      .select("company_name, cnpj, creci_j, creci_uf, approval_status")
      .eq("user_id", userId)
      .maybeSingle();

    if (!agency) {
      return json({ error: "Cadastro de imobiliária não encontrado." }, 400);
    }

    // Trava de tentativas — lida antes de gastar a chamada de OCR.
    const { data: current } = await admin
      .from("agency_verifications")
      .select("attempts, status")
      .eq("user_id", userId)
      .maybeSingle();

    if (current?.status === "verified") {
      return json({ ok: true, alreadyVerified: true });
    }
    if ((current?.attempts ?? 0) >= MAX_ATTEMPTS) {
      return json({
        error:
          "Limite de tentativas atingido. Seu cadastro foi enviado para análise manual da nossa equipe.",
        code: "limite_tentativas",
      }, 429);
    }

    // O cliente subiu para a própria pasta; baixamos com service role.
    if (!docPath.startsWith(`${userId}/`)) {
      return json({ error: "Documento inválido." }, 400);
    }
    const { data: docBlob, error: docErr } = await admin.storage
      .from("agency-verification")
      .download(docPath);
    if (docErr || !docBlob) {
      return json({ error: "Não encontramos o documento enviado. Envie novamente." }, 400);
    }

    const docBytes = new Uint8Array(await docBlob.arrayBuffer());
    const docMime = docBlob.type || "image/jpeg";
    const docB64 = normalizeImageInput(bytesToBase64(docBytes), "documento");

    const declaredCnpj = onlyDigits(declared.cnpj);
    const declaredCreci = onlyDigits(declared.creciJ);
    const attemptsNow = (current?.attempts ?? 0) + 1;

    const baseRow = {
      user_id: userId,
      declared_company_name: declared.companyName ?? null,
      declared_cnpj: declaredCnpj || null,
      declared_creci_j: declared.creciJ ?? null,
      declared_creci_uf: declared.creciUf ?? null,
      doc_path: docPath,
      doc_type: docType ?? null,
      doc_uploaded_at: new Date().toISOString(),
      attempts: attemptsNow,
      last_attempt_at: new Date().toISOString(),
    };

    const fail = async (reason: string, extra: Record<string, unknown> = {}) => {
      await admin.from("agency_verifications").upsert(
        {
          ...baseRow,
          ocr_status: "failed",
          status: "pending",     // segue na fila manual, não é recusa definitiva
          rejection_reason: reason,
          ...extra,
        },
        { onConflict: "user_id" },
      );

      // Acabaram as chances: avisa a equipe uma única vez, na tentativa que
      // consome a última. O 429 acima responde a todas as posteriores.
      if (attemptsNow >= MAX_ATTEMPTS) {
        await admin.from("audit_events").insert({
          user_id: userId,
          event_type: "agency_verification_exhausted",
        });
        admin.functions.invoke("slack-notify", {
          body: {
            event_type: "agency_verification_exhausted",
            data: { name: declared.companyName, creci: declared.creciJ, reason },
          },
        }).catch(() => {});
      }

      return json({ ok: false, reason, attemptsLeft: Math.max(0, MAX_ATTEMPTS - attemptsNow) });
    };

    // 1. OCR ------------------------------------------------------------------
    const ocr = await runOcr(docB64, docMime);
    const ocrCols = {
      ocr_extracted: ocr as unknown as Record<string, unknown>,
      ocr_confidence: ocr.confidence ?? null,
    };

    if (!ocr.is_company_document) {
      return await fail(
        "O documento enviado não parece ser um CRECI-J nem um cartão CNPJ. Envie o documento da empresa, não o da pessoa física.",
        { ...ocrCols, ocr_reason: "documento_nao_e_pj" },
      );
    }
    if ((ocr.confidence ?? 0) < 0.5) {
      return await fail(
        ocr.notes || "A imagem do documento está pouco legível. Envie uma foto nítida, sem reflexo e sem cortes.",
        { ...ocrCols, ocr_reason: "leitura_baixa_confianca" },
      );
    }

    // 2. Conferência ----------------------------------------------------------
    if (declaredCnpj && !isValidCNPJ(declaredCnpj)) {
      return await fail("O CNPJ informado no cadastro é inválido. Confira os números.", {
        ...ocrCols,
        ocr_reason: "cnpj_invalido",
      });
    }

    const docCnpj = onlyDigits(ocr.cnpj ?? "");
    const docCreci = onlyDigits(ocr.creci_j ?? "");
    const cnpjMatches = docCnpj.length === 14 && declaredCnpj.length === 14 && docCnpj === declaredCnpj;
    const creciMatches = !!docCreci && !!declaredCreci && docCreci === declaredCreci;
    const nameMatches = companiesMatch(ocr.company_name ?? "", declared.companyName ?? "");

    // Divergência explícita entre dois números presentes é reprova direta: não é
    // ausência de dado, é dado que não bate.
    if (docCnpj.length === 14 && declaredCnpj.length === 14 && docCnpj !== declaredCnpj) {
      return await fail(
        `O CNPJ do documento (${ocr.cnpj}) é diferente do que está no seu cadastro (${declared.cnpj}).`,
        { ...ocrCols, ocr_reason: "cnpj_divergente" },
      );
    }
    if (docCreci && declaredCreci && docCreci !== declaredCreci) {
      return await fail(
        `O número do CRECI-J no documento (${ocr.creci_j}) é diferente do informado (${declared.creciJ}).`,
        { ...ocrCols, ocr_reason: "creci_j_divergente" },
      );
    }
    if (ocr.creci_uf && declared.creciUf && ocr.creci_uf.toUpperCase() !== declared.creciUf.toUpperCase()) {
      return await fail(
        `A UF do CRECI no documento (${ocr.creci_uf}) é diferente da informada (${declared.creciUf}).`,
        { ...ocrCols, ocr_reason: "uf_divergente" },
      );
    }

    // Precisa fechar por pelo menos um identificador forte (CNPJ ou CRECI-J).
    // A razão social sozinha não aprova: nome de empresa se repete e o match é
    // por tokens, tolerante de propósito.
    if (!cnpjMatches && !creciMatches) {
      return await fail(
        "Não conseguimos confirmar o documento com os dados do cadastro. Confira o CNPJ e o CRECI-J informados e envie o documento correspondente.",
        { ...ocrCols, ocr_reason: "identificador_nao_confere" },
      );
    }
    // Com identificador batendo, a razão social é reforço: só reprova se ela
    // estiver legível no documento E contradisser o cadastro.
    if (ocr.company_name && declared.companyName && !nameMatches) {
      return await fail(
        `A razão social do documento (${ocr.company_name}) não confere com o cadastro (${declared.companyName}).`,
        { ...ocrCols, ocr_reason: "razao_social_divergente" },
      );
    }

    // --- Aprovado ------------------------------------------------------------
    await admin.from("agency_verifications").upsert(
      {
        ...baseRow,
        ...ocrCols,
        ocr_status: "passed",
        ocr_reason: null,
        status: "verified",
        verified_at: new Date().toISOString(),
        rejection_reason: null,
      },
      { onConflict: "user_id" },
    );

    // Grava também CNPJ/CRECI-J lidos: são os valores que acabaram de bater com
    // o documento, mais confiáveis que o que estiver no cadastro digitado.
    const verifiedUf = (declared.creciUf || ocr.creci_uf || "").toUpperCase();

    await admin
      .from("agency_profiles")
      .update({
        ...(docCnpj.length === 14 ? { cnpj: ocr.cnpj } : {}),
        ...(docCreci ? { creci_j: ocr.creci_j } : {}),
        ...(verifiedUf ? { creci_uf: verifiedUf } : {}),
        approval_status: "approved",
        reviewed_at: new Date().toISOString(),
        rejection_reason: null,
      })
      .eq("user_id", userId);

    // A imobiliária aprovada precisa da role para o painel abrir — é o mesmo
    // par (update + role) que approve_agency faz para o super admin.
    //
    // Não dá para chamar approve_agency nem assign-role daqui: a RPC exige
    // is_super_admin(auth.uid()) e a edge function roda sem auth.uid(); a
    // assign-role recusa 'agency' de propósito, para não reabrir o self-service.
    // O service role escreve direto, que é o que aquelas duas fazem por baixo.
    await admin
      .from("user_roles")
      .upsert({ user_id: userId, role: "agency" }, { onConflict: "user_id,role" });

    await admin.from("audit_events").insert({
      user_id: userId,
      event_type: "agency_document_verified",
    });

    return json({ ok: true });
  } catch (err) {
    if (err instanceof VerificationError) {
      return json({ ok: false, reason: err.message, code: err.code }, 400);
    }
    console.error("verify-creci-j:", err);
    return json({ error: "Não foi possível concluir a verificação. Tente novamente." }, 500);
  }
});
