#!/usr/bin/env node
/**
 * MAFUZ · cria (ou promove) uma conta da equipe no projeto Supabase próprio.
 *
 *   NOVO_SUPABASE_URL=https://<ref>.supabase.co NOVO_SERVICE_ROLE_KEY=... \
 *   node supabase/mafuz-proprio/criar-conta-equipe.mjs
 *
 * Pergunta e-mail, nome, papel (admin ou corretor) e senha. A senha é digitada
 * na hora e vai direto para o Supabase Auth: não fica em arquivo nem no git.
 *
 * admin    → papéis agency + super_admin, perfil da imobiliária MAFUZ e vira o
 *            dono canônico da carteira (app_settings.mafuz_main_agency_id).
 * corretor → papel broker, vinculado à imobiliária MAFUZ.
 */
import readline from "node:readline";

const URL = (process.env.NOVO_SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE = process.env.NOVO_SERVICE_ROLE_KEY || "";
if (!URL || !SERVICE) {
  console.error("Defina NOVO_SUPABASE_URL e NOVO_SERVICE_ROLE_KEY.");
  process.exit(1);
}
if (URL.includes("gdkzyhvqyqucnbwtsryg")) {
  console.error("PARE: esse é o projeto compartilhado. Use o projeto novo da MAFUZ.");
  process.exit(1);
}
const h = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const perguntar = (q) => new Promise((ok) => rl.question(q, (r) => ok(r.trim())));
const perguntarSenha = (q) =>
  new Promise((ok) => {
    process.stdout.write(q);
    const eco = rl._writeToOutput;
    rl._writeToOutput = () => {};
    rl.question("", (r) => {
      rl._writeToOutput = eco;
      process.stdout.write("\n");
      ok(r);
    });
  });

const rest = async (caminho, opcoes = {}) => {
  const r = await fetch(`${URL}/rest/v1/${caminho}`, { headers: { ...h, ...(opcoes.headers || {}) }, ...opcoes });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${caminho}: ${r.status} ${texto.slice(0, 200)}`);
  return texto ? JSON.parse(texto) : null;
};

(async () => {
  const email = (await perguntar("E-mail: ")).toLowerCase();
  const nome = await perguntar("Nome completo: ");
  const telefone = await perguntar("WhatsApp (só números, opcional): ");
  const papel = ((await perguntar("Papel [admin/corretor]: ")) || "corretor").toLowerCase().startsWith("a") ? "admin" : "corretor";
  const senha = await perguntarSenha("Senha (mín. 8, não aparece na tela): ");
  rl.close();
  if (senha.length < 8) throw new Error("Senha curta demais.");

  // 1) Auth: cria ou reaproveita
  let id = null;
  const criar = await fetch(`${URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ email, password: senha, email_confirm: true, user_metadata: { full_name: nome, phone: telefone } }),
  });
  if (criar.ok) id = (await criar.json()).id;
  else {
    const lista = await (await fetch(`${URL}/auth/v1/admin/users?per_page=1000`, { headers: h })).json();
    const achado = (lista.users || []).find((u) => (u.email || "").toLowerCase() === email);
    if (!achado) throw new Error(`Auth: ${criar.status} ${await criar.text()}`);
    id = achado.id;
    await fetch(`${URL}/auth/v1/admin/users/${id}`, { method: "PUT", headers: h, body: JSON.stringify({ password: senha }) });
    console.log("  conta já existia: senha atualizada");
  }

  // 2) Perfil
  await rest("profiles?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ user_id: id, full_name: nome || email, phone: telefone || "", email, lgpd_consent: true, lgpd_consent_at: new Date().toISOString() }),
  });

  // 3) Papéis
  const papeis = papel === "admin" ? ["agency", "super_admin"] : ["broker"];
  for (const role of papeis) {
    await rest("user_roles", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ user_id: id, role }) }).catch(() => undefined);
  }

  // 4) Imobiliária MAFUZ
  const dono = await rest("app_settings?key=eq.mafuz_main_agency_id&select=value");
  let agencia = dono?.[0]?.value || null;
  const donoExiste = agencia ? (await rest(`agency_profiles?user_id=eq.${agencia}&select=id`)).length > 0 : false;

  if (papel === "admin" && !donoExiste) {
    await rest("agency_profiles", {
      method: "POST",
      body: JSON.stringify({ user_id: id, company_name: "Mafuz Imóveis de Luxo", creci_j: "7035", creci_uf: "MG", city: "Nova Lima", approval_status: "approved" }),
    });
    await rest("app_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify([{ key: "mafuz_main_agency_id", value: id }]),
    });
    agencia = id;
    console.log("  imobiliária MAFUZ criada; esta conta é a dona da carteira");
  }

  if (agencia && agencia !== id) {
    const tabela = papel === "admin" ? "agency_members" : "agency_brokers";
    const corpo =
      papel === "admin"
        ? { agency_user_id: agencia, member_user_id: id, invited_email: email, status: "active", joined_at: new Date().toISOString() }
        : { agency_user_id: agencia, broker_user_id: id, broker_name: nome || email, broker_email: email, broker_phone: telefone || null, status: "active", joined_at: new Date().toISOString() };
    await rest(tabela, { method: "POST", body: JSON.stringify(corpo) }).catch((e) => console.log(`  aviso ao vincular: ${e.message}`));
  }

  console.log(`\n✔ ${email} pronto como ${papel}.`);
})().catch((e) => {
  console.error("\n✖", e.message);
  process.exit(1);
});
