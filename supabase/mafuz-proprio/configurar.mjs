#!/usr/bin/env node
/**
 * MAFUZ · configura o projeto Supabase próprio depois do `publicar.sh`.
 *
 *   NOVO_SUPABASE_URL=https://<ref>.supabase.co \
 *   NOVO_ANON_KEY=... NOVO_SERVICE_ROLE_KEY=... \
 *   node supabase/mafuz-proprio/configurar.mjs
 *
 * 1. Grava o endereço e a chave pública do projeto em app_settings (as rotinas
 *    de 15 minutos leem daqui).
 * 2. Cria o bucket público `site-media` e copia só as mídias que o site da
 *    MAFUZ usa (lista extraída do código), a partir do endereço público atual.
 * 3. Faz a primeira carga completa da carteira do Imoview (6 lotes de 500).
 *
 * Não lê nem escreve nada no projeto antigo: a cópia de mídia usa só os links
 * públicos das imagens.
 */
const URL_NOVO = (process.env.NOVO_SUPABASE_URL || "").replace(/\/$/, "");
const ANON = process.env.NOVO_ANON_KEY || "";
const SERVICE = process.env.NOVO_SERVICE_ROLE_KEY || "";
const ORIGEM_MIDIA = "https://gdkzyhvqyqucnbwtsryg.supabase.co/storage/v1/object/public/site-media";

if (!URL_NOVO || !ANON || !SERVICE) {
  console.error("Defina NOVO_SUPABASE_URL, NOVO_ANON_KEY e NOVO_SERVICE_ROLE_KEY.");
  process.exit(1);
}
if (URL_NOVO.includes("gdkzyhvqyqucnbwtsryg")) {
  console.error("PARE: esse é o projeto compartilhado. Use o projeto novo da MAFUZ.");
  process.exit(1);
}

const h = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` };

const MIDIAS = [
  "neighborhoods/alphaville.webp", "neighborhoods/vila-da-serra.webp",
  "neighborhoods/vista-1.webp", "neighborhoods/vista-2.webp", "neighborhoods/vista-3.webp",
  "properties/alphaville-1-deck.webp", "properties/alphaville-1-fachada.webp", "properties/alphaville-1-gourmet.webp",
  "properties/alphaville-2-escada.webp", "properties/alphaville-2-piscina.webp", "properties/alphaville-2-vista.webp",
  "properties/alphaville-lagoa-1.webp", "properties/alphaville-lagoa-2.webp", "properties/alphaville-vi.webp",
  "properties/alphaville-vii.webp", "properties/cobertura-mangabeiras-1.webp", "properties/cobertura-mangabeiras-2.webp",
  "properties/cobertura-mangabeiras-3.webp", "properties/condados-lagoa-1.webp", "properties/condados-lagoa-2.webp",
  "properties/santa-lucia-1.webp", "properties/santa-lucia-2.webp", "properties/tribeca-1.webp",
  "properties/tribeca-2.webp", "properties/vale-cristais-aluguel.webp", "videos/tour3d-mock.mp4",
];

const passo = (t) => console.log(`\n› ${t}`);

async function appSettings() {
  passo("Gravando endereço e chave pública em app_settings");
  const linhas = [
    { key: "supabase_url", value: URL_NOVO },
    { key: "supabase_anon_key", value: ANON },
  ];
  const r = await fetch(`${URL_NOVO}/rest/v1/app_settings?on_conflict=key`, {
    method: "POST",
    headers: { ...h, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(linhas),
  });
  if (!r.ok) throw new Error(`app_settings: ${r.status} ${await r.text()}`);
  console.log("  ok");
}

// Segredo das rotinas agendadas: o banco manda no cabeçalho x-cron-secret e as
// funções conferem com o segredo CRON_SECRET. Fica numa tabela sem acesso
// público (mafuz_segredos), nunca em app_settings, que é legível por todos.
async function segredoRotinas() {
  passo("Segredo das rotinas agendadas");
  const { randomBytes } = await import("node:crypto");
  const segredo = process.env.CRON_SECRET || randomBytes(32).toString("hex");
  const r = await fetch(`${URL_NOVO}/rest/v1/mafuz_segredos?on_conflict=key`, {
    method: "POST",
    headers: { ...h, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ key: "cron_secret", value: segredo }]),
  });
  if (!r.ok) throw new Error(`mafuz_segredos: ${r.status} ${await r.text()}`);
  if (process.env.CRON_SECRET) console.log("  ok (usando o CRON_SECRET informado)");
  else {
    console.log("  ok. Grave o mesmo valor nas funções (uma vez):");
    console.log(`  npx supabase secrets set --project-ref <ref> CRON_SECRET=${segredo}`);
  }
}

async function midia() {
  passo("Bucket site-media e cópia das mídias usadas pelo site");
  await fetch(`${URL_NOVO}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...h, "Content-Type": "application/json" },
    body: JSON.stringify({ id: "site-media", name: "site-media", public: true }),
  }).catch(() => undefined);
  let ok = 0;
  for (const caminho of MIDIAS) {
    const origem = await fetch(`${ORIGEM_MIDIA}/${caminho}`);
    if (!origem.ok) {
      console.log(`  (sem origem) ${caminho}`);
      continue;
    }
    const tipo = origem.headers.get("content-type") || "application/octet-stream";
    const corpo = Buffer.from(await origem.arrayBuffer());
    const r = await fetch(`${URL_NOVO}/storage/v1/object/site-media/${caminho}`, {
      method: "POST",
      headers: { ...h, "Content-Type": tipo, "x-upsert": "true", "cache-control": "31536000" },
      body: corpo,
    });
    if (r.ok) ok += 1;
    else console.log(`  falhou ${caminho}: ${r.status}`);
  }
  console.log(`  ${ok}/${MIDIAS.length} arquivos copiados`);
}

async function carteira() {
  passo("Primeira carga completa da carteira do Imoview");
  for (const start of [1, 26, 51, 76, 101, 126]) {
    const r = await fetch(`${URL_NOVO}/functions/v1/imoview-sync`, {
      method: "POST",
      headers: { ...h, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sync", limit: 500, start_page: start, triggered_by: "configuracao-inicial" }),
    });
    const j = await r.json().catch(() => ({}));
    console.log(`  lote a partir da página ${start}: ${r.status} ${JSON.stringify(j).slice(0, 160)}`);
  }
}

(async () => {
  await appSettings();
  await segredoRotinas();
  await midia();
  await carteira();
  console.log("\n✔ Projeto da MAFUZ configurado.");
})().catch((e) => {
  console.error("\n✖", e.message);
  process.exit(1);
});
