#!/usr/bin/env node
/**
 * MAFUZ · importa para o banco próprio os dados da MAFUZ que estavam no projeto da White Stone.
 *
 *   DATABASE_URL="postgresql://postgres:<senha>@db.<ref>.supabase.co:5432/postgres" \
 *   node supabase/mafuz-proprio/importar-banco-white-stone.mjs [pasta-dos-dados] [--simular]
 *
 * Pasta padrão: supabase/mafuz-proprio/dados-white-stone (gerada a partir da extração de 17/11/2026).
 * Essa pasta tem dados pessoais (leads, visitas, equipe) e fica FORA do git (.gitignore).
 *
 * Ordem certa: rode DEPOIS do publicar.sh e das contas da equipe, e ANTES da primeira carga do Imoview
 * (configurar.mjs). Assim os imóveis entram com os mesmos ids de hoje (links da Gabi e do site continuam
 * valendo) e a carga do Imoview só atualiza preço, fotos e endereço, sem duplicar.
 *
 * O que faz:
 *  - imóveis, fotos, histórico de acessos, leads, visitas, anúncio pendente, e links de corretor;
 *  - troca o dono antigo (a agência na White Stone) pela agência nova (app_settings.mafuz_main_agency_id);
 *  - religa cada pessoa pelo e-mail às contas novas; quem ainda não tem conta fica sem vínculo (nada quebra);
 *  - nunca apaga nem sobrescreve: linhas que já existem são puladas (pode rodar de novo sem risco);
 *  - não traz contas, senhas, notas WSI/score perfis de bairro (o site da MAFUZ não usa) nem o CNPJ e o CRECI-J de teste que estavam no cadastro antigo.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const aqui = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const SIMULAR = args.includes("--simular");
const PASTA = args.find((a) => !a.startsWith("--")) || join(aqui, "dados-white-stone");
const URL = process.env.DATABASE_URL || "";

if (!URL) { console.error("Defina DATABASE_URL (Supabase › Project Settings › Database › Connection string, modo Session)."); process.exit(1); }
if (URL.includes("gdkzyhvqyqucnbwtsryg")) { console.error("PARE: esse é o projeto da White Stone. Use o projeto novo da MAFUZ."); process.exit(1); }
if (!existsSync(join(PASTA, "_indice.json"))) { console.error(`Não achei os dados em ${PASTA}.`); process.exit(1); }

const ler = (t) => JSON.parse(readFileSync(join(PASTA, `${t}.json`), "utf8"));
const indice = ler("_indice");
const LOTE = 1000;

const cliente = new pg.Client({ connectionString: URL, ssl: /localhost|127\.0\.0\.1|\/var\/|\/tmp\//.test(URL) ? false : { rejectUnauthorized: false } });
await cliente.connect();
const q = (sql, p) => cliente.query(sql, p);

/* ---------- quem é quem no banco novo ---------- */
const agenciaNova = (await q("select value from public.app_settings where key = 'mafuz_main_agency_id'")).rows[0]?.value;
if (!agenciaNova) {
  console.error("Falta app_settings.mafuz_main_agency_id no banco novo (o id da conta da agência, ex.: adm@mafuz.com.br).");
  console.error("Crie as contas da equipe primeiro (criar-conta-equipe.mjs) e grave esse id.");
  process.exit(1);
}
const contas = new Map((await q("select id, lower(email) as email from auth.users")).rows.map((r) => [r.email, r.id]));
const MAPA = new Map([[indice.agencia_antiga, agenciaNova]]);
for (const [idAntigo, email] of Object.entries(indice.usuarios)) if (!MAPA.has(idAntigo) && contas.has(email)) MAPA.set(idAntigo, contas.get(email));
const novo = (id) => (id == null ? null : MAPA.get(id) ?? null);

/* ---------- inserção genérica, só colunas que existem nos dois lados ---------- */
async function colunas(tabela) {
  const r = await q("select column_name from information_schema.columns where table_schema='public' and table_name=$1 and is_generated <> 'ALWAYS'", [tabela]);
  return new Set(r.rows.map((x) => x.column_name));
}
const relatorio = [];
async function inserir(tabela, linhas, conflito = "do nothing") {
  if (!linhas.length) { relatorio.push([tabela, 0, 0]); return; }
  const cols = [...(await colunas(tabela))].filter((c) => c in linhas[0]);
  if (!cols.length) { relatorio.push([`${tabela} (não existe aqui)`, linhas.length, 0]); return; }
  const lista = cols.map((c) => `"${c}"`).join(", ");
  let novas = 0;
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE).map((l) => Object.fromEntries(cols.map((c) => [c, l[c] ?? null])));
    const r = await q(
      `/* ${tabela} */ insert into public.${tabela} (${lista}) overriding system value select ${lista} from jsonb_populate_recordset(null::public.${tabela}, $1::jsonb) on conflict ${conflito}`,
      [JSON.stringify(lote)],
    ).catch((e) => { throw new Error(`${tabela}: ${e.message}`); });
    novas += r.rowCount;
  }
  relatorio.push([tabela, linhas.length, novas]);
}

try {
  await q("begin");

  /* imóveis: mesmos ids; o dono vira a agência nova; corretor de captação religado pelo e-mail */
  const imoveis = ler("properties").map((p) => ({ ...p, user_id: agenciaNova, listing_broker_id: novo(p.listing_broker_id) }));
  await inserir("properties", imoveis);
  const idsImoveis = new Set((await q("select id::text from public.properties")).rows.map((r) => r.id));
  const temImovel = (r) => r.property_id == null || idsImoveis.has(r.property_id);

  await inserir("property_images", ler("property_images").filter(temImovel).map((f) => ({ ...f, user_id: agenciaNova })));

  /* histórico de acessos: visitantes anônimos continuam anônimos; contas antigas sem par viram anônimas */
  await inserir("property_access_events", ler("property_access_events").filter(temImovel).map((e) => ({ ...e, user_id: novo(e.user_id) })));
  await inserir("global_property_stats", ler("global_property_stats").filter(temImovel), "(property_id) do nothing");
  await inserir("user_property_stats", ler("user_property_stats").filter(temImovel).map((s) => ({ ...s, user_id: novo(s.user_id) })).filter((s) => s.user_id));

  /* operação */
  await inserir("agency_leads", ler("agency_leads").filter(temImovel).map((l) => ({
    ...l, agency_user_id: agenciaNova, assigned_broker_id: novo(l.assigned_broker_id), vitrine_broker_user_id: novo(l.vitrine_broker_user_id),
  })));
  await inserir("appointments", ler("appointments").filter(temImovel).map((a) => ({
    ...a, broker_id: novo(a.broker_id) ?? agenciaNova, seller_id: novo(a.seller_id) ?? agenciaNova, buyer_id: novo(a.buyer_id) ?? agenciaNova, // comprador sem conta nova: a visita fica com a agência (nome e telefone seguem na linha)
  })));
  await inserir("pending_listings", ler("pending_listings").map((p) => ({ ...p, agency_user_id: agenciaNova, reviewed_by: novo(p.reviewed_by), approved_property_id: idsImoveis.has(p.approved_property_id) ? p.approved_property_id : null })));
  await inserir("broker_referral_links", ler("broker_referral_links").filter(temImovel).map((l) => ({ ...l, broker_user_id: novo(l.broker_user_id) })).filter((l) => l.broker_user_id));

  /* imóveis com dono antigo ou sem par: confere que nada ficou apontando para a White Stone */
  const orfaos = (await q("select count(*)::int as n from public.properties where user_id::text = $1", [indice.agencia_antiga])).rows[0].n;
  if (orfaos) throw new Error(`${orfaos} imóveis ainda apontam para a agência antiga.`);

  await q(SIMULAR ? "rollback" : "commit");
} catch (e) {
  await q("rollback");
  console.error("\nNada foi gravado. Erro:", e.message);
  await cliente.end();
  process.exit(1);
}

console.log(SIMULAR ? "\nSIMULAÇÃO (nada gravado):" : "\nImportação concluída:");
console.log("  tabela                     lidas   novas");
for (const [t, lidas, novas] of relatorio) console.log(`  ${t.padEnd(26)} ${String(lidas).padStart(6)}  ${String(novas).padStart(6)}`);
const semConta = Object.entries(indice.usuarios).filter(([id]) => !MAPA.has(id)).map(([, e]) => e);
if (semConta.length) console.log(`\nPessoas da White Stone ainda sem conta no banco novo (vínculos ficaram vazios): ${semConta.join(", ")}`);
console.log("\nPróximo passo: node supabase/mafuz-proprio/configurar.mjs (a carga do Imoview completa endereços e preços).");
await cliente.end();
