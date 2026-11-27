// Testa a migração 2.11 (corretor do Imoview + avisos) num Postgres real (PGlite).
// npm run test:banco
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const MIG = process.argv[2] || new URL("../migrations/20261127120000_mafuz_corretor_imoview_e_alertas.sql", import.meta.url);
const db = new PGlite();
const q = async (sql, p) => (await db.query(sql, p)).rows;
const ex = (sql) => db.exec(sql);

await ex(`
create schema auth;
create table auth.ctx (uid uuid, role text);
insert into auth.ctx values (null, null);
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function auth.role() returns text language sql stable as $$ select role from auth.ctx $$;
create role authenticated; create role anon;
create type public.app_role as enum ('agency','super_admin','broker','buyer');
create table public.user_roles (user_id uuid, role app_role, unique (user_id, role));
create function public.has_role(_u uuid, _r app_role) returns boolean language sql stable as $$ select exists(select 1 from user_roles where user_id=_u and role=_r) $$;
create function public.mafuz_eh_admin(_uid uuid) returns boolean language sql stable as $$ select _uid is not null and (has_role(_uid,'agency') or has_role(_uid,'super_admin')) $$;
create table public.app_settings (key text primary key, value text not null, updated_at timestamptz default now());
create function public.mafuz_main_agency_id() returns uuid language sql stable as $$ select value::uuid from app_settings where key='mafuz_main_agency_id' $$;
create table public.agency_brokers (id uuid primary key default gen_random_uuid(), agency_user_id uuid not null, broker_user_id uuid, broker_name text not null, broker_email text not null, status text not null default 'active', updated_at timestamptz default now());
create table public.agency_members (id uuid primary key default gen_random_uuid(), agency_user_id uuid not null, member_user_id uuid, invited_email text not null, status text not null default 'active');
create table public.agency_leads (id uuid primary key default gen_random_uuid(), agency_user_id uuid not null, assigned_broker_id uuid references agency_brokers(id) on delete set null,
  name text not null, email text, phone text not null default '', source text default 'manual', external_source text, external_id text, property_interest text, budget_range text,
  stage text not null default 'new', notes text, created_at timestamptz not null default now(), updated_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null, title text not null, message text not null, type text default 'info', related_entity_type text, related_entity_id uuid, read boolean default false, created_at timestamptz default now());
`);

const AG = "00000000-0000-0000-0000-00000000a001";
const WS = "00000000-0000-0000-0000-00000000b001"; // outra imobiliária (White Stone)
const U = { joao: "00000000-0000-0000-0000-0000000000j1", fernando: "00000000-0000-0000-0000-0000000000f1", marcella: "00000000-0000-0000-0000-0000000000m1", outsider: "00000000-0000-0000-0000-0000000000x1" };
for (const k of Object.keys(U)) U[k] = U[k].replace(/[jfmx]/g, "1");
U.joao = "10000000-0000-0000-0000-000000000001"; U.fernando = "20000000-0000-0000-0000-000000000002"; U.marcella = "30000000-0000-0000-0000-000000000003"; U.outsider = "40000000-0000-0000-0000-000000000004";

await q(`insert into app_settings values ('mafuz_main_agency_id', $1)`, [AG]);
await q(`insert into user_roles values ($1,'agency'),($1,'super_admin'),($2,'agency'),($3,'broker'),($4,'agency'),($4,'super_admin')`, [U.joao, U.fernando, U.marcella, U.outsider]);
await q(`insert into agency_members (agency_user_id, member_user_id, invited_email) values ($1,$2,'sabino@mafuz.com'),($1,$3,'fernando@mafuz.com.br'),($4,$5,'ws@ws.com')`, [AG, U.joao, U.fernando, WS, U.outsider]);
const br = {};
for (const [k, nome, email, uid] of [
  ["marcella", "Marcella Pinho", "pinho4934@gmail.com", U.marcella],
  ["raina", "Raina Souza", "raina@mafuz.com.br", null],
  ["thais", "Thais Rodrigues Freire", "thaisrf1@hotmail.com", null],
  ["ana", "Ana Flávia", "adm@mafuz.com.br", null],
  ["catia", "Cátia Mota", "catiacruzmota@hotmail.com", null],
  ["mariana", "Mariana Alen Vinhal", "marianasvinhal@gmail.com", null],
  ["mariana2", "Mariana Costa", "mcosta@x.com", null],
]) br[k] = (await q(`insert into agency_brokers (agency_user_id, broker_name, broker_email, broker_user_id) values ($1,$2,$3,$4) returning id`, [AG, nome, email, uid]))[0].id;
await q(`insert into agency_brokers (agency_user_id, broker_name, broker_email) values ($1,'Marcella Pinho','outra@ws.com')`, [WS]);

await ex(readFileSync(MIG, "utf8"));

const lead = async (o) => (await q(
  `insert into agency_leads (agency_user_id, name, source, external_source, external_id, external_broker_name, external_broker_email, external_unit, stage, created_at, assigned_broker_id)
   values ($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9,'new'),coalesce($10::timestamptz, now()),$11) returning *`,
  [o.ag || AG, o.name || "Cliente", o.source || "imoview", o.ext === false ? null : "imoview", o.id || String(Math.random()), o.corretor || null, o.email || null, o.unidade || null, o.stage || null, o.created || null, o.assigned || null]))[0];
const notifs = async (id) => q(`select user_id, title, message from notifications where related_entity_id = $1 order by title`, [id]);
let ok = 0;
const caso = async (nome, fn) => { await fn(); ok++; console.log("ok -", nome); };

await caso("nome exato com acento e caixa", async () => {
  const l = await lead({ corretor: "CÁTIA  MOTA" });
  assert.equal(l.assigned_broker_id, br.catia); assert.equal(l.assignment_origin, "imoview");
});
await caso("e-mail do corretor vale mais que o nome", async () => {
  const l = await lead({ corretor: "Fulano", email: "RAINA@mafuz.com.br" });
  assert.equal(l.assigned_broker_id, br.raina);
});
await caso("primeiro nome único", async () => {
  assert.equal((await lead({ corretor: "Raina" })).assigned_broker_id, br.raina);
  assert.equal((await lead({ corretor: "Thais Freire" })).assigned_broker_id, br.thais);
});
await caso("primeiro nome ambíguo não chuta: vai para o rodízio", async () => {
  const l = await lead({ corretor: "Mariana" });
  assert.notEqual(l.assigned_broker_id, br.mariana); assert.notEqual(l.assigned_broker_id, br.mariana2);
  assert.equal(l.assignment_origin, "rodizio");
  assert.ok([br.marcella, br.raina, br.thais, br.ana].includes(l.assigned_broker_id));
});
await caso("nunca liga a corretor de outra imobiliária", async () => {
  const l = await lead({ corretor: "Marcella Pinho" });
  assert.equal(l.assigned_broker_id, br.marcella);
});
await caso("rodízio equilibra a equipe", async () => {
  await q(`delete from agency_leads`);
  const cont = {};
  for (let i = 0; i < 8; i++) { const l = await lead({}); cont[l.assigned_broker_id] = (cont[l.assigned_broker_id] || 0) + 1; }
  assert.deepEqual(Object.keys(cont).sort(), [br.marcella, br.raina, br.thais, br.ana].sort());
  assert.ok(Object.values(cont).every((n) => n === 2), JSON.stringify(cont));
});
await caso("rodízio por unidade", async () => {
  await q(`select mafuz_config_leads('{"padrao":["Marcella"],"alphaville":["catiacruzmota@hotmail.com"]}'::jsonb, null)`);
  assert.equal((await lead({ unidade: "Mafuz imóveis de Luxo - Alphaville" })).assigned_broker_id, br.catia);
  assert.equal((await lead({ unidade: "MAFUZ IMOVEIS DE LUXO" })).assigned_broker_id, br.marcella);
  await q(`select mafuz_config_leads('{"padrao":["Marcella","Raina","Thais","Ana Flávia"]}'::jsonb, null)`);
});
await caso("histórico antigo e fechado não entra no rodízio nem avisa", async () => {
  const a = await lead({ created: "2025-01-10" });
  assert.equal(a.assigned_broker_id, null);
  const b = await lead({ stage: "won" });
  assert.equal(b.assigned_broker_id, null);
  assert.equal((await notifs(a.id)).length, 0);
  assert.equal((await notifs(b.id)).length, 0);
});
await caso("lead novo avisa só a administração da MAFUZ e o corretor", async () => {
  const l = await lead({ name: "Ana Souza", corretor: "Marcella Pinho" });
  const n = await notifs(l.id);
  const quem = n.map((x) => x.user_id).sort();
  assert.deepEqual(quem, [AG, U.joao, U.fernando, U.marcella].sort());
  assert.ok(!quem.includes(U.outsider), "administrador de outra imobiliária não recebe");
  assert.ok(n.find((x) => x.user_id === U.joao).message.includes("Corretor: Marcella Pinho"));
  assert.equal(n.find((x) => x.user_id === U.marcella).title, "Lead para você · Imoview");
});
await caso("lead de outra imobiliária é ignorado", async () => {
  const l = await lead({ ag: WS, corretor: "Marcella Pinho" });
  assert.equal(l.assigned_broker_id, null);
  assert.equal((await notifs(l.id)).length, 0);
});
await caso("troca de corretor no Imoview reatribui; atribuição manual é respeitada", async () => {
  const l = await lead({ corretor: "Raina" });
  const u = (await q(`update agency_leads set external_broker_name='Cátia Mota' where id=$1 returning *`, [l.id]))[0];
  assert.equal(u.assigned_broker_id, br.catia);
  const m = (await q(`update agency_leads set assigned_broker_id=$2 where id=$1 returning *`, [l.id, br.thais]))[0];
  assert.equal(m.assignment_origin, "manual");
  const v = (await q(`update agency_leads set external_broker_name='Raina' where id=$1 returning *`, [l.id]))[0];
  assert.equal(v.assigned_broker_id, br.thais, "manual vale mais que o Imoview");
});
await caso("lead do site sem corretor não entra no rodízio (a Gabi distribui) mas avisa", async () => {
  const l = await lead({ source: "site", ext: false });
  assert.equal(l.assigned_broker_id, null);
  const n = await notifs(l.id);
  assert.equal(n.length, 3);
  assert.ok(n[0].message.includes("Sem corretor"));
  assert.equal(n[0].title, "Novo lead · Site");
});
await caso("vínculo de apelido pela administração reatribui sem encher o sino", async () => {
  await q(`update auth.ctx set uid=$1, role='authenticated'`, [U.joao]);
  const a = await lead({ corretor: "Gerência Vila", created: new Date(Date.now() - 40 * 864e5).toISOString() });
  const b = await lead({ corretor: "Gerência Vila", created: new Date(Date.now() - 40 * 864e5).toISOString() });
  assert.equal(a.assigned_broker_id, null);
  const lista = await q(`select * from mafuz_corretores_imoview()`);
  assert.equal(lista[0].nome_imoview, "Gerência Vila"); assert.equal(lista[0].vinculo, "sem_vinculo");
  const antes = (await q(`select count(*)::int n from notifications`))[0].n;
  const qtd = (await q(`select mafuz_vincular_corretor_imoview('gerencia vila', $1) as n`, [br.marcella]))[0].n;
  assert.equal(qtd, 2);
  const depois = (await q(`select count(*)::int n from notifications`))[0].n;
  assert.equal(depois - antes, 1, "um único aviso resumido para a corretora");
  assert.equal((await q(`select assigned_broker_id from agency_leads where id=$1`, [b.id]))[0].assigned_broker_id, br.marcella);
  assert.equal((await lead({ corretor: "GERENCIA VILA" })).assigned_broker_id, br.marcella);
});
await caso("reprocessar liga os leads abertos que ficaram sem corretor", async () => {
  await q(`update auth.ctx set role='service_role'`);
  const l = await lead({ corretor: "Pessoa Nova", created: new Date(Date.now() - 40 * 864e5).toISOString() });
  assert.equal(l.assigned_broker_id, null);
  await q(`insert into agency_brokers (agency_user_id, broker_name, broker_email) values ($1,'Pessoa Nova','nova@mafuz.com.br')`, [AG]);
  assert.ok((await q(`select mafuz_pode_administrar() as v`))[0].v, "service_role administra");
  const r = (await q(`select mafuz_reprocessar_atribuicao() as r`))[0].r;
  assert.ok(r.pelo_imoview >= 1);
  assert.ok((await q(`select assigned_broker_id from agency_leads where id=$1`, [l.id]))[0].assigned_broker_id);
});
await caso("migração roda de novo sem erro (idempotente)", async () => {
  await ex(readFileSync(MIG, "utf8"));
});
await caso("nota antiga 'Corretor: X' vira o campo novo", async () => {
  const r = await q(`insert into agency_leads (agency_user_id,name,source,external_source,notes,created_at) values ($1,'Velho','imoview','imoview','Funil: Venda · Corretor: Cátia Mota · Unidade: Sede', now() - interval '90 days') returning id`, [AG]);
  await q(`update agency_leads set assigned_broker_id = null, external_broker_name = null where id=$1`, [r[0].id]);
  await ex(readFileSync(MIG, "utf8"));
  const l = (await q(`select * from agency_leads where id=$1`, [r[0].id]))[0];
  assert.equal(l.external_broker_name, "Cátia Mota");
  assert.equal(l.assigned_broker_id, br.catia);
});
// Por último: o PGlite não volta da sessão "authenticator" para "postgres".
await caso("quem não é da administração da MAFUZ não usa as funções (como no Supabase)", async () => {
  await ex(`create function auth.set_ctx(_u uuid, _r text) returns void language sql security definer as $f$ update auth.ctx set uid=_u, role=_r $f$;
    grant execute on function auth.set_ctx(uuid,text) to public;
    create role authenticator login; grant authenticated to authenticator; grant usage on schema auth to authenticated;
    grant select on auth.ctx to authenticated; grant usage on schema public to authenticated;
    set session authorization authenticator; set role authenticated;`);
  const comoSite = async (uid, sql) => { await q(`select auth.set_ctx($1,'authenticated')`, [uid]); return q(sql); };
  for (const uid of [U.outsider, U.marcella]) {
    await assert.rejects(() => comoSite(uid, `select * from mafuz_corretores_imoview()`), /sem_permissao/);
    await assert.rejects(() => comoSite(uid, `select mafuz_vincular_corretor_imoview('x', null, true)`), /sem_permissao/);
    await assert.rejects(() => comoSite(uid, `select mafuz_config_leads(null, false)`), /sem_permissao/);
    await assert.rejects(() => comoSite(uid, `select mafuz_reprocessar_atribuicao()`), /sem_permissao/);
  }
  await assert.rejects(() => comoSite(U.outsider, `select mafuz_resolver_corretor('a', null)`), /permission denied/);
  await assert.rejects(() => comoSite(U.outsider, `select * from mafuz_admins()`), /permission denied/);
  const adm = await comoSite(U.fernando, `select count(*)::int n from mafuz_corretores_imoview()`);
  assert.ok(adm[0].n >= 1, "administração da MAFUZ usa pelo site");
});
console.log(`\n${ok} cenários ok`);
