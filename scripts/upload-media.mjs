// ============================================================================
// upload-media.mjs — otimiza e publica a mídia estática pesada no Supabase
// Storage (bucket público `site-media`), servida via CDN. Substitui o que antes
// era bundlado no build estático (~82MB). Ver src/lib/media.ts e a migration
// 20260602120000_create_site_media_bucket.sql.
//
// USO:
//   1. Tenha os originais em ./media-src/ (gitignored) — estrutura espelha o
//      bucket: media-src/<categoria>/<arquivo>. Imagens viram .webp no upload.
//   2. Exporte a service-role key (NÃO commitar) — publishable não escreve:
//        $env:SUPABASE_SERVICE_ROLE_KEY="..."   (PowerShell)
//      ou deixe em .env / .env.local na raiz.
//   3. Rode:  node scripts/upload-media.mjs           (otimiza + sobe)
//             node scripts/upload-media.mjs --dry      (só otimiza p/ ./media-dist, não sobe)
//
// Otimizações por tipo:
//   imagens (.jpg/.jpeg/.png/.webp) -> sharp: resize p/ largura máx + WebP q80
//   vídeos  (.mp4)                  -> ffmpeg (H.264, ≤1080p, CRF 23, +faststart)
//   modelo  (.glb)                  -> gltf-transform: dedup + prune + Draco
//
// DEPS (devDependencies): sharp, ffmpeg-static, @gltf-transform/core,
//   @gltf-transform/extensions, @gltf-transform/functions, draco3dgltf
// ============================================================================

import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, resolve, relative, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";

const execFileAsync = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = resolve(ROOT, "media-src");
const DRY_DIR = resolve(ROOT, "media-dist"); // só usado em --dry
const BUCKET = "site-media";
const DRY = process.argv.includes("--dry");

// ---- .env loader (mesma convenção de backfill-geocoding.mjs) ----------------
function loadDotEnv() {
  for (const file of [".env.local", ".env"]) {
    try {
      const raw = readFileSync(resolve(ROOT, file), "utf8");
      for (const line of raw.split("\n")) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
      }
    } catch { /* opcional */ }
  }
}
loadDotEnv();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// ---- largura máxima por categoria (px) --------------------------------------
const MAX_WIDTH = {
  cities: 1920,
  neighborhoods: 1600,
  properties: 1600,
  banners: 1920,
  default: 1600,
};
const WEBP_QUALITY = 80;

// ---- helpers ----------------------------------------------------------------
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}
const fmt = (n) => `${(n / 1024 / 1024).toFixed(2)}MB`;
const categoryOf = (relPath) => relPath.split(/[\\/]/)[0];

// ---- otimizadores (lazy import: só carrega a dep quando há arquivo do tipo) --
async function optimizeImage(buf, relPath) {
  const { default: sharp } = await import("sharp");
  const width = MAX_WIDTH[categoryOf(relPath)] ?? MAX_WIDTH.default;
  return sharp(buf)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

async function optimizeVideo(srcAbs) {
  const { default: ffmpegPath } = await import("ffmpeg-static");
  const out = join(tmpdir(), `media-${Date.now()}-${Math.round(performance.now())}.mp4`);
  await execFileAsync(ffmpegPath, [
    "-y", "-i", srcAbs,
    "-vf", "scale='min(1920,iw)':'-2'",
    "-c:v", "libx264", "-crf", "23", "-preset", "slow", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    out,
  ]);
  const buf = readFileSync(out);
  rmSync(out, { force: true });
  return buf;
}

async function optimizeGlb(srcAbs) {
  const { NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  const { dedup, prune, draco } = await import("@gltf-transform/functions");
  const draco3d = (await import("draco3dgltf")).default;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.encoder": await draco3d.createEncoderModule(),
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });
  const doc = await io.readBinary(readFileSync(srcAbs));
  await doc.transform(dedup(), prune(), draco());
  return Buffer.from(await io.writeBinary(doc));
}

// dest path no bucket + contentType, a partir do arquivo fonte
function destFor(relPath) {
  const ext = extname(relPath).toLowerCase();
  const posix = relPath.split(/[\\/]/).join("/");
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext))
    return { path: posix.replace(/\.(jpe?g|png|webp)$/i, ".webp"), type: "image/webp" };
  if (ext === ".mp4") return { path: posix, type: "video/mp4" };
  if (ext === ".glb") return { path: posix, type: "model/gltf-binary" };
  return null; // ignora outros (README etc.)
}

async function optimize(srcAbs, relPath) {
  const ext = extname(relPath).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext))
    return optimizeImage(readFileSync(srcAbs), relPath);
  if (ext === ".mp4") return optimizeVideo(srcAbs);
  if (ext === ".glb") return optimizeGlb(srcAbs);
  return null;
}

// ---- main -------------------------------------------------------------------
async function main() {
  let files;
  try {
    files = walk(SRC_DIR);
  } catch {
    console.error(`❌ Pasta não encontrada: ${SRC_DIR}\n   Coloque os originais em ./media-src/ antes de rodar.`);
    process.exit(1);
  }

  let supabase = null;
  if (!DRY) {
    if (!SUPABASE_URL || !SERVICE_KEY) {
      console.error("❌ Faltando VITE_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY (.env ou env). Use --dry para só otimizar.");
      process.exit(1);
    }
    supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
    // Idempotente — a migration também cria o bucket; isto é só um fallback.
    await supabase.storage.createBucket(BUCKET, { public: true }).catch(() => {});
  } else {
    mkdirSync(DRY_DIR, { recursive: true });
  }

  let totalIn = 0, totalOut = 0, ok = 0, skipped = 0, failed = 0;

  for (const srcAbs of files) {
    const relPath = relative(SRC_DIR, srcAbs);
    const dest = destFor(relPath);
    if (!dest) { skipped++; continue; }

    const inSize = statSync(srcAbs).size;
    try {
      const buf = await optimize(srcAbs, relPath);
      totalIn += inSize;
      totalOut += buf.length;
      const pct = ((1 - buf.length / inSize) * 100).toFixed(0);
      console.log(`  ${relPath}  ${fmt(inSize)} → ${fmt(buf.length)} (-${pct}%)  →  ${dest.path}`);

      if (DRY) {
        const outAbs = join(DRY_DIR, dest.path);
        mkdirSync(dirname(outAbs), { recursive: true });
        writeFileSync(outAbs, buf);
      } else {
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(dest.path, buf, { contentType: dest.type, upsert: true, cacheControl: "31536000" });
        if (error) throw error;
      }
      ok++;
    } catch (e) {
      failed++;
      console.error(`  ✖ ${relPath}: ${e.message}`);
    }
  }

  console.log(`\n${DRY ? "[DRY] " : ""}Concluído: ${ok} ok, ${skipped} ignorados, ${failed} falhas`);
  console.log(`Total: ${fmt(totalIn)} → ${fmt(totalOut)}  (economia de ${fmt(totalIn - totalOut)})`);
  if (DRY) console.log(`Saída otimizada em: ${DRY_DIR}`);
  else console.log(`Publicado em: ${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/...`);
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
