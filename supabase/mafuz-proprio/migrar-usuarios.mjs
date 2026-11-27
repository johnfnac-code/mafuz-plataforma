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
 * Quem entra: os e-mails da equipe MAFUZ (pré-cadastro + extração de 17/11) e os que você passar a mais.
 * Só esses: as contas da White Stone ficam onde estão. No projeto atual o script apenas LÊ.
 * Rode antes do importador de dados (importar-banco-white-stone.mjs). Pode rodar de novo: quem já existe é pulado.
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
const DESTINO = process.env.DATABASE_URL || "";

if (!ORIGEM || !DESTINO) { console.error("Defina ORIGEM_DATABASE_URL (projeto atual) e DATABASE_URL (projeto novo)."); process.exit(1); }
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
const origem = new pg.Client({ connectionString: ORIGEM, ssl: ssl(ORIGEM) });
const destino = new pg.Client({ connectionString: DESTINO, ssl: ssl(DESTINO) });
await origem.connect();
await destino.connect();
await origem.query("set default_transaction_read_only = on"); // garantia: nada é escrito no projeto atual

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

try {
  const usuarios = (await origem.query("select * from auth.users where lower(email) = any($1) and deleted_at is null", [emails])).rows;
  const ids = usuarios.map((u) => u.id);
  const identidades = ids.length ? (await origem.query("select * from auth.identities where user_id = any($1)", [ids])).rows : [];

  await destino.query("begin");
  const nU = await copiar("users", usuarios);
  const nI = await copiar("identities", identidades);
  await destino.query(SIMULAR ? "rollback" : "commit");

  const achados = new Set(usuarios.map((u) => String(u.email).toLowerCase()));
  console.log(SIMULAR ? "\nSIMULAÇÃO (nada gravado):" : "\nContas levadas para o projeto novo:");
  console.log(`  contas: ${usuarios.length} encontradas, ${nU} novas · identidades de login: ${identidades.length} encontradas, ${nI} novas`);
  for (const u of usuarios) console.log(`  · ${u.email}`);
  const faltam = emails.filter((e) => !achados.has(e));
  if (faltam.length) console.log(`\nSem conta no projeto atual (ainda não se cadastraram): ${faltam.join(", ")}`);
  console.log("\nAs senhas continuam as mesmas. No primeiro login, o site religa o papel de cada pessoa (corretor, administrador ou ambos).");
} catch (e) {
  await destino.query("rollback").catch(() => {});
  console.error("\nNada foi gravado. Erro:", e.message);
  process.exitCode = 1;
} finally {
  await origem.end();
  await destino.end();
}
