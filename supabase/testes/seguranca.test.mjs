// Camada de segurança (migração 20261208140000) num Postgres real (PGlite).
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const MIG = new URL("../migrations/20261208140000_mafuz_seguranca.sql", import.meta.url);
const VERSOES = readFileSync(new URL("../../src/data/institutional.versoes.ts", import.meta.url), "utf8");
const db = new PGlite();
const q = async (sql, p) => (await db.query(sql, p)).rows;
const ADM = "a0000000-0000-0000-0000-000000000001", U = "a0000000-0000-0000-0000-000000000002";
await db.exec(`
create schema auth; create role authenticated; create role anon; create role service_role;
create table auth.users (id uuid primary key);
insert into auth.users values ('${ADM}'), ('${U}');
create table auth.ctx (uid uuid); insert into auth.ctx values (null);
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function public.mafuz_pode_administrar() returns boolean language sql stable as $$ select (select uid from auth.ctx) = '${ADM}'::uuid $$;
create table public.profiles (user_id uuid primary key, lgpd_consent boolean default false, lgpd_consent_at timestamptz);
insert into profiles (user_id) values ('${U}');
create table public.audit_events (id uuid primary key default gen_random_uuid(), user_id uuid, event_type text not null, metadata jsonb default '{}', created_at timestamptz not null default now());
alter table audit_events enable row level security;
grant insert, select on audit_events to authenticated;
create policy "Authenticated users can insert events" on audit_events for insert with check (auth.uid() = user_id);
`);
await db.exec(readFileSync(MIG, "utf8"));
await db.exec(readFileSync(MIG, "utf8")); // idempotente

let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ok", n); };
const como = (u) => q(`update auth.ctx set uid = $1`, [u]);

await t("limite de taxa: libera até o teto, recusa acima com retry_after; só service_role executa", async () => {
  for (let i = 1; i <= 3; i++) assert.equal((await q(`select check_rate_limit('ip:1.2.3.4:market-ai', 3) r`))[0].r.allowed, true);
  const r = (await q(`select check_rate_limit('ip:1.2.3.4:market-ai', 3) r`))[0].r;
  assert.equal(r.allowed, false); assert.equal(r.reason, "limite_de_taxa"); assert.ok(r.retry_after >= 1);
  assert.equal((await q(`select check_rate_limit('ip:5.6.7.8:market-ai', 3) r`))[0].r.allowed, true, "outro endereço tem contador próprio");
  assert.equal((await q(`select check_rate_limit('', 3) r`))[0].r.allowed, false, "sem chave recusa");
  for (const role of ["anon", "authenticated"]) assert.equal((await q(`select has_function_privilege('${role}', 'public.check_rate_limit(text,integer,integer)', 'execute') v`))[0].v, false);
  assert.equal((await q(`select has_function_privilege('service_role', 'public.check_rate_limit(text,integer,integer)', 'execute') v`))[0].v, true);
});

await t("audit_events: navegador não grava direto; RPC aceita navegação e recusa evento de negócio", async () => {
  assert.equal((await q(`select has_table_privilege('authenticated','public.audit_events','insert') v`))[0].v, false);
  assert.equal((await q(`select count(*)::int n from pg_policies where tablename = 'audit_events' and cmd = 'INSERT'`))[0].n, 0);
  await como(null);
  assert.equal((await q(`select mafuz_registrar_evento('page_view') r`))[0].r, false, "anônimo não grava");
  await como(U);
  assert.equal((await q(`select mafuz_registrar_evento('page_view', '{"page":"/"}') r`))[0].r, true);
  for (const tipo of ["deal_closed", "boost_purchased", "lead_created", "proposal_accepted"]) {
    await assert.rejects(q(`select mafuz_registrar_evento($1)`, [tipo]), /evento_do_servidor/, tipo);
  }
  const [e] = await q(`select user_id, event_type from audit_events`);
  assert.equal(e.user_id, U); assert.equal(e.event_type, "page_view");
});

await t("aceite: versão e hash conferidos; grava uma vez; pendências somem; perfil marcado", async () => {
  const hash = (doc) => VERSOES.match(new RegExp(`${doc}: \{ versao: "([^"]+)", sha256: "([0-9a-f]{64})" \}`)).slice(1);
  const [vt, ht] = hash("termos"), [vp, hp] = hash("privacidade");
  const linhas = await q(`select documento, versao, sha256 from termos_versoes order by documento`);
  assert.deepEqual(linhas, [{ documento: "privacidade", versao: vp, sha256: hp }, { documento: "termos", versao: vt, sha256: ht }], "manifesto do site = banco");
  await como(U);
  assert.equal((await q(`select count(*)::int n from mafuz_aceites_pendentes()`))[0].n, 2);
  await assert.rejects(q(`select registrar_consentimento('termos', $1, $2)`, [vt, "0".repeat(64)]), /nao confere/);
  await assert.rejects(q(`select registrar_consentimento('termos', '1999-01-01', $1)`, [ht]), /desconhecida/);
  await q(`select registrar_consentimento('termos', $1, $2, 'cadastro')`, [vt, ht]);
  await q(`select registrar_consentimento('termos', $1, $2, 'cadastro')`, [vt, ht.toUpperCase()]);
  await q(`select registrar_consentimento('privacidade', $1, $2, 'cadastro')`, [vp, hp]);
  assert.equal((await q(`select count(*)::int n from consentimentos`))[0].n, 2);
  assert.equal((await q(`select count(*)::int n from mafuz_aceites_pendentes()`))[0].n, 0);
  assert.equal((await q(`select lgpd_consent from profiles where user_id = $1`, [U]))[0].lgpd_consent, true);
  assert.equal((await q(`select has_table_privilege('authenticated','public.consentimentos','insert') v`))[0].v, false);
  await como(null);
  await assert.rejects(q(`select registrar_consentimento('termos', $1, $2)`, [vt, ht]), /exige conta/);
});

await t("painel: contas sem aceite, só para a administração", async () => {
  await como(U);
  await assert.rejects(q(`select mafuz_contas_sem_aceite()`), /sem_permissao/);
  await como(ADM);
  const r = (await q(`select mafuz_contas_sem_aceite() r`))[0].r;
  assert.equal(r.contas, 2); assert.equal(r.sem_aceite, 1);
});

console.log(`seguranca: ${ok} grupos de testes passaram`);
