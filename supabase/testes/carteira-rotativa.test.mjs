// Testa o rodízio que percorre a carteira inteira do Imoview (PGlite).
// npm run test:banco
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = await PGlite.create();
await db.exec(`
  create role anon; create role authenticated;
  create table public.app_settings (key text primary key, value text not null, updated_at timestamptz default now());
  create table public.imoview_sync_logs (id serial primary key, endpoint text, received int, created_at timestamptz default now());
  create table public.chamadas (funcao text, corpo jsonb);
  create function public.mafuz_chamar_funcao(p_funcao text, p_corpo jsonb default '{}') returns bigint language sql as $$ insert into chamadas values (p_funcao, p_corpo) returning 1::bigint $$;
`);
await db.exec(readFileSync(new URL("../migrations/20261127140000_mafuz_carteira_completa_rotativa.sql", import.meta.url), "utf8"));

const rodar = async () => (await db.query(`select mafuz_sync_rotativo() as p`)).rows[0].p;
let ok = 0;
const caso = async (nome, fn) => { await fn(); ok++; console.log("ok -", nome); };

await caso("a sincronização grava o total da carteira", async () => {
  await db.query(`insert into imoview_sync_logs (endpoint, received, total) values ('/Imovel/RetornarImoveisDisponiveis', 300, 2192)`);
  assert.equal((await db.query(`select value from app_settings where key = 'imoview_total_carteira'`)).rows[0].value, "2192");
});
await caso("percorre a carteira inteira e recomeça", async () => {
  const paginas = [];
  for (let i = 0; i < 9; i++) paginas.push(await rodar());
  // 2.192 imóveis = 110 páginas de 20; 15 páginas por volta.
  assert.deepEqual(paginas, [1, 16, 31, 46, 61, 76, 91, 106, 1]);
  const corpo = (await db.query(`select corpo from chamadas order by ctid limit 1`)).rows[0].corpo;
  assert.equal(corpo.limit, 300);
  assert.equal(corpo.start_page, 1);
});
await caso("carteira encolheu: volta ao início sem pular", async () => {
  await db.query(`update app_settings set value = '200' where key = 'imoview_pagina_rotativa'`);
  assert.equal(await rodar(), 1);
});
console.log(`\n${ok} cenários ok`);
