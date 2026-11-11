// verify-broker-face — confirmação de visita com prova biométrica.
//
//   POST { action: "challenge", appointmentId }
//     → confere que a visita é do corretor autenticado e está pendente,
//       sorteia o desafio de vivacidade e devolve { challengeId, steps }.
//
//   POST { action: "verify", challengeId, appointmentId, frames[] }
//     → roda a vivacidade, compara a selfie do momento com o template gravado no
//       cadastro e, batendo, move a visita de 'pending' para 'confirmed'.
//
// Esta função é o ÚNICO caminho para essa transição: a trigger
// enforce_appointment_status_flow só libera 'pending' → 'confirmed' para o
// service role. O corretor não consegue confirmar por UPDATE direto no client.
//
// A selfie da confirmação NÃO é guardada. Ela é dado biométrico (LGPD art. 5º,
// II) e nada no produto depende de revê-la depois — fica só o registro em
// broker_face_checks (similaridade, resultado, horário), que é o que prova quem
// confirmou a visita.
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

// Selfie contra selfie, ambas de câmera frontal: dá para exigir o corte alto que
// a AWS recomenda para verificação de identidade. Diferente do enrollment, que
// compara contra a foto impressa do cartão e usa um corte mais tolerante.
const CONFIRM_THRESHOLD = Number(Deno.env.get("FACE_CONFIRM_THRESHOLD") ?? 95);
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let userId: string | null = null;
  let appointmentId: string | null = null;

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
    appointmentId = body.appointmentId ?? null;
    if (!appointmentId) return json({ error: "Visita não informada." }, 400);

    // A visita precisa ser deste corretor e ainda estar pendente. Vale para as
    // duas ações — não faz sentido nem sortear desafio para visita alheia.
    const { data: appointment } = await admin
      .from("appointments")
      .select("id, broker_id, status, scheduled_date, scheduled_time, buyer_name")
      .eq("id", appointmentId)
      .maybeSingle();

    if (!appointment || appointment.broker_id !== userId) {
      return json({ error: "Visita não encontrada." }, 404);
    }
    if (appointment.status !== "pending") {
      return json({
        error: appointment.status === "confirmed"
          ? "Esta visita já está confirmada."
          : "Esta visita não está mais aguardando confirmação.",
        code: "status_invalido",
      }, 409);
    }

    // O corretor precisa ter template biométrico — ou seja, ter concluído a
    // verificação do cadastro. Sem isso não há contra o que comparar.
    const { data: verification } = await admin
      .from("broker_verifications")
      .select("selfie_path, status")
      .eq("user_id", userId)
      .maybeSingle();

    if (!verification?.selfie_path || verification.status !== "verified") {
      return json({
        error:
          "Sua verificação de identidade ainda não foi concluída. Finalize o cadastro do CRECI para poder confirmar visitas.",
        code: "biometria_ausente",
      }, 412);
    }

    // --- Ação 1: sortear o desafio -------------------------------------------
    if (body.action === "challenge") {
      const steps = pickChallenge();
      const { data, error } = await admin
        .from("broker_liveness_challenges")
        .insert({
          user_id: userId,
          purpose: "appointment_confirm",
          appointment_id: appointmentId,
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

    // --- Ação 2: verificar e confirmar ---------------------------------------
    if (body.action !== "verify") return json({ error: "Ação inválida." }, 400);

    if (!rekognitionConfigured()) {
      return json({ error: "Verificação biométrica indisponível no momento." }, 503);
    }

    const { challengeId, frames } = body as { challengeId: string; frames: string[] };
    if (!challengeId || !Array.isArray(frames) || !frames.length) {
      return json({ error: "Captura incompleta." }, 400);
    }

    const { data: challenge } = await admin
      .from("broker_liveness_challenges")
      .select("id, steps, expires_at, consumed_at, appointment_id")
      .eq("id", challengeId)
      .eq("user_id", userId)
      .eq("purpose", "appointment_confirm")
      .maybeSingle();

    if (
      !challenge ||
      challenge.consumed_at ||
      challenge.appointment_id !== appointmentId ||
      new Date(challenge.expires_at) < new Date()
    ) {
      return json({ error: "Sessão de verificação expirada. Comece de novo.", code: "desafio_invalido" }, 400);
    }
    // Consome antes de validar — o mesmo desafio não é reaproveitável.
    await admin
      .from("broker_liveness_challenges")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", challenge.id);

    const fail = async (reason: string, extra: { similarity?: number; livenessOk?: boolean } = {}) => {
      await admin.from("broker_face_checks").insert({
        user_id: userId,
        appointment_id: appointmentId,
        purpose: "appointment_confirm",
        passed: false,
        similarity: extra.similarity ?? null,
        liveness_ok: extra.livenessOk ?? null,
        failure_reason: reason,
      });
      return json({ ok: false, reason });
    };

    // 1. Vivacidade -----------------------------------------------------------
    const normalizedFrames = frames.map((f, i) => normalizeImageInput(f, `quadro ${i + 1}`));
    const liveness = await verifyLiveness(challenge.steps as LivenessStep[], normalizedFrames);
    if (!liveness.ok) return await fail(liveness.reason!, { livenessOk: false });

    // 2. Match contra o template do cadastro ----------------------------------
    const { data: templateBlob, error: tplErr } = await admin.storage
      .from("broker-verification")
      .download(verification.selfie_path);
    if (tplErr || !templateBlob) {
      console.error("verify-broker-face: template ausente", tplErr);
      return json({ error: "Não foi possível carregar sua biometria de referência." }, 500);
    }

    const templateB64 = bytesToBase64(new Uint8Array(await templateBlob.arrayBuffer()));
    const match = await compareFaces(templateB64, liveness.centerFrame, CONFIRM_THRESHOLD);

    if (!match.matched) {
      return await fail(
        "Não conseguimos confirmar que é você. Refaça em ambiente bem iluminado, de frente para a câmera e sem acessórios cobrindo o rosto.",
        { similarity: match.similarity, livenessOk: true },
      );
    }

    // 3. Confirma ------------------------------------------------------------
    // A trigger de state machine só aceita esta transição vinda do service role.
    // O filtro por status pega a corrida com um cancelamento no meio da captura;
    // sem ele, um UPDATE cego reabriria uma visita já cancelada.
    const { data: updated, error: updErr } = await admin
      .from("appointments")
      .update({ status: "confirmed" })
      .eq("id", appointmentId)
      .eq("status", "pending")
      .select("id");
    if (updErr) throw updErr;

    if (!updated?.length) {
      // Biometria passou, mas a visita saiu de 'pending' enquanto isso. Registra
      // a checagem bem-sucedida e conta a verdade em vez de fingir confirmação.
      await admin.from("broker_face_checks").insert({
        user_id: userId,
        appointment_id: appointmentId,
        purpose: "appointment_confirm",
        passed: true,
        similarity: match.similarity,
        liveness_ok: true,
        failure_reason: "visita_mudou_de_status_durante_a_verificacao",
      });
      return json({
        ok: false,
        reason: "Esta visita mudou de status durante a verificação. Recarregue a agenda.",
        code: "status_invalido",
      }, 409);
    }

    await admin.from("broker_face_checks").insert({
      user_id: userId,
      appointment_id: appointmentId,
      purpose: "appointment_confirm",
      passed: true,
      similarity: match.similarity,
      liveness_ok: true,
    });

    await admin.from("audit_events").insert({
      user_id: userId,
      event_type: "appointment_confirmed_with_biometrics",
    });

    return json({ ok: true, similarity: match.similarity });
  } catch (err) {
    if (err instanceof VerificationError) {
      if (userId) {
        await admin.from("broker_face_checks").insert({
          user_id: userId,
          appointment_id: appointmentId,
          purpose: "appointment_confirm",
          passed: false,
          failure_reason: err.code,
        });
      }
      return json({ ok: false, reason: err.message, code: err.code }, 400);
    }
    console.error("verify-broker-face:", err);
    return json({ error: "Não foi possível concluir a verificação. Tente novamente." }, 500);
  }
});
