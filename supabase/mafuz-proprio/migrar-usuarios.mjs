#!/usr/bin/env node
/**
 * MAFUZ · leva as contas da equipe para o projeto Supabase próprio SEM perder o cadastro:
 * mesmo id, mesmo e-mail e a MESMA senha (o Supabase guarda só o hash, que é copiado como está).
 * Ninguém precisa criar conta de novo nem trocar senha.
 *
 *   ORIGEM_DATABASE_URL="postgresql://...gdkzyhvqyqucnbwtsryg..."   (projeto atual, só leitura)
 *   DATABASE_URL="postgresql://...<ref novo>..."                     (projeto novo da MAFUZ)
 *   node supabase/mafuz-proprio/migrar-usuarios.mjs [--simular] [email extra ...]
 *
 * Quem entra: os e-mails da equipe MAFUZ (lista abaixo, pré-cadastro, extração de 17/11), todas as contas
 * ligadas à agência MAFUZ no projeto atual (corretores vinculados e membros da administração) e os e-mails
 * que você passar a mais. Vão junto o perfil e os papéis (corretor/administração), sem sobrescrever nada.
 * Só esses: as contas da White Stone ficam onde estão. No projeto atual o script apenas LÊ.
 * Rode antes do importador de dados (importar-banco-white-stone.mjs). Pode rodar de novo: quem já existe é pulado.
 *
 * Sem a senha do banco atual: rode a consulta supabase/mafuz-proprio/exportar-contas.sql no
 * SQL Editor do projeto atual (só leitura), salve a célula "contas_mafuz" num arquivo e use
 *   DATABASE_URL=... node supabase/mafuz-proprio/migrar-usuarios.mjs --arquivo <arquivo.json> [--simular]
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const aqui = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const SIMULAR = args.includes("--simular");
const extras = args.filter((a) => a.includes("@")).map((e) => e.toLowerCase());
const ORIGEM = process.env.ORIGEM_DATABASE_URL || "";
const iArq = args.indexOf("--arquivo");
const ARQUIVO = iArq >= 0 ? args[iArq + 1] : "";
const DESTINO = process.env.DATABASE_URL || "";

if ((!ORIGEM && !ARQUIVO) || !DESTINO) { console.error("Defina DATABASE_URL (projeto novo) e ORIGEM_DATABASE_URL (projeto atual) ou --arquivo <contas.json>."); process.exit(1); }
if (DESTINO.includes("gdkzyhvqyqucnbwtsryg")) { console.error("PARE: o destino é o projeto da White Stone."); process.exit(1); }
if (ORIGEM === DESTINO) { console.error("Origem e destino são o mesmo banco."); process.exit(1); }

/* e-mails da equipe MAFUZ */
const EQUIPE = new Set([
  "adm@mafuz.com.br", "fernando@mafuz.com.br", "thiagoibrito@gmail.com", "raina@mafuz.com.br",
  "pinho4934@gmail.com", "thaisrf1@hotmail.com", "aldir@mafuz.com.br", "admlagoasanta@mafuz.com.br", "sabino@mafuz.com",
]);
const indice = join(aqui, "dados-white-stone", "_indice.json");
if (existsSync(indice)) for (const e of Object.values(JSON.parse(readFileSync(indice, "utf8")).usuarios)) if (e) EQUIPE.add(e);
for (const e of extras) EQUIPE.add(e);
const emails = [...EQUIPE];

const ssl = (u) => (/localhost|127\.0\.0\.1|host=\//.test(u) ? false : { rejectUnauthorized: false });
const origem = ARQUIVO ? null : new pg.Client({ connectionString: ORIGEM, ssl: ssl(ORIGEM) });
const destino = new pg.Client({ connectionString: DESTINO, ssl: ssl(DESTINO) });
if (origem) {
  await origem.connect();
  await origem.query("set default_transaction_read_only = on"); // garantia: nada é escrito no projeto atual
}
await destino.connect();

/** Lê o resultado da consulta exportar-contas.sql (aceita o JSON puro ou entre aspas, como alguns editores copiam). */
function lerArquivoContas(caminho) {
  let bruto = readFileSync(caminho, "utf8").replace(/^\uFEFF/, "").trim();
  if (!bruto) throw new Error(`o arquivo ${caminho} está vazio: cole nele a célula contas_mafuz`);
  // CSV baixado do SQL Editor (Export › Download CSV): cabeçalho "contas_mafuz" + uma célula entre aspas.
  if (/^"?contas_mafuz"?\s*\r?\n/.test(bruto)) {
    let celula = bruto.replace(/^"?contas_mafuz"?\s*\r?\n/, "").trim();
    if (celula.startsWith('"') && celula.endsWith('"')) celula = celula.slice(1, -1).replace(/""/g, '"');
    bruto = celula;
  }
  if (!/^[\[{"]/.test(bruto)) throw new Error("o arquivo não tem o resultado da consulta (célula contas_mafuz)");
  let dado = JSON.parse(bruto);
  if (typeof dado === "string") dado = JSON.parse(dado);
  if (dado && dado.contas_mafuz) dado = typeof dado.contas_mafuz === "string" ? JSON.parse(dado.contas_mafuz) : dado.contas_mafuz;
  if (!dado || !Array.isArray(dado.users)) throw new Error("arquivo sem a lista de contas (users)");
  return dado;
}

const colunas = async (tabela) =>
  (await destino.query(
    "select column_name from information_schema.columns where table_schema='auth' and table_name=$1 and is_generated <> 'ALWAYS'",
    [tabela],
  )).rows.map((r) => r.column_name);

async function copiar(tabela, linhas) {
  if (!linhas.length) return 0;
  const cols = (await colunas(tabela)).filter((c) => c in linhas[0]);
  const lista = cols.map((c) => `"${c}"`).join(", ");
  const r = await destino.query(
    `insert into auth.${tabela} (${lista}) select ${lista} from jsonb_populate_recordset(null::auth.${tabela}, $1::jsonb) on conflict do nothing`,
    [JSON.stringify(linhas.map((l) => Object.fromEntries(cols.map((c) => [c, l[c] ?? null]))))],
  );
  return r.rowCount;
}

/* Contas ligadas à MAFUZ no projeto atual (só leitura): corretores vinculados à
 * agência, membros da administração e pré-cadastro. Assim ninguém da MAFUZ fica
 * para trás, mesmo quem não está na lista fixa acima. */
async function idsLigadosMafuz() {
  const tentar = async (sql, p) => (await origem.query(sql, p).catch(() => ({ rows: [] }))).rows;
  const ag = (await tentar("select value from public.app_settings where key = 'mafuz_main_agency_id'"))[0]?.value;
  if (!ag) return { ag: null, ids: [], emails: [] };
  const ids = new Set([ag]);
  for (const r of await tentar("select broker_user_id as id from public.agency_brokers where agency_user_id = $1 and broker_user_id is not null and status <> 'inactive'", [ag])) ids.add(r.id);
  for (const r of await tentar("select member_user_id as id from public.agency_members where agency_user_id = $1 and member_user_id is not null and status = 'active'", [ag])) ids.add(r.id);
  const emails = (await tentar("select email from public.mafuz_pre_cadastro")).map((r) => String(r.email).toLowerCase());
  return { ag, ids: [...ids], emails };
}

/* Perfil e papéis (corretor, administração) vão junto: a pessoa entra no projeto
 * novo já com o acesso de hoje, sem depender do pré-cadastro. */
async function copiarPublico(tabela, linhas, conflito = "do nothing") {
  if (!linhas.length) return 0;
  const existe = (await destino.query("select to_regclass($1) as t", [`public.${tabela}`])).rows[0].t;
  if (!existe) return 0;
  const cols = (await destino.query(
    "select column_name from information_schema.columns where table_schema='public' and table_name=$1 and is_generated <> 'ALWAYS'",
    [tabela],
  )).rows.map((r) => r.column_name).filter((c) => c in linhas[0]);
  const lista = cols.map((c) => `"${c}"`).join(", ");
  const r = await destino.query(
    `insert into public.${tabela} (${lista}) select ${lista} from jsonb_populate_recordset(null::public.${tabela}, $1::jsonb) on conflict ${conflito}`,
    [JSON.stringify(linhas.map((l) => Object.fromEntries(cols.map((c) => [c, l[c] ?? null]))))],
  );
  return r.rowCount;
}

try {
  let ligados, usuarios, identidades, perfis, papeis;
  if (ARQUIVO) {
    const d = lerArquivoContas(ARQUIVO);
    ligados = { ag: d.agencia || null, ids: [], emails: [] };
    usuarios = d.users.filter((u) => !u.deleted_at);
    const doArquivo = new Set(usuarios.map((u) => u.id));
    identidades = (d.identities || []).filter((i) => doArquivo.has(i.user_id));
    perfis = (d.profiles || []).filter((p) => doArquivo.has(p.user_id));
    papeis = (d.user_roles || []).filter((r) => doArquivo.has(r.user_id) && ["agency", "super_admin", "broker", "buyer"].includes(String(r.role)));
  } else {
    ligados = await idsLigadosMafuz();
    for (const e of ligados.emails) if (!emails.includes(e)) emails.push(e);
    usuarios = (await origem.query(
      "select * from auth.users where (lower(email) = any($1) or id = any($2::uuid[])) and deleted_at is null",
      [emails, ligados.ids],
    )).rows;
    const idsOrigem = usuarios.map((u) => u.id);
    identidades = idsOrigem.length ? (await origem.query("select * from auth.identities where user_id = any($1)", [idsOrigem])).rows : [];
    perfis = idsOrigem.length ? (await origem.query("select * from public.profiles where user_id = any($1)", [idsOrigem]).catch(() => ({ rows: [] }))).rows : [];
    // Só os papéis da MAFUZ (nunca papéis de outra plataforma).
    papeis = idsOrigem.length
      ? (await origem.query("select * from public.user_roles where user_id = any($1) and role::text in ('agency','super_admin','broker','buyer')", [idsOrigem]).catch(() => ({ rows: [] }))).rows
      : [];
  }
  const ids = usuarios.map((u) => u.id);

  await destino.query("begin");
  const nU = await copiar("users", usuarios);
  const nI = await copiar("identities", identidades);
  // O gatilho de conta nova do destino pode ter criado um perfil vazio: completa sem sobrescrever.
  const nP = await copiarPublico("profiles", perfis,
    "(user_id) do update set full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name), phone = coalesce(nullif(public.profiles.phone, ''), excluded.phone)");
  const nR = await copiarPublico("user_roles", papeis);
  // A conta dona da carteira continua sendo a mesma no projeto novo.
  if (ligados.ag && ids.includes(ligados.ag)) {
    await destino.query(
      "insert into public.app_settings (key, value) values ('mafuz_main_agency_id', $1) on conflict (key) do nothing",
      [ligados.ag],
    ).catch(() => undefined);
  }
  await destino.query(SIMULAR ? "rollback" : "commit");

  const achados = new Set(usuarios.map((u) => String(u.email).toLowerCase()));
  console.log(SIMULAR ? "\nSIMULAÇÃO (nada gravado):" : "\nContas levadas para o projeto novo:");
  console.log(`  contas: ${usuarios.length} encontradas, ${nU} novas · identidades de login: ${identidades.length} encontradas, ${nI} novas`);
  console.log(`  perfis: ${perfis.length} encontrados, ${nP} novos · papéis: ${papeis.length} encontrados, ${nR} novos`);
  const semSenha = usuarios.filter((u) => !u.encrypted_password).map((u) => u.email);
  if (semSenha.length) console.log(`  sem senha (entram com Google ou convite): ${semSenha.join(", ")}`);
  for (const u of usuarios) console.log(`  · ${u.email}`);
  const faltam = emails.filter((e) => !achados.has(e));
  if (faltam.length) console.log(`\nSem conta no projeto atual (ainda não se cadastraram): ${faltam.join(", ")}`);
  console.log("\nAs senhas continuam as mesmas. No primeiro login, o site religa o papel de cada pessoa (corretor, administrador ou ambos).");
} catch (e) {
  await destino.query("rollback").catch(() => {});
  console.error("\nNada foi gravado. Erro:", e.message);
  process.exitCode = 1;
} finally {
  if (origem) await origem.end();
  await destino.end();
}
