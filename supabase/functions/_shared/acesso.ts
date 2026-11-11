// Controle de acesso compartilhado pelas funções da MAFUZ.
//
// Três formas de entrar:
//   • rotina agendada  → cabeçalho x-cron-secret igual ao segredo CRON_SECRET
//   • outra função     → Authorization: Bearer <service role>
//   • pessoa logada    → token de login do Supabase; o papel exigido é conferido
//
// A chave pública (anon) sozinha NUNCA basta: ela vai no código do site e
// qualquer pessoa a tem.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export type Acesso =
  | { ok: true; via: "rotina" | "servico"; userId: null; admin: SupabaseClient }
  | { ok: true; via: "usuario"; userId: string; email: string; admin: SupabaseClient; mafuzAdmin: boolean; papeis: string[] }
  | { ok: false; status: number; erro: string };

export function iguais(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let dif = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) dif |= (ea[i % ea.length] ?? 0) ^ (eb[i % eb.length] ?? 0);
  return dif === 0;
}

export async function identificar(req: Request): Promise<Acesso> {
  const URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
  const CRON = Deno.env.get("CRON_SECRET") || "";
  const admin = createClient(URL, SERVICE);

  const cron = req.headers.get("x-cron-secret") || "";
  if (CRON && iguais(cron, CRON)) return { ok: true, via: "rotina", userId: null, admin };

  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") || "");
  if (!m) return { ok: false, status: 401, erro: "nao_autenticado" };
  const token = m[1].trim();
  if (iguais(token, SERVICE)) return { ok: true, via: "servico", userId: null, admin };
  if (iguais(token, ANON)) return { ok: false, status: 401, erro: "nao_autenticado" };

  const cliente = createClient(URL, ANON, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data, error } = await cliente.auth.getUser(token);
  if (error || !data?.user) return { ok: false, status: 401, erro: "nao_autenticado" };
  const userId = data.user.id;

  const [{ data: roles }, { data: principal }] = await Promise.all([
    admin.from("user_roles").select("role").eq("user_id", userId),
    admin.rpc("mafuz_main_agency_id"),
  ]);
  const papeis = (roles || []).map((r: { role: string }) => r.role);
  let mafuzAdmin = papeis.includes("super_admin") || (!!principal && principal === userId);
  if (!mafuzAdmin && principal && papeis.includes("agency")) {
    const { data: membro } = await admin
      .from("agency_members")
      .select("id")
      .eq("agency_user_id", principal)
      .eq("member_user_id", userId)
      .eq("status", "active")
      .limit(1);
    mafuzAdmin = !!(membro && membro.length);
  }
  return { ok: true, via: "usuario", userId, email: data.user.email || "", admin, mafuzAdmin, papeis };
}

export function negar(status: number, erro: string, cors: Record<string, string>) {
  return new Response(JSON.stringify({ error: erro }), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// Quem administra o imóvel: dono, administração da MAFUZ, membro ativo da
// imobiliária dona ou corretor ativo dela. (Mesma regra de can_manage_property.)
export async function podeAdministrarImovel(acesso: Acesso, propertyId: string): Promise<boolean> {
  if (!acesso.ok) return false;
  if (acesso.via !== "usuario") return true;
  if (!/^[0-9a-f-]{36}$/i.test(String(propertyId || ""))) return false;
  if (acesso.mafuzAdmin) return true;
  const { data: p } = await acesso.admin.from("properties").select("user_id").eq("id", propertyId).maybeSingle();
  if (!p) return false;
  if (p.user_id === acesso.userId) return true;
  const [{ data: m }, { data: b }] = await Promise.all([
    acesso.admin.from("agency_members").select("id").eq("agency_user_id", p.user_id).eq("member_user_id", acesso.userId).eq("status", "active").limit(1),
    acesso.admin.from("agency_brokers").select("id").eq("agency_user_id", p.user_id).eq("broker_user_id", acesso.userId).eq("status", "active").limit(1),
  ]);
  return !!((m && m.length) || (b && b.length));
}

// Limite simples por pessoa, em memória da instância (freia abuso de funções com custo).
const janelas = new Map<string, number[]>();
export function dentroDoLimite(chave: string, max: number, janelaMs: number): boolean {
  const agora = Date.now();
  const l = (janelas.get(chave) || []).filter((t) => agora - t < janelaMs);
  if (l.length >= max) return false;
  l.push(agora);
  janelas.set(chave, l);
  if (janelas.size > 5000) janelas.clear();
  return true;
}
