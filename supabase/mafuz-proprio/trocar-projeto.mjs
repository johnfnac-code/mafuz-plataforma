#!/usr/bin/env node
/**
 * MAFUZ · aponta o site para o projeto Supabase próprio.
 *
 *   NOVO_SUPABASE_URL=https://<ref>.supabase.co NOVO_ANON_KEY=... \
 *   node supabase/mafuz-proprio/trocar-projeto.mjs
 *
 * Troca o endereço, o ref e a chave pública do projeto antigo pelos do novo em
 * netlify.toml, index.html, CI, .env.example, .env, supabase/config.toml e nas
 * funções da Netlify (gabi-chat e sitemap-imoveis).
 * Depois é só commit + push: a Netlify publica o site já no banco da MAFUZ.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REF_ANTIGO = "gdkzyhvqyqucnbwtsryg";
const CHAVE_ANTIGA =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdka3p5aHZxeXF1Y25id3RzcnlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTQ2MDIsImV4cCI6MjA5NDE5MDYwMn0.RzOavqQyG_oKKZHDX7VovXMxkPNuyNEjkB_5dAVpTQg";

const URL_NOVO = (process.env.NOVO_SUPABASE_URL || "").replace(/\/$/, "");
const ANON = process.env.NOVO_ANON_KEY || "";
const ref = (URL_NOVO.match(/^https:\/\/([a-z0-9]+)\.supabase\.co$/) || [])[1];
if (!ref || !ANON) {
  console.error("Defina NOVO_SUPABASE_URL (https://<ref>.supabase.co) e NOVO_ANON_KEY.");
  process.exit(1);
}
if (ref === REF_ANTIGO) {
  console.error("PARE: esse é o projeto compartilhado.");
  process.exit(1);
}

// As funções da Netlify (Gabi do site e sitemap dos imóveis) leem o banco direto:
// sem elas na lista, a Gabi do site continuaria consultando o projeto antigo.
const arquivos = [
  "netlify.toml", "index.html", ".github/workflows/ci.yml", ".env.example", ".env", "supabase/config.toml", "README.md",
  "netlify/functions/gabi-chat.mts", "netlify/functions/sitemap-imoveis.mts",
];
for (const rel of arquivos) {
  const caminho = join(RAIZ, rel);
  if (!existsSync(caminho)) continue;
  const antes = readFileSync(caminho, "utf8");
  const depois = antes.split(CHAVE_ANTIGA).join(ANON).split(REF_ANTIGO).join(ref);
  let final = depois;
  // Backend próprio: a curadoria roda o Mafuz Index sem publicar sozinha.
  if (rel === "netlify.toml" && !/VITE_BACKEND_PROPRIO/.test(final)) {
    final = final.replace(/(\[build\.environment\]\n)/, `$1  VITE_BACKEND_PROPRIO = "1"\n`);
  }
  if (final !== antes) {
    writeFileSync(caminho, final);
    console.log(`  atualizado: ${rel}`);
  }
}
console.log(`\n✔ Site apontado para ${URL_NOVO}. Faça commit e push para publicar.`);
