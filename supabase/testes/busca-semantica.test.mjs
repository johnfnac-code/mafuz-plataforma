// Testa a migração da busca semântica (pgvector) num Postgres real (PGlite).
// npm run test:banco
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const MIG = new URL("../migrations/20261127130000_mafuz_busca_semantica.sql", import.meta.url);
const db = await PGlite.create({ extensions: { vector } });
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create table public.properties (id uuid primary key default gen_random_uuid(), status text not null default 'published', title text);
`);
await db.exec(readFileSync(MIG, "utf8"));

const vetor = (seed) => `[${Array.from({ length: 256 }, (_, i) => Math.sin(seed * (i + 1)).toFixed(5)).join(",")}]`;
const ids = [];
for (const [k, status] of [[1, "published"], [2, "published"], [3, "draft"], [4, "published"]]) {
  const { rows } = await db.query(`insert into properties (status, title) values ($1, $2) returning id`, [status, `Imóvel ${k}`]);
  ids.push(rows[0].id);
  await db.query(`insert into property_search_index (property_id, conteudo, conteudo_hash, embedding) values ($1, $2, $3, $4)`, [rows[0].id, `texto ${k}`, `h${k}`, vetor(k)]);
}

let ok = 0;
const caso = async (nome, fn) => { await fn(); ok++; console.log("ok -", nome); };

await caso("o mais parecido vem primeiro", async () => {
  const { rows } = await db.query(`select * from mafuz_busca_semantica($1, 10)`, [vetor(2)]);
  assert.equal(rows[0].property_id, ids[1]);
  assert.ok(rows[0].similaridade > 0.99);
  assert.ok(rows[0].similaridade >= rows[1].similaridade);
});
await caso("imóvel que não está publicado não aparece", async () => {
  const { rows } = await db.query(`select * from mafuz_busca_semantica($1, 10)`, [vetor(3)]);
  assert.ok(!rows.some((r) => r.property_id === ids[2]));
  assert.equal(rows.length, 3);
});
await caso("o limite é respeitado e tem teto", async () => {
  assert.equal((await db.query(`select * from mafuz_busca_semantica($1, 1)`, [vetor(1)])).rows.length, 1);
  assert.equal((await db.query(`select * from mafuz_busca_semantica($1, 99999)`, [vetor(1)])).rows.length, 3);
});
await caso("situação do índice conta publicados e indexados", async () => {
  const s = (await db.query(`select mafuz_busca_semantica_status() as s`)).rows[0].s;
  assert.equal(s.publicados, 3);
  assert.equal(s.indexados, 3);
});
await caso("apagar o imóvel apaga o vetor", async () => {
  await db.query(`delete from properties where id = $1`, [ids[3]]);
  assert.equal((await db.query(`select count(*)::int n from property_search_index where property_id = $1`, [ids[3]])).rows[0].n, 0);
});
await caso("migração roda de novo sem erro", async () => {
  await db.exec(readFileSync(MIG, "utf8"));
});
console.log(`\n${ok} cenários ok`);
