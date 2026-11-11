// verify-creci — verificação do corretor no cadastro.
//
// Duas chamadas, na ordem:
//
//   POST { action: "challenge" }
//     → sorteia o desafio de vivacidade e devolve { challengeId, steps }.
//
//   POST { action: "verify", challengeId, frames[], docPath, declared{...} }
//     → 1. OCR do cartão CRECI (Gemini vision) e conferência de número/UF
//       → 2. identidade: CPF do cartão igual ao declarado, ou nome batendo
//       → 3. vivacidade nos quadros enviados
//       → 4. CompareFaces entre a foto do cartão e a selfie
//       Passando nos quatro, a selfie vira o template biométrico e o corretor é
//       aprovado automaticamente. Falhando em qualquer um, fica pendente com o
//       motivo registrado — o super admin ainda pode aprovar pela fila manual.
//
// A decisão de aprovar é sempre do servidor: o cliente só envia imagens.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  bytesToBase64,
  compareFaces,
  normalizeImageInput,
  rekognitionConfigured,
  VerificationError,
} from "../_shared/rekognition.ts";
import { pickChallenge, verifyLiveness, STEP_INSTRUCTIONS, type LivenessStep } from "../_shared/liveness.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Selfie x foto do cartão CRECI. Mais baixo que o corte da confirmação de visita
// de propósito: a foto do cartão é pequena, plastificada e costuma ter reflexo,
// então exigir 95 aqui reprovaria corretor legítimo. O match forte fica para as
// confirmações, que comparam selfie contra selfie.
const ENROLLMENT_THRESHOLD = Number(Deno.env.get("FACE_ENROLLMENT_THRESHOLD") ?? 90);
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
// Depois disso, só a fila manual. Evita que alguém fique tentando variações de
// documento até passar, e o custo por tentativa é real (OCR + 4 chamadas AWS).
const MAX_ATTEMPTS = 6;

// ---------------------------------------------------------------------------
// Normalização e comparação de identidade
// ---------------------------------------------------------------------------

const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

/** Maiúsculas, sem acento, sem pontuação, espaços colapsados. */
const normalizeName = (s: string) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Preposições não identificam ninguém e variam entre documento e cadastro
// ("Maria de Souza" x "Maria Souza"); sairiam como divergência falsa.
const PARTICLES = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);
const nameTokens = (s: string) =>
  normalizeName(s).split(" ").filter((t) => t.length > 1 && !PARTICLES.has(t));

/**
 * Nomes batem quando primeiro e último sobrenome coincidem e a maior parte dos
 * demais tokens aparece dos dois lados. Cobre abreviação no cartão ("MARIA S.
 * ALVES" perde o token curto) sem aceitar homônimo parcial.
 */
const namesMatch = (a: string, b: string): boolean => {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length < 2 || tb.length < 2) return false;
  if (ta[0] !== tb[0]) return false;
  if (ta[ta.length - 1] !== tb[tb.length - 1]) return false;

  const setB = new Set(tb);
  const shared = ta.filter((t) => setB.has(t)).length;
  return shared / Math.min(ta.length, tb.length) >= 0.6;
};

/** Valida os dígitos verificadores — barra CPF inventado que "parece" válido. */
const isValidCPF = (cpf: string): boolean => {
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

// ---------------------------------------------------------------------------
// OCR do cartão CRECI
// ---------------------------------------------------------------------------

interface OcrResult {
  is_creci: boolean;
  creci_number: string | null;
  creci_uf: string | null;
  holder_name: string | null;
  cpf: string | null;
  has_photo: boolean;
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

  const prompt = `Você está lendo a imagem de uma carteira/documento do CRECI (Conselho Regional de Corretores de Imóveis do Brasil).

Extraia EXATAMENTE o que está escrito no documento. Não invente nem complete dados.

- is_creci: true somente se o documento for mesmo uma carteira/cédula de identidade profissional do CRECI ou COFECI. Se for CNH, RG, cartão de visita, crachá de imobiliária ou qualquer outro documento, retorne false.
- creci_number: o número de inscrição, apenas os dígitos (sem UF, sem pontos, sem "CRECI").
- creci_uf: a sigla do estado emissor (2 letras).
- holder_name: o nome completo do titular, como impresso.
- cpf: o CPF do titular, apenas dígitos, se estiver visível. null se não aparecer.
- has_photo: true se o documento contém uma fotografia do rosto do titular.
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
              is_creci: { type: "BOOLEAN" },
              creci_number: { type: "STRING", nullable: true },
              creci_uf: { type: "STRING", nullable: true },
              holder_name: { type: "STRING", nullable: true },
              cpf: { type: "STRING", nullable: true },
              has_photo: { type: "BOOLEAN" },
              confidence: { type: "NUMBER" },
              notes: { type: "STRING", nullable: true },
            },
            required: ["is_creci", "has_photo", "confidence"],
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
      "Não foi possível ler o documento. Envie uma foto nítida da carteira inteira.",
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

    // --- Ação 1: sortear o desafio de vivacidade -----------------------------
    if (body.action === "challenge") {
      const steps = pickChallenge();
      const { data, error } = await admin
        .from("broker_liveness_challenges")
        .insert({
          user_id: userId,
          purpose: "enrollment",
          steps,
          expires_at: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
        })
        .select("id")
        .single();
      if (error) throw error;

      return json({
        challengeId: data.id,
        steps: steps.map((s: LivenessStep) => ({ step: s, instruction: STEP_INSTRUCTIONS[s] })),
      });
    }

    // --- Ação 2: verificar ---------------------------------------------------
    if (body.action !== "verify") return json({ error: "Ação inválida." }, 400);

    if (!rekognitionConfigured()) {
      return json({ error: "Verificação biométrica indisponível no momento." }, 503);
    }

    const { challengeId, frames, docPath, declared } = body as {
      challengeId: string;
      frames: string[];
      docPath: string;
      declared: { fullName: string; cpf: string; creci: string; creciUf: string };
    };

    if (!challengeId || !Array.isArray(frames) || !frames.length || !docPath || !declared) {
      return json({ error: "Dados incompletos para a verificação." }, 400);
    }

    // Trava de tentativas — lida antes de gastar OCR e chamadas da AWS.
    const { data: current } = await admin
      .from("broker_verifications")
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

    // O desafio precisa ser deste usuário, deste propósito, vivo e não consumido.
    const { data: challenge } = await admin
      .from("broker_liveness_challenges")
      .select("id, steps, expires_at, consumed_at")
      .eq("id", challengeId)
      .eq("user_id", userId)
      .eq("purpose", "enrollment")
      .maybeSingle();

    if (!challenge || challenge.consumed_at || new Date(challenge.expires_at) < new Date()) {
      return json({ error: "Sessão de verificação expirada. Comece de novo.", code: "desafio_invalido" }, 400);
    }
    // Consome ANTES de validar: mesmo falhando, aquele desafio morre aqui, então
    // não dá para reenviar o mesmo conjunto de quadros até acertar por sorte.
    await admin
      .from("broker_liveness_challenges")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", challenge.id);

    // Documento: o cliente subiu para a própria pasta; baixamos com service role.
    if (!docPath.startsWith(`${userId}/`)) {
      return json({ error: "Documento inválido." }, 400);
    }
    const { data: docBlob, error: docErr } = await admin.storage
      .from("broker-verification")
      .download(docPath);
    if (docErr || !docBlob) {
      return json({ error: "Não encontramos o documento enviado. Envie novamente." }, 400);
    }

    const docBytes = new Uint8Array(await docBlob.arrayBuffer());
    const docMime = docBlob.type || "image/jpeg";
    const docB64 = normalizeImageInput(bytesToBase64(docBytes), "documento");

    const declaredCpf = onlyDigits(declared.cpf);
    const attemptsNow = (current?.attempts ?? 0) + 1;

    // Estado base gravado em toda tentativa — o painel do corretor lê daqui.
    const baseRow = {
      user_id: userId,
      declared_name: declared.fullName ?? null,
      declared_cpf: declaredCpf || null,
      declared_creci: declared.creci ?? null,
      declared_creci_uf: declared.creciUf ?? null,
      doc_path: docPath,
      doc_uploaded_at: new Date().toISOString(),
      attempts: attemptsNow,
      last_attempt_at: new Date().toISOString(),
    };

    // As duas tabelas têm colunas distintas: broker_verifications guarda o estado
    // do cadastro, broker_face_checks a trilha da tentativa. Misturar as duas
    // (liveness_ok não existe em broker_verifications) quebra o upsert.
    const fail = async (
      reason: string,
      verificationExtra: Record<string, unknown> = {},
      checkExtra: { similarity?: number; livenessOk?: boolean } = {},
    ) => {
      await admin.from("broker_verifications").upsert(
        {
          ...baseRow,
          ocr_status: "failed",
          status: "pending",       // segue na fila manual, não é recusa definitiva
          rejection_reason: reason,
          ...verificationExtra,
        },
        { onConflict: "user_id" },
      );
      await admin.from("broker_face_checks").insert({
        user_id: userId,
        purpose: "enrollment",
        passed: false,
        similarity: checkExtra.similarity ?? null,
        liveness_ok: checkExtra.livenessOk ?? null,
        failure_reason: reason,
      });

      // Acabaram as chances: avisa a equipe. Vai aqui, e não no 429, porque o
      // 429 responde a toda tentativa posterior — notificaria em loop. Este
      // ponto passa uma vez só, na falha que consome a última tentativa.
      if (attemptsNow >= MAX_ATTEMPTS) {
        await admin.rpc("notify_admins_verification_exhausted", { _user_id: userId })
          .then(({ error }) => {
            // Falhar o aviso não pode derrubar a resposta ao corretor: para ele
            // o resultado é o mesmo, e o cadastro já está gravado como pendente.
            if (error) console.error("verify-creci: aviso de esgotamento falhou", error);
          });

        await admin.from("audit_events").insert({
          user_id: userId,
          event_type: "broker_verification_exhausted",
        });

        // Best-effort: o Slack é conveniência, o registro que vale é a
        // notificação no painel e o audit_event acima.
        admin.functions.invoke("slack-notify", {
          body: {
            event_type: "broker_verification_exhausted",
            data: { name: declared.fullName, creci: declared.creci, reason },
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

    if (!ocr.is_creci) {
      return await fail(
        "O documento enviado não parece ser uma carteira do CRECI. Envie a foto da carteira profissional.",
        { ...ocrCols, ocr_reason: "documento_nao_e_creci" },
      );
    }
    if (!ocr.has_photo) {
      return await fail(
        "Não localizamos a foto do titular no documento. Envie o lado da carteira que contém a fotografia.",
        { ...ocrCols, ocr_reason: "documento_sem_foto" },
      );
    }
    if ((ocr.confidence ?? 0) < 0.5) {
      return await fail(
        ocr.notes || "A imagem do documento está pouco legível. Envie uma foto nítida, sem reflexo e sem cortes.",
        { ...ocrCols, ocr_reason: "leitura_baixa_confianca" },
      );
    }

    // 2. Conferência dos dados ------------------------------------------------
    if (onlyDigits(ocr.creci_number ?? "") !== onlyDigits(declared.creci)) {
      return await fail(
        `O número do CRECI no documento (${ocr.creci_number ?? "não identificado"}) é diferente do que você informou (${declared.creci}).`,
        { ...ocrCols, ocr_reason: "creci_divergente" },
      );
    }
    if (ocr.creci_uf && declared.creciUf && ocr.creci_uf.toUpperCase() !== declared.creciUf.toUpperCase()) {
      return await fail(
        `A UF do CRECI no documento (${ocr.creci_uf}) é diferente da informada (${declared.creciUf}).`,
        { ...ocrCols, ocr_reason: "uf_divergente" },
      );
    }

    // Identidade: CPF é a prova mais forte; quando o cartão não traz CPF legível,
    // caímos para o nome. Um dos dois precisa fechar.
    const docCpf = onlyDigits(ocr.cpf ?? "");
    const cpfMatches = docCpf.length === 11 && declaredCpf.length === 11 && docCpf === declaredCpf;
    const nameMatches = namesMatch(ocr.holder_name ?? "", declared.fullName);

    if (declaredCpf && !isValidCPF(declaredCpf)) {
      return await fail("O CPF informado é inválido. Confira os números.", {
        ...ocrCols,
        ocr_reason: "cpf_invalido",
      });
    }
    if (!cpfMatches && !nameMatches) {
      return await fail(
        `O titular do documento (${ocr.holder_name ?? "não identificado"}) não confere com o cadastro. O CRECI precisa estar no seu nome.`,
        { ...ocrCols, ocr_reason: "titular_divergente" },
      );
    }

    // 3. Vivacidade -----------------------------------------------------------
    const normalizedFrames = frames.map((f, i) => normalizeImageInput(f, `quadro ${i + 1}`));
    const liveness = await verifyLiveness(challenge.steps as LivenessStep[], normalizedFrames);
    if (!liveness.ok) {
      return await fail(
        liveness.reason!,
        { ...ocrCols, ocr_status: "passed", ocr_reason: null },
        { livenessOk: false },
      );
    }

    // 4. Match facial: foto do cartão x selfie --------------------------------
    const match = await compareFaces(docB64, liveness.centerFrame, ENROLLMENT_THRESHOLD);
    if (!match.matched) {
      return await fail(
        "A selfie não confere com a foto do documento. Refaça em ambiente bem iluminado, sem óculos escuros, boné ou máscara.",
        {
          ...ocrCols,
          ocr_status: "passed",
          ocr_reason: null,
          enrollment_similarity: match.similarity,
        },
        { livenessOk: true, similarity: match.similarity },
      );
    }

    // --- Aprovado ------------------------------------------------------------
    // A selfie aprovada vira o template biométrico das confirmações de visita.
    const selfiePath = `${userId}/selfie_template.jpg`;
    const selfieBytes = Uint8Array.from(atob(liveness.centerFrame), (c) => c.charCodeAt(0));
    const { error: upErr } = await admin.storage
      .from("broker-verification")
      .upload(selfiePath, selfieBytes, { contentType: "image/jpeg", upsert: true });
    if (upErr) throw upErr;

    await admin.from("broker_verifications").upsert(
      {
        ...baseRow,
        ...ocrCols,
        ocr_status: "passed",
        ocr_reason: null,
        selfie_path: selfiePath,
        face_enrolled_at: new Date().toISOString(),
        enrollment_similarity: match.similarity,
        status: "verified",
        verified_at: new Date().toISOString(),
        rejection_reason: null,
      },
      { onConflict: "user_id" },
    );

    await admin.from("broker_face_checks").insert({
      user_id: userId,
      purpose: "enrollment",
      passed: true,
      similarity: match.similarity,
      liveness_ok: true,
    });

    // Aprovação automática: OCR conferido + biometria batendo. O guard de
    // broker_profiles libera o service role (migration 20260730120000).
    //
    // Grava também CRECI e UF: são os valores que acabaram de bater com o que
    // está impresso na carteira, mais confiáveis que o que estiver no perfil. O
    // cadastro pode ter sido criado antes com dado errado — a lista de UF do
    // wizard já ofereceu "Outro" como opção — e sem esta escrita o perfil
    // continuaria divergente do documento verificado.
    // A UF é opcional no corpo (a conferência acima só roda quando as duas
    // pontas têm valor), então não sobrescreve o perfil com vazio quando falta.
    const verifiedUf = (declared.creciUf || ocr.creci_uf || "").toUpperCase();

    await admin
      .from("broker_profiles")
      .update({
        creci: declared.creci,
        ...(verifiedUf ? { creci_uf: verifiedUf } : {}),
        approval_status: "approved",
        documents_verified: true,
        reviewed_at: new Date().toISOString(),
        rejection_reason: null,
      })
      .eq("user_id", userId);

    await admin.from("audit_events").insert({
      user_id: userId,
      event_type: "broker_identity_verified",
    });

    return json({ ok: true, similarity: match.similarity });
  } catch (err) {
    // Erro de negócio (imagem ruim, sem rosto) volta 400 com texto acionável;
    // qualquer outra coisa é falha nossa e não deve vazar detalhe ao cliente.
    if (err instanceof VerificationError) {
      if (userId) {
        await admin.from("broker_face_checks").insert({
          user_id: userId,
          purpose: "enrollment",
          passed: false,
          failure_reason: err.code,
        });
      }
      return json({ ok: false, reason: err.message, code: err.code }, 400);
    }
    console.error("verify-creci:", err);
    return json({ error: "Não foi possível concluir a verificação. Tente novamente." }, 500);
  }
});
