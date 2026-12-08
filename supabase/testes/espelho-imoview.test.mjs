// Testa o espelho do Imoview (atendimentos + agenda) num Postgres real (PGlite).
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const MIG = new URL("../migrations/20261208130000_mafuz_espelho_imoview.sql", import.meta.url);
const db = new PGlite();
const q = async (sql, p) => (await db.query(sql, p)).rows;
const ADM = "a0000000-0000-0000-0000-000000000001", COR = "a0000000-0000-0000-0000-000000000002", OUT = "a0000000-0000-0000-0000-000000000003";
await db.exec(`
create schema auth; create role authenticated; create role anon;
create table auth.ctx (uid uuid); insert into auth.ctx values (null);
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function public.mafuz_pode_administrar() returns boolean language sql stable as $$ select (select uid from auth.ctx) = '${ADM}'::uuid $$;
create table public.agency_brokers (id uuid primary key default gen_random_uuid(), broker_user_id uuid);
create table public.agency_leads (id uuid primary key default gen_random_uuid(), name text, assigned_broker_id uuid references agency_brokers(id));
`);
await db.exec(readFileSync(MIG, "utf8"));
await db.exec(readFileSync(MIG, "utf8")); // idempotente
const MIG2 = new URL("../migrations/20261208131000_mafuz_espelho_etapa.sql", import.meta.url);
await db.exec(readFileSync(MIG2, "utf8"));
await db.exec(readFileSync(MIG2, "utf8"));

const [b] = await q(`insert into agency_brokers (broker_user_id) values ($1) returning id`, [COR]);
const [l1] = await q(`insert into agency_leads (name, assigned_broker_id) values ('Cliente A', $1) returning id`, [b.id]);
const [l2] = await q(`insert into agency_leads (name) values ('Cliente B') returning id`);
const dados = (codigo, extra = {}) => JSON.stringify({ codigo, lead: { nome: "X", rendamensal: "30000", valorfgts: "90000", valorentrada: "500000", datanascimento: "01/01/1980", email: "x@x.com" }, perfil: { numeroquarto: 4 }, interacoes: [{ descricao: "Ligou" }], ...extra });
const ins = (codigo, lead, sit, corretor, entrada, interacao, resposta, extra) => q(
  `insert into imoview_atendimentos (codigo, lead_id, finalidade, funil, situacao, midia, termometro, corretor, lead_qualificado, entrada_em, ultima_interacao_em, primeira_resposta_em, dados)
   values ($1,$2,'Venda','Inbound (passivo)',$3,'Instagram','Quente',$4,$5,$6,$7,$8,$9)`,
  [codigo, lead, sit, corretor, codigo % 2 === 0, entrada, interacao, resposta, dados(codigo, extra)]);
const dia = (n) => new Date(Date.now() - n * 864e5).toISOString();
await ins(1, l1.id, "Em atendimento", "Marcella Pinho", dia(20), dia(10), dia(19.9));
await ins(2, l2.id, "Negócio realizado", "Raina", dia(40), dia(1), dia(39.5));
await ins(3, null, "Descartado", "", dia(400), null, null);
await q(`insert into imoview_atividades (codigo, inicio_em, tipo, atendimento_codigo, dados) values (10, now(), 'Visita', 1, '{"titulo":"Visita apto"}'), (11, now(), 'Ligação', 2, '{}')`);

let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ok", n); };
const como = (u) => q(`update auth.ctx set uid = $1`, [u]);

await t("só a administração lê as tabelas; navegador não grava", async () => {
  for (const tab of ["imoview_atendimentos", "imoview_atividades"]) {
    for (const p of ["insert", "update", "delete"]) assert.equal((await q(`select has_table_privilege('authenticated','public.${tab}','${p}') v`))[0].v, false);
  }
});

await t("corretor vê o atendimento do próprio lead, sem renda/FGTS/entrada", async () => {
  await como(COR);
  const r = (await q(`select mafuz_atendimento_do_lead($1) r`, [l1.id]))[0].r;
  assert.equal(r.atendimento.codigo, 1);
  assert.equal(r.atendimento.lead.email, "x@x.com");
  for (const k of ["rendamensal", "valorfgts", "valorentrada", "datanascimento"]) assert.ok(!(k in r.atendimento.lead), k);
  assert.equal(r.agenda.length, 1);
  assert.equal(r.agenda[0].titulo, "Visita apto");
  await assert.rejects(q(`select mafuz_atendimento_do_lead($1)`, [l2.id]), /sem_permissao/);
  await como(OUT);
  await assert.rejects(q(`select mafuz_atendimento_do_lead($1)`, [l1.id]), /sem_permissao/);
});

await t("administração vê tudo, inclusive o financeiro", async () => {
  await como(ADM);
  const r = (await q(`select mafuz_atendimento_do_lead($1) r`, [l2.id]))[0].r;
  assert.equal(r.atendimento.lead.rendamensal, "30000");
  assert.equal((await q(`select mafuz_atendimento_do_lead(gen_random_uuid()) r`))[0].r, null);
});

await t("painel de atendimentos: totais, funil, mídia, corretores e parados", async () => {
  await como(COR);
  await assert.rejects(q(`select mafuz_painel_atendimentos()`), /sem_permissao/);
  await como(ADM);
  const p = (await q(`select mafuz_painel_atendimentos() p`))[0].p;
  assert.equal(p.total, 3);
  assert.equal(p.em_atendimento, 1);
  assert.equal(p.negocios, 1);
  assert.equal(p.descartados, 1);
  assert.equal(p.qualificados, 1);
  assert.equal(p.sem_interacao_7d, 1, "Marcella sem interação há 10 dias");
  assert.ok(p.horas_primeira_resposta > 0);
  assert.deepEqual(p.por.midia, [{ nome: "Instagram", n: 3 }]);
  const sem = p.corretores.find((c) => c.nome === "Sem corretor");
  assert.equal(sem.total, 1);
  assert.equal(p.corretores.find((c) => c.nome === "Marcella Pinho").parados_7d, 1);
  const ult30 = (await q(`select mafuz_painel_atendimentos(current_date - 30, current_date) p`))[0].p;
  assert.equal(ult30.total, 1, "filtro de período");
  assert.equal((await q(`select mafuz_painel_atendimentos(null, null, 'aluguel') p`))[0].p.total, 0, "filtro de finalidade");
});

await t("etapa calculada: negócio > proposta > visita > descartado > atendimento", async () => {
  await ins(4, null, "Em atendimento", "X", dia(5), dia(1), null, { imoveisvisita: [{ codigo: 9 }], imoveisproposta: {} });
  await ins(5, null, "Em atendimento", "X", dia(5), dia(1), null, { imoveisvisita: [{ codigo: 9 }], imoveisproposta: [{ codigo: 9 }] });
  const e = Object.fromEntries((await q(`select codigo, etapa from imoview_atendimentos`)).map((r) => [r.codigo, r.etapa]));
  assert.deepEqual(e, { 1: "Atendimento", 2: "Negócio", 3: "Descartado", 4: "Visita", 5: "Proposta" });
});

console.log(`espelho-imoview: ${ok} grupos de testes passaram`);
