/**
 * sync-camadas.mjs — copia as camadas 3D do pacote WS_PLATAFORMA para
 * `public/camadas/`, de onde o Vite as serve como arquivos estáticos.
 *
 *   node scripts/sync-camadas.mjs [caminho/para/WS_PLATAFORMA]
 *
 * Sem argumento, procura em `../ws-exp` e `../WS_PLATAFORMA`.
 *
 * ── POR QUE ISTO EXISTE ─────────────────────────────────────────────────────
 * As camadas são HTML de 60 a 730 KB sem build: elas abrem no navegador e
 * funcionam. Não passam pelo bundler nem devem — o iframe é a fronteira que
 * mantém duas versões de Three.js convivendo sem conflito.
 *
 * ── ESTA É A ROTA DE CONTINGÊNCIA ───────────────────────────────────────────
 * Servir as camadas do mesmo host da aplicação faz com que qualquer script
 * dentro delas alcance o `localStorage` onde vive o JWT de sessão do Supabase
 * — o WebGL exige `sandbox="allow-same-origin"` no iframe. Em produção elas
 * vivem em `camadas.<dominio>` e este script não é usado.
 *
 * Ver docs/walkthrough-splat-integracao.md, seção 4.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "..");
const DESTINO = path.join(RAIZ, "public", "camadas");

/** nome publicado → caminho na árvore do pacote */
const CAMADAS = {
  "WS_MINT.html": "02-camadas/walkthrough/WS_MINT.html",
  "WS_REAL.html": "02-camadas/tour-360/WS_REAL.html",
  "WS_ATELIER.html": "02-camadas/atelier/WS_ATELIER.html",
  "WS_STUDIO.html": "02-camadas/studio-3d/WS_STUDIO.html",
  "WS_MUNDO.html": "02-camadas/mundo-3d/WS_MUNDO.html",
};

const CANDIDATOS = [
  process.argv[2],
  path.resolve(RAIZ, "..", "ws-exp"),
  path.resolve(RAIZ, "..", "WS_PLATAFORMA"),
].filter(Boolean);

const pacote = CANDIDATOS.find((p) =>
  fs.existsSync(path.join(p, "02-camadas", "walkthrough", "WS_MINT.html")),
);

if (!pacote) {
  console.error(
    "\n  Pacote WS_PLATAFORMA não encontrado. Procurei em:\n" +
      CANDIDATOS.map((c) => "    " + c).join("\n") +
      "\n\n  Passe o caminho: node scripts/sync-camadas.mjs /caminho/para/WS_PLATAFORMA\n",
  );
  process.exit(1);
}

console.log(`\n  Camadas 3D  ←  ${pacote}\n`);
fs.mkdirSync(DESTINO, { recursive: true });

let total = 0;
const ausentes = [];

for (const [nome, rel] of Object.entries(CAMADAS)) {
  const origem = path.join(pacote, rel);
  if (!fs.existsSync(origem)) {
    ausentes.push(nome);
    continue;
  }
  const conteudo = fs.readFileSync(origem);
  fs.writeFileSync(path.join(DESTINO, nome), conteudo);
  total += conteudo.length;
  console.log(`  ✔ ${nome.padEnd(20)} ${(conteudo.length / 1024).toFixed(0)} KB`);
}

for (const n of ausentes) console.log(`  ○ ${n} — não está no pacote`);

/* O mesmo guarda-portão que o pacote aplica: nenhuma chave pode entrar num
   arquivo que vai para o `public/`, que é servido cru para qualquer um. */
const PADROES = [
  [/AIza[0-9A-Za-z_-]{30,}/, "chave Google"],
  [/sk-[A-Za-z0-9]{20,}/, "chave de API"],
  [/mint_live_[A-Za-z0-9_-]{10,}/, "chave Mint"],
  [/msy_[A-Za-z0-9]{20,}/, "chave Meshy"],
];

let sujo = false;
for (const nome of fs.readdirSync(DESTINO)) {
  const texto = fs.readFileSync(path.join(DESTINO, nome), "utf8");
  for (const [re, rotulo] of PADROES) {
    if (re.test(texto)) {
      console.error(`  ✘ ${rotulo.toUpperCase()} EMBUTIDA em ${nome}`);
      sujo = true;
    }
  }
}

console.log(`\n  ${(total / 1024).toFixed(0)} KB em public/camadas/`);
if (sujo) {
  console.error("\n  Segredo encontrado — não publique.\n");
  process.exit(1);
}
console.log(
  "\n  Lembre: em produção as camadas vão para camadas.<dominio>, não daqui.\n" +
    "  Configure VITE_ORIGEM_CAMADAS. Ver docs/walkthrough-splat-integracao.md §4.1\n",
);
