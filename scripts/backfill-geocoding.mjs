// Backfill de coordenadas via Google Geocoding API.
//
// Lê todos os imóveis publicados sem latitude/longitude, geocodifica via
// `address + neighborhood + city + state` e popula as colunas no banco —
// junto com `geocoding_precision` (ROOFTOP / RANGE_INTERPOLATED /
// GEOMETRIC_CENTER / APPROXIMATE) e `geocoded_at`.
//
// Modos:
//   node scripts/backfill-geocoding.mjs
//     → padrão: só imóveis sem lat/lng.
//   node scripts/backfill-geocoding.mjs --only-approximate
//     → re-roda nos imóveis cuja precisão atual é APPROXIMATE (centroide de
//        bairro/cidade). Útil quando o cadastro do endereço foi melhorado
//        depois da primeira passada.
//   node scripts/backfill-geocoding.mjs --all
//     → re-roda em TODOS os imóveis publicados, regardless do estado atual.
//        Use após mudanças no schema de entrada (ex.: passou a popular cep
//        ou condo_name) — força reprocessamento com a nova string de busca.
//   node scripts/backfill-geocoding.mjs --pending
//     → re-roda só nos imóveis com `geocoded_at IS NULL` (nunca geocodificados
//        ou de runs antigos antes desta coluna existir). Bom para continuar
//        de onde um run anterior parou sem reprocessar o que já está pronto.
//
// Requisitos do .env:
//   - VITE_SUPABASE_URL
//   - SUPABASE_SERVICE_ROLE_KEY  (precisa de service role, publishable não escreve)
//   - VITE_GOOGLE_MAPS_API_KEY   (com Geocoding API habilitada)
//
// Custo: ~$5/1k requests. Para os ~995 imóveis atuais → ~$5 one-shot.
// Rate-limit conservador de 30 req/s para não estourar a quota do Google.

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnv() {
  for (const file of ['.env.local', '.env']) {
    try {
      const raw = readFileSync(resolve(ROOT, file), 'utf8');
      for (const line of raw.split('\n')) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
      }
    } catch { /* arquivo opcional */ }
  }
}
loadDotEnv();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
// IMPORTANT: precisa da service role key (NÃO commitar). Publishable não tem permissão de UPDATE.
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GOOGLE_KEY = process.env.VITE_GOOGLE_MAPS_API_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Faltando VITE_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY no .env');
  process.exit(1);
}
if (!GOOGLE_KEY) {
  console.error('❌ Faltando VITE_GOOGLE_MAPS_API_KEY no .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Rate limit: 30 req/s (quota padrão do Google é ~50/s).
const RATE_LIMIT_MS = 1000 / 30;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Detecta address censurado pelo Imoview — o corretor optou por não expor
// o endereço público, e o campo vem como "**********, **" ou similar.
// Mandar isso pro Google polui a query e ele cai pro bairro (APPROXIMATE).
// Tratando como null o CEP fica como sinal principal e o resultado sobe
// para GEOMETRIC_CENTER (precisão de quadra) ou melhor.
function isCensoredAddress(s) {
  if (!s) return false;
  // 3+ asteriscos consecutivos = mascarado. Não pega `2** Rua` (caso real).
  return /\*{3,}/.test(s);
}

// Monta a string de busca para o Google Geocoding.
//
// Ordem importa: o parser do Google dá peso ao que aparece primeiro como
// sinal forte de POI/landmark. Quando o imóvel tem nome de condomínio,
// ele vai NA FRENTE — Google geocoda direto na entrada do prédio (ROOFTOP)
// porque condomínios costumam estar indexados como POI no Maps Places.
//
// CEP entra no final, como reforço de área. Sozinho, CEP brasileiro já
// resolve para uma face de quadra (~50-200m).
//
// Bairro/cidade/estado/país completam o contexto pro Google desambiguar
// (ex.: "Belvedere" existe em várias cidades).
//
// Caso degenerado (sem condo, sem rua útil, sem CEP) → "Bairro, Cidade,
// Estado, Brasil" → APPROXIMATE (centroide do bairro). Mesma situação de
// antes, mas agora é piso, não teto.
function buildAddressQuery(row) {
  const parts = [];
  if (row.condo_name) parts.push(row.condo_name);
  if (row.address && !isCensoredAddress(row.address)) parts.push(row.address);
  if (row.neighborhood) parts.push(row.neighborhood);
  if (row.city) parts.push(row.city);
  parts.push(row.state || 'MG');
  if (row.cep) parts.push(row.cep);
  parts.push('Brasil');
  return parts.filter(Boolean).join(', ');
}

async function geocode(addressString) {
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('address', addressString);
  url.searchParams.set('key', GOOGLE_KEY);
  url.searchParams.set('region', 'br');

  const res = await fetch(url);
  const json = await res.json();

  if (json.status === 'OVER_QUERY_LIMIT' || json.status === 'RATE_LIMITED') {
    console.warn('⚠ Rate limited — aguardando 5s antes de retentar...');
    await sleep(5000);
    return geocode(addressString);
  }
  if (json.status !== 'OK' || !json.results?.[0]) {
    return { status: json.status, lat: null, lng: null };
  }
  const loc = json.results[0].geometry.location;
  return {
    status: 'OK',
    lat: loc.lat,
    lng: loc.lng,
    matchedAddress: json.results[0].formatted_address,
    precision: json.results[0].geometry.location_type,
  };
}

const ONLY_APPROXIMATE = process.argv.includes('--only-approximate');
const ALL = process.argv.includes('--all');
const PENDING = process.argv.includes('--pending');

const modeFlags = [ONLY_APPROXIMATE, ALL, PENDING].filter(Boolean).length;
if (modeFlags > 1) {
  console.error('❌ Use apenas um modo por vez: --only-approximate, --all ou --pending.');
  process.exit(1);
}

// PostgREST capa em max-rows (1000 no Supabase hosted por default). Sem
// paginar, qualquer query que retornaria mais que 1000 fica truncada
// silenciosamente. A função abaixo pagina em blocos de PAGE_SIZE até
// esgotar o resultset, preservando filtros.
const PAGE_SIZE = 1000;
async function fetchAllPages(buildQuery) {
  const out = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    out.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return out;
}

async function main() {
  // O builder retorna uma query NOVA a cada chamada — supabase-js não permite
  // reuso entre paginações (cada `.range()` consome o objeto).
  const buildQuery = () => {
    let q = supabase
      .from('properties')
      .select('id, address, neighborhood, city, state, cep, condo_name, latitude, longitude, geocoding_precision, geocoded_at')
      .eq('status', 'published');
    if (ALL) {
      // sem filtro extra
    } else if (ONLY_APPROXIMATE) {
      q = q.eq('geocoding_precision', 'APPROXIMATE');
    } else if (PENDING) {
      q = q.is('geocoded_at', null);
    } else {
      q = q.or('latitude.is.null,longitude.is.null');
    }
    return q;
  };

  let modeLabel;
  if (ALL) modeLabel = '🔍 Modo --all: re-geocodificando TODOS os imóveis publicados...';
  else if (ONLY_APPROXIMATE) modeLabel = '🔍 Modo --only-approximate: buscando imóveis com coordenada APPROXIMATE...';
  else if (PENDING) modeLabel = '🔍 Modo --pending: buscando imóveis com geocoded_at NULL...';
  else modeLabel = '🔍 Buscando imóveis sem coordenadas...';
  console.log(modeLabel);

  let rows;
  try {
    rows = await fetchAllPages(buildQuery);
  } catch (error) {
    console.error('❌ Erro ao ler properties:', error.message);
    process.exit(1);
  }

  console.log(`📍 ${rows.length} imóveis para geocodificar. Iniciando...`);
  console.log(`💰 Custo estimado: ~$${(rows.length * 0.005).toFixed(2)} (Geocoding API)`);

  let ok = 0;
  let fail = 0;
  const failed = [];
  const precisionCounts = { ROOFTOP: 0, RANGE_INTERPOLATED: 0, GEOMETRIC_CENTER: 0, APPROXIMATE: 0 };

  for (const [i, row] of rows.entries()) {
    const parts = buildAddressQuery(row);

    try {
      const result = await geocode(parts);
      if (result.status === 'OK') {
        const { error: upErr } = await supabase
          .from('properties')
          .update({
            latitude: result.lat,
            longitude: result.lng,
            geocoding_precision: result.precision,
            geocoded_at: new Date().toISOString(),
          })
          .eq('id', row.id);
        if (upErr) {
          fail++;
          failed.push({ id: row.id, reason: `update_err: ${upErr.message}` });
        } else {
          ok++;
          if (result.precision in precisionCounts) precisionCounts[result.precision]++;
          process.stdout.write(`✓ ${i + 1}/${rows.length} ${row.id.slice(0, 8)} → ${result.lat.toFixed(4)},${result.lng.toFixed(4)} [${result.precision}]\n`);
        }
      } else {
        fail++;
        failed.push({ id: row.id, address: parts, reason: result.status });
        process.stdout.write(`✗ ${i + 1}/${rows.length} ${row.id.slice(0, 8)} → ${result.status}\n`);
      }
    } catch (e) {
      fail++;
      failed.push({ id: row.id, reason: e.message });
      process.stdout.write(`✗ ${i + 1}/${rows.length} ${row.id.slice(0, 8)} → throw: ${e.message}\n`);
    }
    await sleep(RATE_LIMIT_MS);
  }

  console.log('\n=== Resumo ===');
  console.log(`✅ Sucesso: ${ok}`);
  console.log(`❌ Falhas:  ${fail}`);
  console.log('\nPrecisão das geocodificações bem-sucedidas:');
  console.log(`  🎯 ROOFTOP           : ${precisionCounts.ROOFTOP}    (endereço exato)`);
  console.log(`  📍 RANGE_INTERPOLATED: ${precisionCounts.RANGE_INTERPOLATED}    (interpolado entre números da rua)`);
  console.log(`  🛣  GEOMETRIC_CENTER  : ${precisionCounts.GEOMETRIC_CENTER}    (centro da rua/polígono)`);
  console.log(`  ⚠  APPROXIMATE       : ${precisionCounts.APPROXIMATE}    (CENTROIDE DO BAIRRO — endereço incompleto, precisa revisão)`);
  if (failed.length > 0 && failed.length <= 20) {
    console.log('\nFalhas detalhadas:');
    for (const f of failed) console.log(' -', f);
  } else if (failed.length > 20) {
    console.log(`(${failed.length} falhas — primeiras 10:)`);
    for (const f of failed.slice(0, 10)) console.log(' -', f);
  }
}

main().catch((e) => {
  console.error('❌ Fatal:', e);
  process.exit(1);
});
