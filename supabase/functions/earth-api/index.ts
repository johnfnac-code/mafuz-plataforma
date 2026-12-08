// earth-api: as rotas do servidor local do Windoor Earth, para o MAFUZ Earth (demo).
//
//   ?rota=lugar&lat=&lon=           nome do lugar (OpenStreetMap / Nominatim)
//   ?rota=vias&lat=&lon=            grafo de ruas e calçadas (Overpass) para trânsito e pedestres
//   ?rota=onibus&lat=&lon=          linhas de ônibus reais (Overpass, route=bus)
//   ?rota=avioes&lat=&lon=          aeronaves ao vivo (adsb.lol)
//   ?rota=elevacao&latitude=&longitude=   relevo (Open-Meteo, com Open Topo Data de reserva)
//   ?rota=musica&q=                 prévias de música (catálogo aberto do iTunes)
//
// Só para quem está logado na plataforma: o Earth é de acesso restrito.
// Cache em memória da instância (o relevo e as ruas não mudam; aviões, 8 s).
import { identificar, negar } from "../_shared/acesso.ts";
import { limitarTaxa } from "../_shared/limite.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const UA = "mafuz-earth/1.0 (demo; mafuzimoveisdeluxo.com)";
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const CLS: Record<string, number> = { motorway: 0, motorway_link: 0, trunk: 0, trunk_link: 0, primary: 1, primary_link: 1, secondary: 2, secondary_link: 2, tertiary: 3, tertiary_link: 3, residential: 4, unclassified: 4, living_street: 5 };
const VEL = [70, 50, 40, 40, 30, 20];
const cache = new Map<string, { t: number; v: string }>();
const lembrar = async (k: string, ttlMs: number, f: () => Promise<string>) => {
  const c = cache.get(k);
  if (c && Date.now() - c.t < ttlMs) return c.v;
  const v = await f();
  cache.set(k, { t: Date.now(), v });
  if (cache.size > 800) cache.clear();
  return v;
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// deno-lint-ignore no-explicit-any
async function overpass(q: string): Promise<any> {
  let erro = "";
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(OVERPASS[i % OVERPASS.length], { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(60000) });
      const t = await r.text();
      if (r.ok && t.trim().startsWith("{")) {
        const j = JSON.parse(t);
        if (Array.isArray(j.elements)) return j;
        erro = String(j.remark || "resposta sem elementos").slice(0, 80);
      } else erro = "HTTP " + r.status;
    } catch (e) { erro = (e as Error).message; }
    await esperar(1200);
  }
  throw new Error("overpass: " + erro);
}

const caixa = (clat: number, clon: number, R = 0.02) => `${(clat - R).toFixed(3)},${(clon - R).toFixed(3)},${(clat + R).toFixed(3)},${(clon + R).toFixed(3)}`;

async function vias(clat: number, clon: number) {
  const bb = caixa(clat, clon);
  const raw = await overpass(`[out:json][timeout:60];(way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street)$"](${bb});way["highway"~"^(footway|pedestrian)$"](${bb}););out geom;`);
  const idx = new Map<number, number>(), nodes: number[][] = [], ways: unknown[] = [], pw: number[][] = [];
  const no = (id: number, g: { lat: number; lon: number }) => { if (!idx.has(id)) { idx.set(id, nodes.length); nodes.push([+g.lat.toFixed(6), +g.lon.toFixed(6)]); } return idx.get(id)!; };
  for (const w of raw.elements) {
    if (w.type !== "way" || !w.nodes || !w.geometry) continue;
    const hw = w.tags.highway;
    if (hw === "footway" || hw === "pedestrian") { if (w.tags.area !== "yes" && w.tags.indoor !== "yes" && !w.tags.level) pw.push(w.nodes.map((id: number, i: number) => no(id, w.geometry[i]))); continue; }
    const c = CLS[hw]; if (c == null || w.tags.access === "private" || w.tags.area === "yes") continue;
    if ((w.tags.tunnel && w.tags.tunnel !== "no") || parseInt(w.tags.layer) < 0 || w.tags.covered === "yes") continue;
    const n = w.nodes.map((id: number, i: number) => no(id, w.geometry[i]));
    const ow = w.tags.oneway === "yes" || w.tags.oneway === "1" || /roundabout/.test(w.tags.junction || "") || (/motorway|_link$/.test(hw) && w.tags.oneway !== "no") ? 1 : w.tags.oneway === "-1" ? -1 : 0;
    const lanes = Math.max(1, parseInt(w.tags.lanes) || (c <= 1 ? 2 : 1));
    const vmax = parseInt(w.tags.maxspeed) || VEL[c];
    const rb = /roundabout|circular/.test(w.tags.junction || "") || n[0] === n[n.length - 1] ? 1 : 0;
    ways.push([n, c, ow, lanes, vmax, rb]);
  }
  return JSON.stringify({ fonte: "OpenStreetMap (ODbL)", centro: [clat, clon], nodes, ways, pw });
}

async function onibus(clat: number, clon: number) {
  const R = 0.02;
  const raw = await overpass(`[out:json][timeout:60];relation["route"="bus"](${caixa(clat, clon)});out geom;`);
  const dentro = (p: number[]) => Math.abs(p[0] - clat) < R * 1.15 && Math.abs(p[1] - clon) < R * 1.15;
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const linhas = [];
  for (const rel of raw.elements) {
    if (rel.type !== "relation") continue;
    let pts: number[][] = [];
    for (const m of rel.members || []) {
      if (m.type !== "way" || !m.geometry || (m.role && m.role !== "forward" && m.role !== "backward")) continue;
      const g = m.geometry.map((p: { lat: number; lon: number }) => [+p.lat.toFixed(6), +p.lon.toFixed(6)]);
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

async function avioes(clat: number, clon: number) {
  const r = await fetch(`https://api.adsb.lol/v2/point/${clat}/${clon}/60`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("adsb HTTP " + r.status);
  const j = await r.json();
  // deno-lint-ignore no-explicit-any
  const ac = (j.ac || []).filter((a: any) => a.lat != null && a.lon != null).map((a: any) => ({
    id: a.hex, voo: (a.flight || "").trim(), tipo: a.t || "", cat: a.category || "", lat: a.lat, lon: a.lon,
    alt: a.alt_geom ?? a.alt_baro, solo: a.alt_baro === "ground", gs: a.gs, rumo: a.track ?? a.true_heading, vz: a.geom_rate ?? a.baro_rate, idade: a.seen_pos ?? 0,
  }));
  return JSON.stringify({ fonte: "adsb.lol (ODbL)", t: Date.now(), ac });
}

let ultimaNomi = 0;
async function lugar(lat: number, lon: number) {
  const espera = ultimaNomi + 1100 - Date.now(); if (espera > 0) await esperar(espera);
  ultimaNomi = Date.now();
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=pt-BR&lat=${lat}&lon=${lon}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return lugarPhoton(lat, lon); // o Nominatim recusa parte dos servidores de nuvem
  const j = await r.json(), a = j.address || {};
  return JSON.stringify({
    fonte: "OpenStreetMap (ODbL)", nome: j.name || "",
    rua: a.road || a.pedestrian || a.footway || a.path || a.square || a.beach || a.natural || a.peak || "",
    bairro: a.suburb || a.neighbourhood || a.quarter || a.city_district || a.hamlet || "",
    cidade: a.city || a.town || a.village || a.municipality || a.county || "",
    estado: a.state || "", pais: a.country || "", codigo: (a.country_code || "").toUpperCase(),
  });
}

// Reserva do lugar: Photon (komoot), também sobre o OpenStreetMap.
async function lugarPhoton(lat: number, lon: number) {
  const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("photon HTTP " + r.status);
  const p = (await r.json()).features?.[0]?.properties || {};
  return JSON.stringify({
    fonte: "OpenStreetMap (ODbL) via Photon", nome: p.name || "", rua: p.street || "", bairro: p.district || p.locality || "",
    cidade: p.city || p.county || "", estado: p.state || "", pais: p.country || "", codigo: (p.countrycode || "").toUpperCase(),
  });
}

async function elevacao(lats: string, lons: string) {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`);
    if (r.ok) { const j = await r.json(); if (Array.isArray(j.elevation)) return JSON.stringify({ elevation: j.elevation }); }
  } catch { /* cai para o Open Topo Data */ }
  const la = lats.split(","), lo = lons.split(","), pts = la.map((v, i) => v + "," + lo[i]), out: number[] = [];
  for (let i = 0; i < pts.length; i += 100) {
    if (i) await esperar(1100);
    const r = await fetch("https://api.opentopodata.org/v1/mapzen?locations=" + pts.slice(i, i + 100).join("|"));
    if (!r.ok) throw new Error("opentopodata HTTP " + r.status);
    const j = await r.json();
    out.push(...j.results.map((x: { elevation: number | null }) => Math.max(0, x.elevation ?? 0)));
  }
  return JSON.stringify({ elevation: out });
}

async function musica(q: string) {
  const r = await fetch("https://itunes.apple.com/search?entity=song&limit=6&term=" + encodeURIComponent(q));
  const j = await r.json();
  // deno-lint-ignore no-explicit-any
  return JSON.stringify({ fonte: "apple", itens: (j.results || []).filter((t: any) => t.previewUrl).map((t: any) => ({ preview: t.previewUrl, titulo: t.trackName, artista: t.artistName, capa: t.artworkUrl60 })) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const acesso = await identificar(req);
  if (!acesso.ok) return negar(acesso.status, acesso.erro, cors);
  const bloqueio = await limitarTaxa(req, "earth-api", 240, cors);
  if (bloqueio) return bloqueio;

  const u = new URL(req.url), p = u.searchParams, rota = p.get("rota") || "";
  const num = (k: string) => Number(p.get(k));
  const celula = (k: string, casas: number) => Number(num(k).toFixed(casas));
  const json = (corpo: string, maxAge = 0) => new Response(corpo, { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": maxAge ? `private, max-age=${maxAge}` : "no-store" } });
  try {
    const lat = num("lat"), lon = num("lon");
    const coordsOk = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    switch (rota) {
      case "lugar":
        if (!coordsOk) break;
        return json(await lembrar(`l:${lat.toFixed(4)},${lon.toFixed(4)}`, 864e5, () => lugar(lat, lon)), 86400);
      case "vias": {
        if (!coordsOk) break;
        const a = celula("lat", 2), b = celula("lon", 2);
        return json(await lembrar(`v:${a},${b}`, 7 * 864e5, () => vias(a, b)), 86400);
      }
      case "onibus": {
        if (!coordsOk) break;
        const a = celula("lat", 2), b = celula("lon", 2);
        return json(await lembrar(`o:${a},${b}`, 7 * 864e5, () => onibus(a, b)), 86400);
      }
      case "avioes": {
        if (!coordsOk) break;
        const a = Math.round(lat * 2) / 2, b = Math.round(lon * 2) / 2;
        return json(await lembrar(`a:${a},${b}`, 8000, () => avioes(a, b)));
      }
      case "elevacao": {
        const lats = p.get("latitude") || "", lons = p.get("longitude") || "";
        if (!/^[-\d.,]+$/.test(lats) || !/^[-\d.,]+$/.test(lons) || lats.split(",").length > 400) break;
        return json(await lembrar(`e:${lats}|${lons}`, 30 * 864e5, () => elevacao(lats, lons)), 604800);
      }
      case "musica": {
        const q = (p.get("q") || "").slice(0, 80);
        if (!q) break;
        return json(await lembrar(`m:${q}`, 864e5, () => musica(q)), 3600);
      }
    }
    return negar(400, "rota_ou_parametros_invalidos", cors);
  } catch (e) {
    return negar(502, (e as Error).message.slice(0, 120), cors);
  }
});
