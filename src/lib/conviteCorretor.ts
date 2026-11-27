import { supabase } from "@/integrations/supabase/client";

/**
 * Convite de corretor.
 *
 * O administrador clica em Convidar: o sistema cria o corretor na equipe
 * (agency_brokers, status "invited") e gera um CÓDIGO de 6 caracteres. O link
 * de cadastro leva o e-mail convidado e uma assinatura (h) do trio
 * e-mail + código + imobiliária. Sem o código certo o cadastro não passa, e o
 * link encaminhado para outra pessoa não serve para outro e-mail.
 *
 * O código é derivado do id do convite (que só a administração enxerga), então
 * pode ser reenviado a qualquer momento sem ficar guardado em lugar nenhum.
 */

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O e 1/I

async function sha256(texto: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function codigoDoConvite(conviteId: string) {
  const h = await sha256(`mafuz-convite|${conviteId}`);
  let c = "";
  for (let i = 0; i < 6; i++) c += ALFABETO[parseInt(h.slice(i * 2, i * 2 + 2), 16) % ALFABETO.length];
  return c;
}

export const normalizarCodigo = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function assinaturaConvite(email: string, codigo: string, agencia: string) {
  return (await sha256(`${email.trim().toLowerCase()}|${normalizarCodigo(codigo)}|${agencia}`)).slice(0, 16);
}

export async function montarConvite(p: { id: string; email: string; nome: string; agencia: string; origem?: string }) {
  const codigo = await codigoDoConvite(p.id);
  const h = await assinaturaConvite(p.email, codigo, p.agencia);
  const local = typeof window !== "undefined" ? window.location.origin : "";
  const base = p.origem || (local && !/localhost|127\.0\.0\.1/.test(local) ? local : "https://mafuzimoveisdeluxo.com");
  const link = `${base}/corretor/convite?e=${encodeURIComponent(p.email.trim().toLowerCase())}&a=${p.agencia}&h=${h}`;
  const primeiro = p.nome.split(" ")[0] || "";
  const mensagem = [
    `Olá, ${primeiro}! Você foi convidado para a plataforma da MAFUZ Imóveis de Luxo.`,
    "",
    `1. Abra o link: ${link}`,
    "2. Crie sua senha",
    `3. Digite o código: ${codigo}`,
    "",
    "Com o acesso você acompanha seus leads, o pipeline, as visitas e as conversas da Gabi no WhatsApp.",
  ].join("\n");
  return { codigo, link, mensagem };
}

export type DadosConvite = { a: string; codigo: string; nome?: string; telefone?: string; creci?: string };

/**
 * Depois que o corretor entra pela primeira vez: papel de corretor, perfil e
 * vínculo com a MAFUZ (o registro criado no convite é assumido pelo e-mail).
 */
export async function finalizarConvite(user: { id: string; email?: string | null }, d: DadosConvite) {
  const db = supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ error: unknown }> } & typeof supabase;
  const { data: perfil } = await supabase.from("profiles").select("id").eq("user_id", user.id).maybeSingle();
  if (!perfil) {
    await supabase.from("profiles").insert({
      user_id: user.id,
      full_name: d.nome || user.email || "Corretor",
      phone: d.telefone || "",
      email: user.email || "",
      city: "Nova Lima",
      lgpd_consent: true,
      lgpd_consent_at: new Date().toISOString(),
    } as never);
  }
  await supabase.functions.invoke("assign-role", { body: { role: "broker" } });
  const { data: bp } = await supabase.from("broker_profiles").select("id").eq("user_id", user.id).maybeSingle();
  if (!bp) {
    await supabase.from("broker_profiles").insert({
      user_id: user.id,
      creci: d.creci || "",
      creci_uf: "MG",
      areas_of_operation: [],
      specialties: [],
      work_type: "linked",
      linked_company_name: "MAFUZ Imóveis de Luxo",
      approval_status: "pending",
    } as never);
  }
  // Base própria da MAFUZ (migração 20260928): ativa na hora com o código.
  const aceite = await db.rpc("accept_broker_invite", { p_agency_user_id: d.a, p_code: normalizarCodigo(d.codigo) });
  if (aceite.error) await db.rpc("request_agency_link", { p_agency_user_id: d.a });
}
