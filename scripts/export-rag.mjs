// Exporta a base de imóveis publicados (origem: imoview) como NDJSON
// pronto para ser ingerido por um agente RAG.
//
// Uso: npm run export:rag
// Saída: scripts/output/base-imoveis.ndjson  (1 documento por linha)

import { createClient } from '@supabase/supabase-js';
import {
  readFileSync, writeFileSync, appendFileSync, mkdirSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnv() {
  try {
    const raw = readFileSync(resolve(ROOT, '.env'), 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  } catch { /* sem .env tudo bem se vier do shell */ }
}
loadDotEnv();

const URL = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!URL || !KEY) {
  console.error('Faltando VITE_SUPABASE_URL ou VITE_SUPABASE_PUBLISHABLE_KEY no .env');
  process.exit(1);
}

const supabase = createClient(URL, KEY);

const BATCH = 500;
const OUT_DIR = resolve(ROOT, 'scripts/output');
const OUT_FILE = resolve(OUT_DIR, 'base-imoveis.ndjson');
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_FILE, '');

const TYPE_PT = {
  apartment: 'Apartamento',
  house: 'Casa',
  penthouse: 'Cobertura',
  land: 'Terreno',
  commercial: 'Imóvel comercial',
  rural: 'Imóvel rural',
};

const brl = (n) =>
  n == null ? null
    : `R$ ${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function buildText(p) {
  const tipo = TYPE_PT[p.property_type] ?? p.property_type;
  const composicao = [
    p.bedrooms ? `${p.bedrooms} quartos` : null,
    p.suites ? `${p.suites} suítes` : null,
    p.bathrooms ? `${p.bathrooms} banheiros` : null,
    p.parking_spots ? `${p.parking_spots} vagas` : null,
  ].filter(Boolean).join(', ');

  return [
    p.title,
    `${tipo} em ${p.neighborhood}, ${p.city}`,
    composicao || null,
    p.area_total ? `Área: ${p.area_total}m²` : null,
    p.price ? `Preço: ${brl(p.price)}` : null,
    p.condominium_fee ? `Condomínio: ${brl(p.condominium_fee)}` : null,
    p.iptu ? `IPTU: ${brl(p.iptu)}` : null,
    (p.amenities?.length) ? `Características: ${p.amenities.join(', ')}` : null,
    p.description || null,
  ].filter(Boolean).join('\n');
}

const PROPERTY_COLS =
  'id, external_id, title, description, property_type, price, city, neighborhood, ' +
  'bedrooms, suites, bathrooms, parking_spots, area_total, condominium_fee, iptu, ' +
  'amenities, updated_at';

let offset = 0;
let total = 0;

while (true) {
  const { data: rows, error } = await supabase
    .from('properties')
    .select(PROPERTY_COLS)
    .eq('status', 'published')
    .eq('external_source', 'imoview')
    .order('id', { ascending: true })
    .range(offset, offset + BATCH - 1);

  if (error) {
    console.error('Erro lendo properties:', error.message);
    process.exit(1);
  }
  if (!rows?.length) break;

  const ids = rows.map((r) => r.id);
  const imgsByProp = new Map();

  // Sub-lotes de 100 IDs: evita URL > 8KB no PostgREST (500 UUIDs estouram)
  const ID_CHUNK = 100;
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const slice = ids.slice(i, i + ID_CHUNK);
    const { data: imgs, error: imgErr } = await supabase
      .from('property_images')
      .select('property_id, file_url, sort_order')
      .in('property_id', slice)
      .order('sort_order', { ascending: true });

    if (imgErr) {
      console.error('Erro lendo property_images:', imgErr.message);
      process.exit(1);
    }
    for (const im of imgs ?? []) {
      const arr = imgsByProp.get(im.property_id) ?? [];
      arr.push(im.file_url);
      imgsByProp.set(im.property_id, arr);
    }
  }

  let chunk = '';
  for (const p of rows) {
    const imagens = imgsByProp.get(p.id) ?? [];
    const doc = {
      id: p.external_id || p.id,
      text: buildText(p),
      metadata: {
        preco: p.price,
        tipo: p.property_type,
        quartos: p.bedrooms,
        suites: p.suites,
        banheiros: p.bathrooms,
        vagas: p.parking_spots,
        area_m2: p.area_total,
        bairro: p.neighborhood,
        cidade: p.city,
        amenities: p.amenities ?? [],
        condominio: p.condominium_fee,
        iptu: p.iptu,
        imagens,
        codigo_imoview: p.external_id,
        atualizado_em: p.updated_at,
      },
    };
    chunk += JSON.stringify(doc) + '\n';
  }
  appendFileSync(OUT_FILE, chunk);

  total += rows.length;
  console.log(`[export-rag] +${rows.length} (acumulado: ${total})`);

  if (rows.length < BATCH) break;
  offset += BATCH;
}

console.log(`\nOk. ${total} imóveis exportados em ${OUT_FILE}`);
