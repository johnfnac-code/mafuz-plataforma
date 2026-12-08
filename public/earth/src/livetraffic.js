// Trânsito REAL ao vivo (Google Routes API, TRAFFIC_ON_POLYLINE).
// Para cada corredor principal da área (data/corredores.json, gerado do OSM) pede
// a rota nos dois sentidos e recebe a velocidade real trecho a trecho
// (livre / lento / congestionado). Isso vira:
//  1) uma camada 3D colorida sobre as avenidas (como o trânsito do Google Maps);
//  2) o fator de velocidade dos carros simulados em cada rua (congestionou → anda devagar
//     e acumula carros, como na vida real).
// Orçamento: cache de 10 min por corredor, só consulta com a câmera na região e teto diário.
import * as THREE from 'three';
import { ctx, store, haversine, toast } from './core.js';

const TTL = 10 * 60000, DAILY_CAP = 360;
const SPEED = { NORMAL: 1, SLOW: .45, TRAFFIC_JAM: .16 };
const COR = { NORMAL: new THREE.Color('#2fbf71'), SLOW: new THREE.Color('#f2b33d'), TRAFFIC_JAM: new THREE.Color('#e5484d') };
const VS = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float side; attribute vec3 rgt; attribute vec3 col; uniform float uW; varying vec3 vC; varying float vS;
void main(){ vC = col; vS = side; vec3 p = position + rgt*side*uW; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
#include <logdepthbuf_vertex>
}`;
const FS = `#include <logdepthbuf_pars_fragment>
uniform float uOp; varying vec3 vC; varying float vS; void main(){
#include <logdepthbuf_fragment>
float e = 1. - smoothstep(.45, 1., abs(vS)); gl_FragColor = vec4(vC*(.8+.5*e), uOp*e); }`;

function decode(str) {
  let i = 0, lat = 0, lng = 0; const out = [];
  while (i < str.length) {
    let b, s = 0, r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); lat += r & 1 ? ~(r >> 1) : r >> 1;
    s = 0; r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); lng += r & 1 ? ~(r >> 1) : r >> 1;
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

export class LiveTraffic {
  constructor() {
    // começa desligado: o usuário liga no painel (e só então gastamos chamadas da Routes API)
    this.on = true; this.show = false; this.ready = false; this.lines = []; this.t = 0;
    this.group = new THREE.Group(); ctx.scene.add(this.group);
    this.U = { uW: { value: 4 }, uOp: { value: .85 } };
    this.status = 'aguardando';
    ctx.recenterHooks.push(() => this.build());
  }
  async load() {
    this.cor = await fetch('data/corredores.json').then(r => r.json());
    this.center = { lat: -19.977, lon: -43.942 };
    this.ready = true;
    this.refresh();
  }
  budgetOk() {
    const day = new Date().toISOString().slice(0, 10), b = store('we_tr_budget') || {};
    if (b.day !== day) { b.day = day; b.n = 0; }
    if (b.n >= DAILY_CAP) return false; b.n++; store('we_tr_budget', b); return true;
  }
  async fetchOne(c, dir) {
    const k = `we_tr1:${c.nome}:${dir}`, cached = store(k);
    if (cached && Date.now() - cached.t < TTL) return cached;
    if (!this.budgetOk()) return cached || null;
    const [o, d] = dir > 0 ? [c.a, c.b] : [c.b, c.a];
    const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': ctx.config.googleMapsApiKey, 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.polyline.encodedPolyline,routes.travelAdvisory.speedReadingIntervals' },
      body: JSON.stringify({ origin: { location: { latLng: { latitude: o[0], longitude: o[1] } } }, destination: { location: { latLng: { latitude: d[0], longitude: d[1] } } },
        travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', extraComputations: ['TRAFFIC_ON_POLYLINE'], polylineQuality: 'HIGH_QUALITY' })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || r.status);
    const rt = j.routes?.[0]; if (!rt) return null;
    const pts = decode(rt.polyline.encodedPolyline);
    const sp = pts.map(() => 'NORMAL');
    for (const iv of rt.travelAdvisory?.speedReadingIntervals || []) for (let i = iv.startPolylinePointIndex || 0; i <= (iv.endPolylinePointIndex ?? 0) && i < sp.length; i++) sp[i] = iv.speed || 'NORMAL';
    const data = { t: Date.now(), pts: pts.map((p, i) => [+p[0].toFixed(6), +p[1].toFixed(6), sp[i][0]]), dur: parseInt(rt.duration), stat: parseInt(rt.staticDuration || rt.duration) };
    store(k, data);
    return data;
  }
  async refresh() {
    if (!this.ready || !this.on || !this.show || this.busy) return;
    if (haversine(ctx.state.camLL, this.center) > 9000) return;
    this.busy = true;
    const lines = [];
    try {
      for (const c of this.cor) for (const dir of [1, -1]) {
        const d = await this.fetchOne(c, dir);
        if (d) lines.push({ nome: c.nome, ...d });
      }
      this.lines = lines; this.updated = Math.max(...lines.map(l => l.t));
      this.applyToTraffic(); this.build();
      const lentos = lines.reduce((a, l) => a + l.pts.filter(p => p[2] !== 'N').length, 0);
      const pior = lines.map(l => ({ nome: l.nome, k: l.dur / Math.max(1, l.stat) })).sort((a, b) => b.k - a.k)[0];
      this.status = lentos ? `${pior && pior.k > 1.05 ? pior.nome + ' +' + Math.round((pior.k - 1) * 100) + '%' : 'trechos lentos'}` : 'fluindo bem';
    } catch (e) { console.warn('trânsito ao vivo', e); this.status = 'indisponível'; if (!this._err) { this._err = true; toast('Trânsito ao vivo indisponível: ' + String(e.message).slice(0, 70)); } }
    this.busy = false;
  }
  /** Passa a velocidade real para os nós das ruas do trânsito simulado (nó mais próximo, até 22 m). */
  applyToTraffic() {
    const tr = ctx.traffic; if (!tr?.ready) return;
    if (!this.grid) {
      this.grid = new Map();
      tr.nodes.forEach((n, i) => { const k = Math.round(n.lat * 2000) + ':' + Math.round(n.lon * 2000); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(i); });
    }
    tr.nodes.forEach(n => n.live = null);
    for (const l of this.lines) for (const [lat, lon, s] of l.pts) {
      const ki = Math.round(lat * 2000), kj = Math.round(lon * 2000);
      let best = null, bd = 22;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of this.grid.get((ki + a) + ':' + (kj + b)) || []) {
        const d = haversine({ lat, lon }, tr.nodes[i]); if (d < bd) { bd = d; best = i; }
      }
      if (best != null) { const v = SPEED[{ N: 'NORMAL', S: 'SLOW', T: 'TRAFFIC_JAM' }[s]]; const n = tr.nodes[best]; n.live = n.live == null ? v : Math.min(n.live, v); }
    }
  }
  /** Faixas coloridas em 3D sobre as avenidas. */
  build() {
    this.group.clear();
    if (!this.lines.length) return;
    const w = ctx.world, s = ctx.state, up = new THREE.Vector3(), d = new THREE.Vector3(), r = new THREE.Vector3();
    for (const l of this.lines) {
      const n = l.pts.length; if (n < 2) continue;
      let last = s.groundH;
      // altura do asfalto na geometria exibida (raycast nos tiles); sem medida, usa o ponto anterior
      const P = l.pts.map(([lat, lon]) => { const g = w.groundSample(lat, lon, last); if (g) last = g.h; else { const d = ctx.terrain?.groundEll(lat, lon); if (d != null) last = d; } return w.llToScene(lat, lon, last + 1.5); });
      const pos = new Float32Array(n * 6), rgt = new Float32Array(n * 6), side = new Float32Array(n * 2), col = new Float32Array(n * 6), idx = [];
      for (let i = 0; i < n; i++) {
        d.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); w.upAt(P[i], up); r.crossVectors(d, up).normalize();
        const c = COR[{ N: 'NORMAL', S: 'SLOW', T: 'TRAFFIC_JAM' }[l.pts[i][2]]];
        for (const k of [0, 1]) { const o = i * 2 + k; pos.set([P[i].x + r.x * 3, P[i].y + r.y * 3, P[i].z + r.z * 3], o * 3); rgt.set([r.x, r.y, r.z], o * 3); side[o] = k ? 1 : -1; col.set([c.r, c.g, c.b], o * 3); }
        if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rgt', new THREE.BufferAttribute(rgt, 3));
      g.setAttribute('side', new THREE.BufferAttribute(side, 1)); g.setAttribute('col', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide, fog: false }));
      m.frustumCulled = false; m.renderOrder = 7; this.group.add(m);
    }
  }
  update(dt) {
    if (!this.ready) return;
    this.t += dt;
    if (this.t > 30) { this.t = 0; this.refresh(); }
    this.tb = (this.tb || 0) + dt; if (this.tb > 15 && this.lines.length && this.group.visible) { this.tb = 0; this.build(); } // re-cola no asfalto conforme o detalhe carrega
    if (this.lines.length && ctx.traffic?.ready && !this.grid) this.applyToTraffic(); // trânsito simulado carregou depois
    const s = ctx.state;
    // a faixa colorida aparece vista do alto; perto do chão, quem mostra o trânsito são os carros
    const k = Math.min(1, Math.max(0, (s.agl - 220) / 500));
    this.group.visible = this.show && this.on && k > 0 && !document.body.classList.contains('touring') && haversine(s.camLL, this.center) < 15000 && s.camLL.h < 40000;
    this.U.uW.value = Math.min(Math.max(s.agl * .005, 3.5), 60);
    this.U.uOp.value = .8 * k;
  }
  age() { return this.updated ? Math.round((Date.now() - this.updated) / 60000) : null; }
}
