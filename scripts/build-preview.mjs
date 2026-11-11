/**
 * Gera a pré-visualização navegável em ARQUIVO ÚNICO: preview/mafuz-preview.html
 *
 * Uso:  npm run build:preview
 *
 * O "vite build --mode preview-local" (ver vite.config.ts) produz uma pasta
 * preview-build/ com um único JS e um único CSS (imagens já embutidas em base64)
 * e rotas com "#". Este script junta tudo dentro do index.html para que o arquivo
 * abra com duplo clique no navegador, sem servidor, conectado aos dados reais.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const build = join(raiz, "preview-build");
const saida = join(raiz, "preview");
const arquivoFinal = join(saida, "mafuz-preview.html");

if (!existsSync(join(build, "index.html"))) {
  console.error("preview-build/index.html não encontrado. Rode: npm run build:preview");
  process.exit(1);
}

let html = readFileSync(join(build, "index.html"), "utf8");
const ler = (rel) => readFileSync(join(build, rel.replace(/^\.?\//, "")), "utf8");

// CSS -> <style>
html = html.replace(/<link\s+rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/g, (_, href) => {
  return `<style>\n${ler(href)}\n</style>`;
});

// JS -> <script type="module"> inline (sem "</script" dentro do código)
html = html.replace(/<script\s+type="module"[^>]*src="([^"]+\.js)"[^>]*><\/script>/g, (_, src) => {
  const js = ler(src).replace(/<\/script/gi, "<\\/script");
  return `<script type="module">\n${js}\n</script>`;
});

// Ícones da pasta public/ viram data URI (caminhos absolutos não funcionam em file://)
const dataUri = (arquivo, tipo) =>
  `data:${tipo};base64,${readFileSync(join(raiz, "public", arquivo)).toString("base64")}`;
for (const [arquivo, tipo] of [
  ["favicon-mafuz.svg", "image/svg+xml"],
  ["pwa-192.png", "image/png"],
  ["og-mafuz.jpg", "image/jpeg"],
  ["pwa-512.png", "image/png"],
]) {
  html = html.split(`"/${arquivo}"`).join(`"${dataUri(arquivo, tipo)}"`);
}

// Aviso discreto de que é a pré-visualização
html = html.replace(
  "<body>",
  `<body>\n<!-- PRÉ-VISUALIZAÇÃO LOCAL gerada em ${new Date().toISOString()} · não publicar este arquivo -->`,
);

if (/src="\.\/assets\//.test(html) || /href="\.\/assets\/[^"]+\.css"/.test(html)) {
  console.error("Ainda há referências a ./assets no HTML. Verifique o build.");
  process.exit(1);
}

mkdirSync(saida, { recursive: true });
writeFileSync(arquivoFinal, html);
rmSync(build, { recursive: true, force: true });
const mb = (Buffer.byteLength(html) / 1024 / 1024).toFixed(1);
console.log(`✔ Pré-visualização pronta: preview/mafuz-preview.html (${mb} MB)`);
