// MAFUZ Earth: rotas que rodam no navegador de quem está vendo.
// O Nominatim e o Overpass (serviços comunitários do OpenStreetMap) recusam os
// servidores de nuvem da Supabase, mas aceitam o navegador (CORS). Mesma lógica
// da função earth-api / do servidor local do Windoor Earth. Cache em memória e
// no sessionStorage (as ruas de uma célula não mudam durante a visita).
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const CLS = { motorway: 0, motorway_link: 0, trunk: 0, trunk_link: 0, primary: 1, primary_link: 1, secondary: 2, secondary_link: 2, tertiary: 3, tertiary_link: 3, residential: 4, unclassified: 4, living_street: 5 };
const VEL = [70, 50, 40, 40, 30, 20];

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));


async function overpass(q) {
  let erro = "";
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(OVERPASS[i % OVERPASS.length], { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(60000) });
      const t = await r.text();
      if (r.ok && t.trim().startsWith("{")) {
        const j = JSON.parse(t);
        if (Array.isArray(j.elements)) return j;
        erro = String(j.remark || "resposta sem elementos").slice(0, 80);
      } else erro = "HTTP " + r.status;
    } catch (e) { erro = e.message; }
    await esperar(1200);
  }
  throw new Error("overpass: " + erro);
}


const caixa = (clat, clon, R = 0.02) => `${(clat - R).toFixed(3)},${(clon - R).toFixed(3)},${(clat + R).toFixed(3)},${(clon + R).toFixed(3)}`;

async function vias(clat, clon) {
  const bb = caixa(clat, clon);
  const raw = await overpass(`[out:json][timeout:60];(way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street)$"](${bb});way["highway"~"^(footway|pedestrian)$"](${bb}););out geom;`);
  const idx = new Map(), nodes = [], ways = [], pw = [];
  const no = (id, g) => { if (!idx.has(id)) { idx.set(id, nodes.length); nodes.push([+g.lat.toFixed(6), +g.lon.toFixed(6)]); } return idx.get(id); };
  for (const w of raw.elements) {
    if (w.type !== "way" || !w.nodes || !w.geometry) continue;
    const hw = w.tags.highway;
    if (hw === "footway" || hw === "pedestrian") { if (w.tags.area !== "yes" && w.tags.indoor !== "yes" && !w.tags.level) pw.push(w.nodes.map((id, i) => no(id, w.geometry[i]))); continue; }
    const c = CLS[hw]; if (c == null || w.tags.access === "private" || w.tags.area === "yes") continue;
    if ((w.tags.tunnel && w.tags.tunnel !== "no") || parseInt(w.tags.layer) < 0 || w.tags.covered === "yes") continue;
    const n = w.nodes.map((id, i) => no(id, w.geometry[i]));
    const ow = w.tags.oneway === "yes" || w.tags.oneway === "1" || /roundabout/.test(w.tags.junction || "") || (/motorway|_link$/.test(hw) && w.tags.oneway !== "no") ? 1 : w.tags.oneway === "-1" ? -1 : 0;
    const lanes = Math.max(1, parseInt(w.tags.lanes) || (c <= 1 ? 2 : 1));
    const vmax = parseInt(w.tags.maxspeed) || VEL[c];
    const rb = /roundabout|circular/.test(w.tags.junction || "") || n[0] === n[n.length - 1] ? 1 : 0;
    ways.push([n, c, ow, lanes, vmax, rb]);
  }
  return JSON.stringify({ fonte: "OpenStreetMap (ODbL)", centro: [clat, clon], nodes, ways, pw });
}

async function onibus(clat, clon) {
  const R = 0.02;
  const raw = await overpass(`[out:json][timeout:60];relation["route"="bus"](${caixa(clat, clon)});out geom;`);
  const dentro = (p) => Math.abs(p[0] - clat) < R * 1.15 && Math.abs(p[1] - clon) < R * 1.15;
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const linhas = [];
  for (const rel of raw.elements) {
    if (rel.type !== "relation") continue;
    let pts = [];
    for (const m of rel.members || []) {
      if (m.type !== "way" || !m.geometry || (m.role && m.role !== "forward" && m.role !== "backward")) continue;
      const g = m.geometry.map((p) => [+p.lat.toFixed(6), +p.lon.toFixed(6)]);
      if (pts.length) {
        const a = pts[pts.length - 1];
        if (d2(a, g[g.length - 1]) < d2(a, g[0])) g.reverse();
        if (d2(a, g[0]) > 4e-6) { if (pts.length > 20) break; pts = []; }
      }
      pts.push(...(pts.length ? g.slice(1) : g));
    }
    pts = pts.filter(dentro);
    if (pts.length < 10) continue;
    const t = rel.tags || {};
    linhas.push({ ref: t.ref || "", nome: t.name || "", cor: t.colour || "", pts });
  }
  return JSON.stringify({ fonte: "OpenStreetMap (ODbL)", centro: [clat, clon], linhas });
}


let ultimaNomi = 0;
async function lugar(lat, lon) {
  const espera = ultimaNomi + 1100 - Date.now(); if (espera > 0) await esperar(espera);
  ultimaNomi = Date.now();
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=pt-BR&lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("nominatim HTTP " + r.status);
  const j = await r.json(), a = j.address || {};
  return JSON.stringify({
    fonte: "OpenStreetMap (ODbL)", nome: j.name || "",
    rua: a.road || a.pedestrian || a.footway || a.path || a.square || a.beach || a.natural || a.peak || "",
    bairro: a.suburb || a.neighbourhood || a.quarter || a.city_district || a.hamlet || "",
    cidade: a.city || a.town || a.village || a.municipality || a.county || "",
    estado: a.state || "", pais: a.country || "", codigo: (a.country_code || "").toUpperCase(),
  });
}


const memo = new Map();
const guardado = async (k, f) => {
  if (memo.has(k)) return memo.get(k);
  try { const s = sessionStorage.getItem("me:" + k); if (s) { memo.set(k, s); return s; } } catch (e) { }
  const v = await f(); memo.set(k, v);
  try { if (v.length < 1500000) sessionStorage.setItem("me:" + k, v); } catch (e) { }
  return v;
};
/** Devolve uma Response para as rotas locais, ou null quando a rota é do servidor. */
export async function rotaLocal(rota, qs) {
  const p = new URLSearchParams(qs || ""), lat = Number(p.get("lat")), lon = Number(p.get("lon"));
  if (!["lugar", "vias", "onibus"].includes(rota)) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return new Response("{\"error\":\"parametros\"}", { status: 400 });
  try {
    const a = Number(lat.toFixed(2)), b = Number(lon.toFixed(2));
    const corpo = rota === "lugar" ? await guardado("l:" + lat.toFixed(4) + "," + lon.toFixed(4), () => lugar(lat, lon))
      : rota === "vias" ? await guardado("v:" + a + "," + b, () => vias(a, b))
      : await guardado("o:" + a + "," + b, () => onibus(a, b));
    return new Response(corpo, { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e && e.message || e) }), { status: 502 });
  }
}
