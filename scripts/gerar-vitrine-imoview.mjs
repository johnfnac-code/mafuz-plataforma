#!/usr/bin/env node
/**
 * Vitrine navegável da MAFUZ em ARQUIVO ÚNICO, direto do Imoview.
 *
 *   IMOVIEW_API_KEY=... node scripts/gerar-vitrine-imoview.mjs [saida.html]
 *
 * Lê a carteira disponível no Imoview (só leitura, 20 por página, com pausa entre
 * as chamadas) e gera um HTML que abre com duplo clique, sem servidor e sem banco:
 * busca, filtros, ordenação, ficha com galeria e contato pelo WhatsApp da Gabi.
 * Não depende do Supabase, então funciona mesmo com a base do site vazia.
 *
 * Privacidade: só campos de anúncio público saem daqui (nunca proprietário,
 * endereço com número, coordenadas, comissão ou anotações). Telefones e e-mails
 * que apareçam no texto do anúncio são removidos.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const SAIDA = process.argv[2] || join(raiz, "preview", "mafuz-vitrine-imoveis.html");
const CHAVE = process.env.IMOVIEW_API_KEY;
const BASE = "https://api.imoview.com.br";
const CDN = "https://cdn.imoview.com.br/mafuzluxo/Imoveis/";
const MAX_FOTOS = 24;


if (!CHAVE) {
  console.error("Defina IMOVIEW_API_KEY (só leitura).");
  process.exit(1);
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => {
  if (v == null || v === "" || v === false) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/[R$\s.]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const limpo = (s) => String(s || "").replace(/\s+/g, " ").trim();

// Grafia certa de lugares que aparecem nos títulos (além do bairro, cidade e condomínio do próprio imóvel).
const LUGARES = [
  "Alphaville", "Lagoa dos Ingleses", "Vila da Serra", "Vale do Sereno", "Nova Lima", "Belo Horizonte", "Lagoa Santa",
  "Belvedere", "Lourdes", "Savassi", "Sion", "Mangabeiras", "Buritis", "Seis Pistas", "Gran Royalle", "Ville de Montagne",
  "Retiro das Pedras", "Jardim Canadá", "Olhos D'Água", "Vale dos Cristais", "Santa Lúcia", "Funcionários", "Serra", "Anchieta",
  "Cidade Jardim", "Luxemburgo", "São Bento", "Estoril", "Quintas do Sol", "Morro do Chapéu", "Alphaville Lagoa dos Ingleses",
];

const semAcento = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "CASA A VENDA NOVA COM 4 SUITES EM ALPHAVILLE" → "Casa à venda nova com 4 suítes em Alphaville". */
function titulo(s, nomes = []) {
  let t = limpo(s).replace(/\s+[-–—]\s+/g, " · ");
  const letras = t.replace(/[^A-Za-zÀ-ú]/g, "");
  const maiusculas = letras.replace(/[^A-ZÀ-Ý]/g, "").length;
  if (letras && maiusculas / letras.length > 0.6) {
    t = t.toLowerCase().replace(/(^|[.!?·]\s*)([a-zà-ú])/g, (m, a, b) => a + b.toUpperCase());
  } else {
    // Título misto: palavra inteira em maiúsculas ("LANÇAMENTO NO") vira minúscula (siglas ficam).
    t = t.replace(/(?<!\p{L})\p{Lu}{2,}(?!\p{L})/gu, (w) => (["BH", "MG", "DCE", "IPTU", "PCD", "SPA"].includes(w) ? w : w.toLowerCase()));
    t = t.replace(/(^|[.!?·]\s*)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
  }
  t = t
    .replace(/\b[aà] venda\b/gi, (m) => (/^[AÀ]/.test(m) ? "À venda" : "à venda"))
    .replace(/\bsuites\b/gi, (m) => (m[0] === "S" ? "Suítes" : "suítes"))
    .replace(/\bsuite\b/gi, (m) => (m[0] === "S" ? "Suíte" : "suíte"))
    .replace(/\b(condominio)\b/gi, (m) => (m[0] === "C" ? "Condomínio" : "condomínio"));
  const lugares = [...new Set([...nomes.filter((n) => n && n.length > 3), ...LUGARES])].sort((a, b) => b.length - a.length);
  t = t.normalize("NFC");
  const letra = /\p{L}/u;
  for (const l of lugares) {
    const alvo = [...semAcento(l).toLowerCase()];
    let chars = [...t];
    const base = chars.map((ch) => semAcento(ch).toLowerCase() || ch);
    for (let i = 0; i + alvo.length <= base.length; i++) {
      if (alvo.some((c, k) => base[i + k] !== c)) continue;
      if ((i > 0 && letra.test(base[i - 1])) || (i + alvo.length < base.length && letra.test(base[i + alvo.length]))) continue;
      chars.splice(i, alvo.length, ...[...l]);
      i += alvo.length - 1;
    }
    t = chars.join("");
  }
  for (const sigla of ["BH", "MG", "DCE", "IPTU"]) t = t.replace(new RegExp(`\\b${sigla}\\b`, "gi"), sigla);
  t = t.replace(/^./, (c) => c.toUpperCase());
  return t.replace(/\s*·\s*$/, "").slice(0, 140);
}

const nomeProprio = (s) =>
  limpo(s)
    .toLowerCase()
    .replace(/(^|[\s(/-])([a-zà-ú])/g, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (m) => m.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());

/** Texto do anúncio sem contatos e sem travessões. */
function descricao(s) {
  return String(s || "")
    .replace(/\r/g, "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "")
    .replace(/(\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/g, "")
    .replace(/\s*[–—]\s*/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 4000);
}

const foto = (u) => {
  const url = String(u || "").split("?")[0];
  return url.startsWith(CDN) ? url.slice(CDN.length) : url;
};

function mapear(it) {
  const fotos = (Array.isArray(it.fotos) ? it.fotos : []).map((f) => foto(f.url || f.urlm || f.urlp)).filter(Boolean);
  if (!fotos.length && it.urlfotoprincipal) fotos.push(foto(it.urlfotoprincipal));
  const tipo = nomeProprio(it.tipo || "Imóvel");
  return {
    c: Number(it.codigo),
    t: titulo(it.titulo, [nomeProprio(it.bairro), nomeProprio(it.cidade), limpo(it.nomecondominio)]) || `${tipo} em ${nomeProprio(it.bairro)}`,
    y: tipo,
    f: /alug|loca/i.test(it.finalidade || "") ? "a" : "v",
    ci: nomeProprio(it.cidade),
    b: nomeProprio(it.bairro),
    cd: limpo(it.nomecondominio),
    p: num(it.valor),
    co: num(it.valorcondominio),
    ip: num(it.valoriptu),
    ai: num(it.areainterna) || num(it.areaprincipal),
    al: num(it.arealote),
    q: num(it.numeroquartos),
    s: num(it.numerosuites),
    bh: num(it.numerobanhos),
    g: num(it.numerovagas),
    d: descricao(it.descricao),
    ds: limpo(it.destaque) && !/^n[aã]o$/i.test(limpo(it.destaque)) ? 1 : 0,
    u: limpo(it.datahoraultimaalteracao).replace(/^(\d{2})\/(\d{2})\/(\d{4}).*/, "$3-$2-$1"),
    ph: fotos.slice(0, MAX_FOTOS),
  };
}

async function pagina(n) {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await fetch(`${BASE}/Imovel/RetornarImoveisDisponiveis`, {
      method: "POST",
      headers: { chave: CHAVE, accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ numeroPagina: n, numeroRegistros: 20 }),
    });
    if (r.ok) return r.json();
    if (r.status === 401) throw new Error("Imoview recusou a chave (401).");
    await dormir(1500 * tentativa);
  }
  throw new Error(`Imoview falhou na página ${n}`);
}

const p1 = await pagina(1);
const total = Number(p1.quantidade || 0);
const paginas = Math.ceil(total / 20);
const brutos = [...(p1.lista || [])];
process.stdout.write(`Imoview: ${total} imóveis em ${paginas} páginas\n`);
for (let n = 2; n <= paginas; n++) {
  await dormir(250);
  brutos.push(...((await pagina(n)).lista || []));
  if (n % 10 === 0) process.stdout.write(`  ${brutos.length}/${total}\n`);
}

const vistos = new Set();
const imoveis = brutos.map(mapear).filter((i) => i.c && !vistos.has(i.c) && vistos.add(i.c));
const logo = readFileSync(join(raiz, "public", "brand", "mafuz-logo-adaptavel.svg"), "utf8").replace(/<\?xml[^>]*>/, "");
const monograma = readFileSync(join(raiz, "public", "brand", "mafuz-monograma-adaptavel.svg"), "utf8").replace(/<\?xml[^>]*>/, "");
const gerado = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const modelo = readFileSync(join(raiz, "scripts", "vitrine-imoview.html"), "utf8");
const dados = JSON.stringify({ cdn: CDN, gerado, imoveis }).replace(/</g, "\\u003c");
const html = modelo
  .replace("/*__DADOS__*/null", () => dados)
  .replace("<!--__LOGO__-->", () => logo)
  .replace(/<!--__MONOGRAMA__-->/g, () => monograma);

if (!existsSync(dirname(SAIDA))) mkdirSync(dirname(SAIDA), { recursive: true });
writeFileSync(SAIDA, html);
const mb = (Buffer.byteLength(html) / 1048576).toFixed(1);
console.log(`\nVitrine gerada: ${SAIDA} (${imoveis.length} imóveis, ${mb} MB, ${gerado})`);
