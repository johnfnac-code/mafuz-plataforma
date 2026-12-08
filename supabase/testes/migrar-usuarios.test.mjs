// Testa supabase/mafuz-proprio/migrar-usuarios.mjs de ponta a ponta com dois
// Postgres (PGlite via socket): "origem" imita o projeto compartilhado de hoje e
// "destino" o projeto novo da MAFUZ. Confere senha (hash bcrypt), id, papéis e perfil.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import bcrypt from "bcryptjs";
import assert from "node:assert/strict";

import { fileURLToPath } from "node:url";
const SCRIPT = process.argv[2] || fileURLToPath(new URL("../mafuz-proprio/migrar-usuarios.mjs", import.meta.url));
const AG = "a0000000-0000-0000-0000-000000000001";
const ids = {
  adm: AG, fernando: "f0000000-0000-0000-0000-000000000002", marcella: "b0000000-0000-0000-0000-000000000003",
  corretorNovo: "c0000000-0000-0000-0000-000000000004", wsAdmin: "d0000000-0000-0000-0000-000000000005", wsCliente: "e0000000-0000-0000-0000-000000000006",
};
const hash = (s) => bcrypt.hashSync(s, 10);

const base = `
create schema if not exists auth;
create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text, email_confirmed_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz, deleted_at timestamptz, is_sso_user boolean default false);
create table auth.identities (id uuid primary key default gen_random_uuid(), provider_id text, user_id uuid references auth.users(id), identity_data jsonb, provider text, created_at timestamptz default now(), unique (provider_id, provider));
create table public.profiles (user_id uuid primary key, full_name text, phone text, email text);
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid, role text, unique (user_id, role));
create table public.app_settings (key text primary key, value text not null);
create table public.agency_brokers (id uuid primary key default gen_random_uuid(), agency_user_id uuid, broker_user_id uuid, status text default 'active');
create table public.agency_members (id uuid primary key default gen_random_uuid(), agency_user_id uuid, member_user_id uuid, status text default 'active');
create table public.mafuz_pre_cadastro (email text primary key);
`;

async function servidor(porta, sql) {
  const db = await PGlite.create();
  await db.exec(base + sql);
  const srv = new PGLiteSocketServer({ db, port: porta, host: "127.0.0.1" });
  await srv.start();
  return { db, srv };
}

const usuario = (id, email, senha, extra = "") =>
  `insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ('${id}','authenticated','authenticated','${email}',${senha ? `'${hash(senha)}'` : "null"}, now(), '{"full_name":"x"}');
   insert into auth.identities (provider_id, user_id, identity_data, provider) values ('${id}','${id}','{"sub":"${id}","email":"${email}"}','email'); ${extra}`;

const origem = await servidor(55432, `
${usuario(ids.adm, "adm@mafuz.com.br", "Senha-Ana-1")}
${usuario(ids.fernando, "fernando@mafuz.com.br", "Senha-Fernando-2")}
${usuario(ids.marcella, "pinho4934@gmail.com", "Senha-Marcella-3")}
${usuario(ids.corretorNovo, "corretor.novo@gmail.com", "Senha-Novo-4")}
${usuario(ids.wsAdmin, "admin@whitestone.com", "Senha-WS")}
${usuario(ids.wsCliente, "cliente@gmail.com", "Senha-Cliente")}
insert into public.app_settings values ('mafuz_main_agency_id', '${AG}');
insert into public.profiles values ('${ids.marcella}','Marcella Pinho','31989097232','pinho4934@gmail.com'), ('${ids.corretorNovo}','Corretor Novo','31900000000','corretor.novo@gmail.com'), ('${ids.wsAdmin}','Admin WS','','admin@whitestone.com');
insert into public.user_roles (user_id, role) values ('${ids.adm}','agency'),('${ids.adm}','super_admin'),('${ids.marcella}','broker'),('${ids.corretorNovo}','broker'),('${ids.wsAdmin}','agency'),('${ids.wsAdmin}','ws_owner');
insert into public.agency_brokers (agency_user_id, broker_user_id) values ('${AG}','${ids.corretorNovo}'), ('ffffffff-0000-0000-0000-000000000000','${ids.wsAdmin}');
insert into public.agency_members (agency_user_id, member_user_id) values ('${AG}','${ids.fernando}');
`);
// O destino tem o gatilho de conta nova que cria um perfil vazio (como no Supabase).
const destino = await servidor(55433, `
create function public.nova_conta() returns trigger language plpgsql as $$ begin insert into public.profiles(user_id, full_name, phone, email) values (new.id, '', '', new.email) on conflict do nothing; return new; end $$;
create trigger nova_conta after insert on auth.users for each row execute function public.nova_conta();
`);

const rodar = (args) => new Promise((ok) => {
  const p = spawn(process.execPath, [SCRIPT, ...args], { env: { ...process.env, ORIGEM_DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55432/postgres", DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55433/postgres" } });
  let stdout = "", stderr = "";
  p.stdout.on("data", (d) => (stdout += d)); p.stderr.on("data", (d) => (stderr += d));
  p.on("close", (status) => ok({ status, stdout, stderr }));
});

try {
  const sim = await rodar(["--simular"]);
  assert.equal(sim.status, 0, sim.stderr + sim.stdout);
  assert.match(sim.stdout, /SIMULAÇÃO/);
  assert.equal((await destino.db.query("select count(*)::int n from auth.users")).rows[0].n, 0, "simulação não grava");

  const r = await rodar([]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  console.log(r.stdout.trim().split("\n").map((l) => "   | " + l).join("\n"));

  const contas = (await destino.db.query("select id, email, encrypted_password from auth.users order by email")).rows;
  const emails = contas.map((c) => c.email);
  assert.deepEqual(emails, ["adm@mafuz.com.br", "corretor.novo@gmail.com", "fernando@mafuz.com.br", "pinho4934@gmail.com"]);
  assert.ok(!emails.includes("admin@whitestone.com") && !emails.includes("cliente@gmail.com"), "contas da White Stone ficam onde estão");
  const senhas = { "adm@mafuz.com.br": "Senha-Ana-1", "fernando@mafuz.com.br": "Senha-Fernando-2", "pinho4934@gmail.com": "Senha-Marcella-3", "corretor.novo@gmail.com": "Senha-Novo-4" };
  for (const c of contas) {
    assert.ok(bcrypt.compareSync(senhas[c.email], c.encrypted_password), `senha de ${c.email} continua valendo`);
    assert.ok(!bcrypt.compareSync("outra", c.encrypted_password));
  }
  assert.equal(contas.find((c) => c.email === "pinho4934@gmail.com").id, ids.marcella, "mesmo id");
  assert.equal((await destino.db.query("select count(*)::int n from auth.identities")).rows[0].n, 4);
  const papeis = (await destino.db.query("select role from public.user_roles order by role")).rows.map((x) => x.role);
  assert.deepEqual(papeis, ["agency", "broker", "broker", "super_admin"], "papéis da MAFUZ, sem papel de outra plataforma");
  const perfil = (await destino.db.query("select full_name, phone from public.profiles where user_id = $1", [ids.marcella])).rows[0];
  assert.deepEqual(perfil, { full_name: "Marcella Pinho", phone: "31989097232" }, "perfil vazio do gatilho foi completado");
  assert.equal((await destino.db.query("select value from public.app_settings where key='mafuz_main_agency_id'")).rows[0].value, AG);
  assert.equal((await origem.db.query("select count(*)::int n from auth.users")).rows[0].n, 6, "origem intacta");

  const de_novo = await rodar([]);
  assert.equal(de_novo.status, 0, de_novo.stderr);
  assert.match(de_novo.stdout, /4 encontradas, 0 novas/, "rodar de novo não duplica");
  console.log("ok - senhas, ids, identidades, papéis e perfis preservados; White Stone fora; idempotente");

  // Sem a senha do banco atual: consulta de exportação (SQL Editor) + importação por arquivo.
  const { readFileSync, writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const sql = readFileSync(new URL("../mafuz-proprio/exportar-contas.sql", import.meta.url), "utf8");
  const exportado = (await origem.db.query(sql)).rows[0].contas_mafuz;
  const arq = join(mkdtempSync(join(tmpdir(), "mafuz-")), "contas-mafuz.json");
  // Como o SQL Editor copia: o JSON da célula, às vezes entre aspas.
  writeFileSync(arq, JSON.stringify(JSON.stringify(exportado)));
  const limpo = await servidor(55434, `
create function public.nova_conta() returns trigger language plpgsql as $$ begin insert into public.profiles(user_id, full_name, phone, email) values (new.id, '', '', new.email) on conflict do nothing; return new; end $$;
create trigger nova_conta after insert on auth.users for each row execute function public.nova_conta();
`);
  try {
    const porArquivo = await new Promise((ok) => {
      const p = spawn(process.execPath, [SCRIPT, "--arquivo", arq], { env: { ...process.env, ORIGEM_DATABASE_URL: "", DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55434/postgres" } });
      let stdout = "", stderr = "";
      p.stdout.on("data", (d) => (stdout += d)); p.stderr.on("data", (d) => (stderr += d));
      p.on("close", (status) => ok({ status, stdout, stderr }));
    });
    assert.equal(porArquivo.status, 0, porArquivo.stderr + porArquivo.stdout);
    const contas2 = (await limpo.db.query("select email, encrypted_password from auth.users order by email")).rows;
    assert.deepEqual(contas2.map((c) => c.email), ["adm@mafuz.com.br", "corretor.novo@gmail.com", "fernando@mafuz.com.br", "pinho4934@gmail.com"]);
    for (const c of contas2) assert.ok(bcrypt.compareSync(senhas[c.email], c.encrypted_password), `senha de ${c.email} (arquivo)`);
    const papeis2 = (await limpo.db.query("select role from public.user_roles order by role")).rows.map((x) => x.role);
    assert.deepEqual(papeis2, ["agency", "broker", "broker", "super_admin"]);
    assert.equal((await limpo.db.query("select full_name from public.profiles where user_id = $1", [ids.marcella])).rows[0].full_name, "Marcella Pinho");
    console.log("ok - exportação pelo SQL Editor + importação por arquivo: mesmas senhas, papéis e perfis");
  } finally {
    await limpo.srv.stop();
  }

  // Senha padrão: importação por arquivo com --senha-padrao --criar-faltantes num destino com a migração real.
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  const SENHA = "Padrao@Teste1";
  const dbP = await PGlite.create({ extensions: { pgcrypto } });
  await dbP.exec(`
create schema auth; create schema vault; create schema extensions;
create role authenticated; create role anon;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function auth.role() returns text language sql stable as $$ select 'service_role'::text $$;
create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text, email_confirmed_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz, deleted_at timestamptz, is_sso_user boolean default false,
  last_sign_in_at timestamptz, confirmation_token text, recovery_token text, email_change_token_new text, email_change text, email_change_token_current text,
  phone_change text, phone_change_token text, reauthentication_token text);
create table auth.identities (id uuid primary key default gen_random_uuid(), provider_id text, user_id uuid references auth.users(id), identity_data jsonb, provider text,
  last_sign_in_at timestamptz, created_at timestamptz default now(), updated_at timestamptz, unique (provider_id, provider));
create table vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('mafuz_senha_padrao', '${SENHA}');
create table public.profiles (user_id uuid primary key, full_name text, phone text, email text);
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid, role text, unique (user_id, role));
create table public.app_settings (key text primary key, value text not null);
insert into public.app_settings values ('mafuz_main_agency_id', '${AG}');
create table public.agency_brokers (id uuid primary key default gen_random_uuid(), agency_user_id uuid, broker_user_id uuid, broker_name text, broker_email text, broker_phone text, creci text, status text default 'active');
insert into public.agency_brokers (agency_user_id, broker_name, broker_email) values ('${AG}', 'Marcella Pinho', 'Pinho4934@gmail.com'), ('${AG}', 'Cátia Mota', 'catiacruzmota@hotmail.com'), ('${AG}', 'Cátia Mota', 'CATIACRUZMOTA@hotmail.com');
create table public.agency_members (id uuid primary key default gen_random_uuid(), agency_user_id uuid, member_user_id uuid, status text default 'active');
create table public.notifications (user_id uuid, title text, message text, type text);
create table public.mafuz_pre_cadastro (email text primary key, nome text, telefone text, creci text, papel text, usado_em timestamptz);
insert into public.mafuz_pre_cadastro (email, nome, papel) values ('raina@mafuz.com.br', 'Raina Souza', 'admin+corretor'), ('fernando@mafuz.com.br', 'Fernando', 'admin');
create table public.papeis_aplicados (uid uuid, email text, papel text);
create function public.has_role(_u uuid, _r text) returns boolean language sql stable as $$ select exists(select 1 from user_roles where user_id=_u and role=_r) $$;
create function public.mafuz_eh_admin(_uid uuid) returns boolean language sql stable as $$ select _uid is not null and (has_role(_uid,'agency') or has_role(_uid,'super_admin')) $$;
create function public.mafuz_main_agency_id() returns uuid language sql stable as $$ select value::uuid from app_settings where key='mafuz_main_agency_id' $$;
create function public.mafuz_pode_administrar() returns boolean language sql stable as $$ select session_user in ('postgres','supabase_admin') $$;
create function public.mafuz_aplicar_papel(_uid uuid, _email text, _nome text, _telefone text, _creci text, _papel text) returns void
  language sql as $$ insert into papeis_aplicados values (_uid, _email, _papel) $$;
`);
  await dbP.exec(readFileSync(new URL("../migrations/20261208120000_mafuz_senha_padrao.sql", import.meta.url), "utf8"));
  const srvP = new PGLiteSocketServer({ db: dbP, port: 55435, host: "127.0.0.1" });
  await srvP.start();
  try {
    const comPadrao = await new Promise((ok) => {
      const p = spawn(process.execPath, [SCRIPT, "--arquivo", arq, "--senha-padrao", "--criar-faltantes"], { env: { ...process.env, ORIGEM_DATABASE_URL: "", DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55435/postgres" } });
      let stdout = "", stderr = "";
      p.stdout.on("data", (d) => (stdout += d)); p.stderr.on("data", (d) => (stderr += d));
      p.on("close", (status) => ok({ status, stdout, stderr }));
    });
    assert.equal(comPadrao.status, 0, comPadrao.stderr + comPadrao.stdout);
    console.log(comPadrao.stdout.trim().split("\n").map((l) => "   | " + l).join("\n"));
    const todas = (await dbP.query("select id, email, encrypted_password, email_confirmed_at, raw_user_meta_data from auth.users order by email")).rows;
    assert.deepEqual(todas.map((c) => c.email), ["adm@mafuz.com.br", "catiacruzmota@hotmail.com", "corretor.novo@gmail.com", "fernando@mafuz.com.br", "pinho4934@gmail.com", "raina@mafuz.com.br"]);
    for (const c of todas) {
      assert.ok(bcrypt.compareSync(SENHA, c.encrypted_password.replace(/^\$2a\$/, "$2b$")), `${c.email} entra com a senha padrão`);
      assert.ok(c.email_confirmed_at, `${c.email} com e-mail confirmado`);
      assert.equal(c.raw_user_meta_data.senha_padrao, true, `${c.email} marcado para criar a própria senha`);
    }
    assert.equal(todas.find((c) => c.email === "pinho4934@gmail.com").id, ids.marcella, "importado mantém o id");
    const aplicados = (await dbP.query("select email, papel from papeis_aplicados order by email")).rows;
    assert.deepEqual(aplicados, [{ email: "catiacruzmota@hotmail.com", papel: "corretor" }, { email: "raina@mafuz.com.br", papel: "admin+corretor" }],
      "só quem não tinha conta é criado; Fernando (importado) recebe o papel no primeiro login");
    assert.equal((await dbP.query("select broker_user_id from agency_brokers where broker_name = 'Marcella Pinho'")).rows[0].broker_user_id, ids.marcella, "corretora ligada ao login");
    assert.equal((await dbP.query("select count(*)::int n from auth.users where email = 'catiacruzmota@hotmail.com'")).rows[0].n, 1, "e-mail repetido na lista vira uma conta só");
    assert.equal((await dbP.query("select count(*)::int n from auth.identities")).rows[0].n, 6);
    console.log("ok - senha padrão: importados e equipe sem login entram com o e-mail e a senha padrão, marcados para trocar");
  } finally {
    await srvP.stop();
  }
} finally {
  await origem.srv.stop();
  await destino.srv.stop();
}
