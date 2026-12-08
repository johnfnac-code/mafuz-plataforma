// Testa a migração da senha padrão da equipe num Postgres real (PGlite + pgcrypto).
// npm run test:banco
// A senha usada aqui é só de teste: a verdadeira mora no cofre (Vault) do Supabase.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import assert from "node:assert/strict";

const MIG = process.argv[2] || new URL("../migrations/20261208120000_mafuz_senha_padrao.sql", import.meta.url);
const SENHA = "Padrao@Teste1";
const db = new PGlite({ extensions: { pgcrypto } });
const q = async (sql, p) => (await db.query(sql, p)).rows;
const ex = (sql) => db.exec(sql);

const AG = "a0000000-0000-0000-0000-000000000001";
const ADM = "a0000000-0000-0000-0000-000000000002";
const CORR = "a0000000-0000-0000-0000-000000000003";
const FORA = "a0000000-0000-0000-0000-000000000004";

await ex(`
create schema auth; create schema vault; create schema extensions;
create role authenticated; create role anon;
create table auth.ctx (uid uuid, role text); insert into auth.ctx values (null, null);
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function auth.role() returns text language sql stable as $$ select role from auth.ctx $$;
create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text, email_confirmed_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz, last_sign_in_at timestamptz,
  confirmation_token text, recovery_token text, email_change_token_new text, email_change text, email_change_token_current text,
  phone_change text, phone_change_token text, reauthentication_token text);
create unique index on auth.users (lower(email)) where deleted_at is null;
create table auth.identities (id uuid primary key, user_id uuid references auth.users(id), provider_id text, provider text, identity_data jsonb,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz, unique (provider_id, provider));
create table vault.decrypted_secrets (name text, decrypted_secret text);
create type public.app_role as enum ('agency','super_admin','broker','buyer');
create table public.user_roles (user_id uuid, role app_role, unique (user_id, role));
create function public.has_role(_u uuid, _r app_role) returns boolean language sql stable as $$ select exists(select 1 from user_roles where user_id=_u and role=_r) $$;
create function public.mafuz_eh_admin(_uid uuid) returns boolean language sql stable as $$ select _uid is not null and (has_role(_uid,'agency') or has_role(_uid,'super_admin')) $$;
create table public.app_settings (key text primary key, value text not null);
create function public.mafuz_main_agency_id() returns uuid language sql stable as $$ select value::uuid from app_settings where key='mafuz_main_agency_id' $$;
create table public.agency_members (agency_user_id uuid, member_user_id uuid, status text default 'active');
create table public.agency_brokers (agency_user_id uuid, broker_user_id uuid, status text default 'active');
create function public.mafuz_admins() returns table (uid uuid) language sql stable as $$
  select mafuz_main_agency_id() union select member_user_id from agency_members
   where agency_user_id = mafuz_main_agency_id() and status='active' and mafuz_eh_admin(member_user_id) $$;
-- Sem o atalho de session_user (no PGlite a sessão é sempre postgres): só o papel de serviço ou um admin da MAFUZ.
create function public.mafuz_pode_administrar() returns boolean language sql stable as $$
  select coalesce(auth.role(),'') = 'service_role' or (auth.uid() is not null and auth.uid() in (select uid from mafuz_admins())) $$;
create table public.profiles (user_id uuid primary key, full_name text);
create table public.notifications (user_id uuid, title text, message text, type text);
create table public.mafuz_pre_cadastro (email text primary key, nome text, telefone text, creci text, papel text, usado_em timestamptz);
create table public.papeis_aplicados (uid uuid, email text, papel text);
create function public.mafuz_aplicar_papel(_uid uuid, _email text, _nome text, _telefone text, _creci text, _papel text) returns void
  language sql as $$ insert into papeis_aplicados values (_uid, _email, _papel) $$;
`);

const conta = (id, email, senha, meta = {}) =>
  q(`insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ($1,$2,$3,now(),$4)`,
    [id, email, senha ? bcrypt.hashSync(senha, 10) : null, JSON.stringify(meta)]);
await q(`insert into app_settings values ('mafuz_main_agency_id', $1)`, [AG]);
await conta(AG, "dona@mafuz.com", "Antiga-1");
await conta(ADM, "fernando@mafuz.com.br", "Antiga-2");
await conta(CORR, "corretora@gmail.com", "Antiga-3");
await conta(FORA, "cliente@gmail.com", "Antiga-4");
await q(`insert into user_roles values ($1,'agency'),($2,'agency'),($2,'super_admin'),($3,'broker'),($4,'buyer')`, [AG, ADM, CORR, FORA]);
await q(`insert into agency_members values ($1,$2,'active')`, [AG, ADM]);
await q(`insert into agency_brokers values ($1,$2,'active')`, [AG, CORR]);
await q(`insert into mafuz_pre_cadastro values ('raina@mafuz.com.br','Raina Souza','31999990000',null,'admin+corretor',null)`);
await q(`insert into profiles values ($1,'Fernando')`, [ADM]);

await ex(readFileSync(MIG, "utf8"));

const como = (uid, role = "authenticated") => q(`update auth.ctx set uid = $1, role = $2`, [uid, role]);
const falha = async (fn, codigo) => {
  await assert.rejects(fn, (e) => (assert.match(String(e.message), new RegExp(codigo)), true));
};
const usuario = async (id) => (await q(`select * from auth.users where id = $1`, [id]))[0];
const confere = (hash, senha) => bcrypt.compareSync(senha, hash.replace(/^\$2a\$/, "$2b$"));
let ok = 0;
const t = async (nome, fn) => { await fn(); ok++; console.log(`  ok ${nome}`); };

await t("sem senha no cofre: criar conta recusa, troca de senha não quebra", async () => {
  await como(null, "service_role");
  await falha(() => q(`select mafuz_criar_conta_senha_padrao('x@mafuz.com.br')`), "senha_padrao_nao_configurada");
  await q(`update auth.users set encrypted_password = $2 where id = $1`, [CORR, bcrypt.hashSync("Outra-9", 10)]);
  assert.equal((await usuario(CORR)).raw_user_meta_data.senha_padrao, false);
});

await q(`insert into vault.decrypted_secrets values ('mafuz_senha_padrao', $1)`, [SENHA]);

await t("o navegador não lê a senha nem o hash", async () => {
  for (const f of ["mafuz_senha_padrao_do_cofre()", "mafuz_hash_senha_padrao()", "mafuz_aplicar_senha_padrao(uuid[])", "mafuz_criar_conta_senha_padrao(text,text)"]) {
    for (const r of ["authenticated", "anon"]) assert.equal((await q(`select has_function_privilege('${r}', 'public.${f}', 'execute') p`))[0].p, false, `${r} executa ${f}`);
  }
  for (const f of ["mafuz_acesso_senha_padrao(uuid,text)", "mafuz_pessoas_senha_padrao()"]) {
    assert.equal((await q(`select has_function_privilege('anon', 'public.${f}', 'execute') p`))[0].p, false);
    assert.equal((await q(`select has_function_privilege('authenticated', 'public.${f}', 'execute') p`))[0].p, true);
  }
});

await t("importação aplica a senha padrão em lote (hash bcrypt que o login confere)", async () => {
  await como(null, "service_role");
  assert.equal((await q(`select mafuz_aplicar_senha_padrao($1::uuid[]) n`, [[AG, ADM, CORR]]))[0].n, 3);
  for (const id of [AG, ADM, CORR]) {
    const u = await usuario(id);
    assert.ok(confere(u.encrypted_password, SENHA));
    assert.ok(!confere(u.encrypted_password, "Antiga-2"));
    assert.equal(u.raw_user_meta_data.senha_padrao, true);
  }
  assert.ok(confere((await usuario(FORA)).encrypted_password, "Antiga-4"), "conta de fora fica como está");
});

await t("quem cria a própria senha perde a marca; voltar à padrão recoloca", async () => {
  await q(`update auth.users set encrypted_password = $2 where id = $1`, [CORR, bcrypt.hashSync("Minha-Senha-7", 10)]);
  assert.equal((await usuario(CORR)).raw_user_meta_data.senha_padrao, false);
  await q(`update auth.users set encrypted_password = $2 where id = $1`, [CORR, bcrypt.hashSync(SENHA, 10)]);
  assert.equal((await usuario(CORR)).raw_user_meta_data.senha_padrao, true, "escolher a própria padrão continua marcado");
  await q(`update auth.users set encrypted_password = 'lixo' where id = $1`, [CORR]);
  assert.equal((await usuario(CORR)).raw_user_meta_data.senha_padrao, false);
  await q(`update auth.users set raw_user_meta_data = raw_user_meta_data || '{"x":1}' where id = $1`, [CORR]);
  assert.equal((await usuario(CORR)).raw_user_meta_data.senha_padrao, false, "mudar outro campo não mexe na marca");
});

await t("aba Pessoas: só administrador da MAFUZ volta alguém para a senha padrão", async () => {
  await como(CORR);
  await falha(() => q(`select mafuz_acesso_senha_padrao($1)`, [ADM]), "sem_permissao");
  await como(FORA);
  await falha(() => q(`select mafuz_pessoas_senha_padrao()`), "sem_permissao");
  await como(ADM);
  await falha(() => q(`select mafuz_acesso_senha_padrao($1)`, [FORA]), "nao_e_da_equipe");
  assert.equal((await q(`select mafuz_acesso_senha_padrao($1) id`, [CORR]))[0].id, CORR);
  const u = await usuario(CORR);
  assert.ok(confere(u.encrypted_password, SENHA));
  assert.equal(u.raw_user_meta_data.senha_padrao, true);
  const [n] = await q(`select * from notifications where user_id = $1`, [CORR]);
  assert.match(n.title, /senha padrão/);
  assert.match(n.message, /^Fernando redefiniu/);
});

await t("convidado do pré-cadastro ganha conta pronta, com e-mail confirmado e o papel aplicado", async () => {
  await como(ADM);
  await falha(() => q(`select mafuz_acesso_senha_padrao(null, 'estranho@gmail.com')`), "nao_e_da_equipe");
  const id = (await q(`select mafuz_acesso_senha_padrao(null, ' Raina@MAFUZ.com.br ') id`))[0].id;
  const u = await usuario(id);
  assert.equal(u.email, "raina@mafuz.com.br");
  assert.ok(u.email_confirmed_at);
  assert.equal(u.aud, "authenticated");
  assert.equal(u.recovery_token, "", "campos de texto do login nunca nulos");
  assert.deepEqual(u.raw_app_meta_data, { provider: "email", providers: ["email"] });
  assert.equal(u.raw_user_meta_data.full_name, "Raina Souza");
  assert.equal(u.raw_user_meta_data.senha_padrao, true);
  assert.ok(confere(u.encrypted_password, SENHA));
  const [i] = await q(`select * from auth.identities where user_id = $1`, [id]);
  assert.equal(i.provider, "email");
  assert.equal(i.provider_id, id);
  assert.equal(i.identity_data.email, "raina@mafuz.com.br");
  assert.deepEqual(await q(`select papel from papeis_aplicados where uid = $1`, [id]), [{ papel: "admin+corretor" }]);
  assert.ok((await q(`select usado_em from mafuz_pre_cadastro`))[0].usado_em);
  // De novo: não duplica a conta.
  await como(null, "service_role");
  assert.equal((await q(`select mafuz_criar_conta_senha_padrao('raina@mafuz.com.br') id`))[0].id, id);
  assert.equal((await q(`select count(*)::int n from auth.users where email = 'raina@mafuz.com.br'`))[0].n, 1);
  await falha(() => q(`select mafuz_criar_conta_senha_padrao('sem-arroba')`), "email_invalido");
});

await t("lista de quem ainda está com a senha padrão (só equipe)", async () => {
  await como(null, "service_role");
  await q(`update auth.users set encrypted_password = $2 where id = $1`, [ADM, bcrypt.hashSync("Fernando-Nova-1", 10)]);
  await q(`update auth.users set raw_user_meta_data = raw_user_meta_data || '{"senha_padrao": true}' where id = $1`, [FORA]);
  await como(ADM);
  const ids = (await q(`select * from mafuz_pessoas_senha_padrao() x`)).map((r) => r.x);
  assert.ok(ids.includes(AG) && ids.includes(CORR));
  assert.ok(!ids.includes(ADM), "quem trocou a senha sai da lista");
  assert.ok(!ids.includes(FORA), "conta de fora da equipe nunca aparece");
});

console.log(`senha-padrao: ${ok} grupos de testes passaram`);
