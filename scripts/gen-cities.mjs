/**
 * gen-cities.mjs — gera `src/data/brazilCities.ts` a partir da API de
 * localidades do IBGE (fonte oficial dos 5.5k municípios brasileiros).
 *
 *   node scripts/gen-cities.mjs
 *
 * ── POR QUE UM ARQUIVO GERADO, E NÃO UM FETCH EM RUNTIME ────────────────────
 * O seletor de cidade é bloqueante no onboarding: sem cidade válida o cadastro
 * não avança. Depender do IBGE no momento em que o usuário digita significa
 * que uma instabilidade da API vira um cadastro que não conclui. O dado também
 * é praticamente estático (muda quando um município é criado — anos entre um e
 * outro), então ele entra no bundle e é atualizado por este script.
 *
 * ── FORMATO ────────────────────────────────────────────────────────────────
 * Municípios agrupados por UF, nomes separados por "|" numa única string:
 *
 *   MG: "Abadia dos Dourados|Abaeté|..."
 *
 * São ~5.570 nomes. Como array de objetos o arquivo passaria de 400 KB; como
 * string por UF fica em ~110 KB (~35 KB gzip) e o parse é um `split("|")`
 * feito uma vez, sob demanda. O módulo é importado dinamicamente por
 * `src/lib/cities.ts`, então nada disso entra no bundle inicial.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DESTINO = path.resolve(AQUI, "..", "src", "data", "brazilCities.ts");
const API = "https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome";

const municipios = await fetch(API).then((r) => {
  if (!r.ok) throw new Error(`IBGE respondeu ${r.status}`);
  return r.json();
});

/** UF → nomes, deduplicado (a mesma UF nunca tem dois municípios homônimos). */
const porUf = new Map();
for (const m of municipios) {
  const uf = m.microrregiao?.mesorregiao?.UF?.sigla ?? m["regiao-imediata"]?.["regiao-intermediaria"]?.UF?.sigla;
  if (!uf) throw new Error(`Município sem UF: ${m.nome}`);
  if (m.nome.includes("|")) throw new Error(`Município com o separador no nome: ${m.nome}`);
  if (!porUf.has(uf)) porUf.set(uf, new Set());
  porUf.get(uf).add(m.nome);
}

const ufs = [...porUf.keys()].sort();
const total = ufs.reduce((acc, uf) => acc + porUf.get(uf).size, 0);

const linhas = ufs.map((uf) => {
  const nomes = [...porUf.get(uf)].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return `  ${uf}: ${JSON.stringify(nomes.join("|"))},`;
});

const conteudo = `/**
 * Municípios brasileiros por UF — GERADO POR scripts/gen-cities.mjs.
 * NÃO EDITE À MÃO: rode \`node scripts/gen-cities.mjs\` para atualizar.
 *
 * Fonte: IBGE / API de localidades (${API}).
 * ${total} municípios, ${ufs.length} UFs. Gerado em ${new Date().toISOString().slice(0, 10)}.
 *
 * Nomes separados por "|" para caber em ~110 KB. Quem consome é
 * \`src/lib/cities.ts\`, que importa este módulo dinamicamente — o dado só
 * chega ao navegador quando um seletor de cidade é aberto.
 */

export const CITY_COUNT = ${total};

export const CITIES_BY_UF: Record<string, string> = {
${linhas.join("\n")}
};
`;

fs.writeFileSync(DESTINO, conteudo, "utf8");
console.log(`✓ ${DESTINO} — ${total} municípios em ${ufs.length} UFs (${(conteudo.length / 1024).toFixed(0)} KB)`);
