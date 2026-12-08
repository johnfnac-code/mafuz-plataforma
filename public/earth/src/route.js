// Rotas com trânsito ao vivo (Google Routes API), estilo "jogo":
//  - faixa sobre o relevo 3D colorida pela velocidade real (livre/lento/congestionado),
//    com pulsos de luz correndo no sentido da rota na velocidade do trânsito de cada trecho;
//  - rotas alternativas em cinza (com quanto tempo a mais/menos);
//  - origem e destino: sua localização → imóvel/lugar, ou pontos A e B marcados na régua;
//  - "Seguir rota": câmera de perseguição voa o trajeto inteiro;
//  - atualiza sozinha a cada 2 min enquanto o cartão está aberto (trânsito muda).
import * as THREE from 'three';
import { ctx, $, toast, openModal, fmtDist, haversine } from './core.js';
import { FINE } from './world.js';

const COL = { NORMAL: new THREE.Color('#2fbf71'), SLOW: new THREE.Color('#f2b33d'), TRAFFIC_JAM: new THREE.Color('#e5484d') };
const SPD = { NORMAL: 1, SLOW: .45, TRAFFIC_JAM: .15 };
const GRAY = new THREE.Color('#9aa3ad'), WALK = new THREE.Color('#4aa8ff');
function decode(str) {
  let i = 0, lat = 0, lng = 0; const out = [];
  while (i < str.length) {
    let b, s = 0, r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); lat += r & 1 ? ~(r >> 1) : r >> 1;
    s = 0; r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); lng += r & 1 ? ~(r >> 1) : r >> 1;
    out.push({ lat: lat / 1e5, lon: lng / 1e5 });
  }
  return out;
}
const VS = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float side; attribute vec3 rgt; attribute vec3 col; attribute float al; attribute float spd;
uniform float uW; varying vec3 vC; varying float vS, vA, vV;
void main(){ vC = col; vS = side; vA = al; vV = spd; vec3 p = position + rgt*side*uW; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
#include <logdepthbuf_vertex>
}`;
const FS = `#include <logdepthbuf_pars_fragment>
uniform float uOp, uT, uPulse, uW; varying vec3 vC; varying float vS, vA, vV; void main(){
#include <logdepthbuf_fragment>
float e = 1. - smoothstep(.55, 1., abs(vS));
// pulsos de luz: espaçados pela largura (visíveis de perto e do alto), correndo na velocidade do trecho
float L = max(uW * 9., 40.);
float ph = fract(vA / L - uT * vV * .9);
float pulse = smoothstep(.0, .06, ph) * (1. - smoothstep(.06, .32, ph)) * uPulse;
vec3 c = vC * (.75 + .45 * e) + vec3(1.) * pulse * .55 * (1. - abs(vS) * .6);
gl_FragColor = vec4(c, uOp * (.55 + .45 * e + pulse * .3)); }`;

export class Route {
  constructor() {
    this.group = new THREE.Group(); ctx.scene.add(this.group);
    this.pts = []; this.alts = [];
    const U = (w, op, pulse) => ({ uW: { value: w }, uOp: { value: op }, uT: { value: 0 }, uPulse: { value: pulse } });
    this.uniA = U(6, .95, 1); this.uniB = U(6, .22, 0); this.uniG = U(4, .55, 0);
    this.uniB.uT = this.uniA.uT; this.uniG.uT = this.uniA.uT;
    $('routeClose').onclick = () => this.clear();
    // botões extras no cartão: seguir a rota e alternativas
    const card = $('routeCard');
    const bar = document.createElement('div'); bar.className = 'rc-actions';
    bar.innerHTML = '<button class="btn btn-dark sm" id="rcFollow">▶ Seguir rota</button><span id="rcAlt"></span>';
    card.appendChild(bar);
    const st = document.createElement('style');
    st.textContent = '.rc-actions{display:flex;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap}.rc-actions span{font-size:11px;color:var(--muted)}';
    document.head.appendChild(st);
    $('rcFollow').onclick = () => this.follow ? this.stopFollow() : this.startFollow();
    ctx.recenterHooks.push(() => this.pts.length && this.build());
    addEventListener('keydown', e => { if (e.code === 'Escape' && this.follow) this.stopFollow(); });
  }
  clear() { this.stopFollow(); this.group.clear(); this.pts = []; this.alts = []; this.last = null; clearInterval(this.timer); $('routeCard').classList.remove('open'); }

  /** Calcula e desenha a rota. origin: null = sua localização (ou o ponto que você vê). */
  async to(dest, origin = null, mode = 'DRIVE', quiet = false) {
    const s = ctx.state;
    let originLbl = 'os pontos marcados';
    if (!origin) {
      origin = s.userLL; originLbl = 'sua localização';
      if (!origin) { origin = { lat: s.camLL.lat, lon: s.camLL.lon }; originLbl = 'o ponto que você está vendo'; }
    }
    if (haversine(origin, dest) < 60) { toast('Você já está aqui.'); return; }
    if (!quiet) toast(`Calculando rota a partir de ${originLbl}…`);
    this.last = { dest, origin, mode };
    try {
      const body = { origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lon } } }, destination: { location: { latLng: { latitude: dest.lat, longitude: dest.lon } } },
        travelMode: mode, polylineQuality: 'HIGH_QUALITY', languageCode: 'pt-BR', computeAlternativeRoutes: true };
      if (mode === 'DRIVE') Object.assign(body, { routingPreference: 'TRAFFIC_AWARE_OPTIMAL', extraComputations: ['TRAFFIC_ON_POLYLINE'] });
      const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': ctx.config.googleMapsApiKey, 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.travelAdvisory.speedReadingIntervals' },
        body: JSON.stringify(body)
      });
      const j = await r.json();
      if (!r.ok) {
        if (r.status === 403) return openModal(`<h3>Ative a Routes API</h3><p>A chave do Google funciona para o mapa 3D e para os lugares, mas a <b>Routes API</b> ainda não está ativada neste projeto do Google Cloud. Ative em <i>APIs e serviços → Biblioteca → Routes API</i> e tente de novo.</p><div class="mrow"><button class="btn btn-dark" data-close>Ok</button></div>`);
        throw new Error(j.error?.message || r.status);
      }
      const [rt, ...alts] = j.routes || []; if (!rt) return toast('Nenhuma rota encontrada.');
      const prep = (route, cor) => {
        const pts = decode(route.polyline.encodedPolyline).map(p => ({ ...p, h: null }));
        const cols = pts.map(() => cor || COL.NORMAL), spd = pts.map(() => 1);
        if (!cor) for (const iv of route.travelAdvisory?.speedReadingIntervals || []) for (let k = iv.startPolylinePointIndex || 0; k <= (iv.endPolylinePointIndex ?? 0) && k < cols.length; k++) { cols[k] = COL[iv.speed] || COL.NORMAL; spd[k] = SPD[iv.speed] ?? 1; }
        return { pts, cols, spd };
      };
      const main = prep(rt, mode === 'WALK' ? WALK : null);
      this.pts = main.pts; this.cols = main.cols; this.spd = main.spd;
      this.alts = alts.slice(0, 2).map(a => ({ ...prep(a, GRAY), dur: parseInt(a.duration) }));
      this.build();
      const dur = parseInt(rt.duration), stat = parseInt(rt.staticDuration || rt.duration), atraso = Math.max(0, dur - stat);
      $('rcEta').textContent = (mode === 'WALK' ? '🚶 ' : '') + Math.max(1, Math.round(dur / 60)) + ' min';
      $('rcDist').textContent = fmtDist(rt.distanceMeters);
      const lentos = main.spd.filter(v => v < 1).length / main.spd.length;
      $('rcDelay').textContent = mode === 'WALK' ? 'a pé, pelo caminho real' : atraso > 60 ? `+${Math.round(atraso / 60)} min por causa do trânsito agora` : lentos > .03 ? `Trechos lentos em ${Math.round(lentos * 100)}% do caminho` : 'Trânsito livre neste momento';
      $('rcAlt').textContent = this.alts.map(a => { const d = Math.round((a.dur - dur) / 60); return `alternativa ${d >= 0 ? '+' : ''}${d} min`; }).join(' · ');
      $('routeCard').classList.add('open');
      if (!quiet) this.frame();
      // trânsito muda: refaz a cada 2 min com o cartão aberto
      clearInterval(this.timer);
      if (mode === 'DRIVE') this.timer = setInterval(() => { if ($('routeCard').classList.contains('open') && !this.follow && this.last) this.to(this.last.dest, this.last.origin, this.last.mode, true); }, 120000);
    } catch (e) { console.warn('rota', e); toast('Não foi possível calcular a rota: ' + String(e.message).slice(0, 80)); }
  }

  mesh(pts, cols, spd, uni, uniB) {
    const { world, state } = ctx;
    const n = pts.length; if (n < 2) return null;
    const pos = new Float32Array(n * 6), rgt = new Float32Array(n * 6), side = new Float32Array(n * 2), col = new Float32Array(n * 6), al = new Float32Array(n * 2), sp = new Float32Array(n * 2), idx = [];
    // altura da via: o raio vertical pega telhado, árvore e o morro em cima de túnel. Rua não sobe
    // mais que ~12%: um envelope de rampa máxima (ida e volta) corta esses saltos e a faixa fica na rua
    const hh = pts.map(p => p.h ?? state.groundH), dd = [0];
    for (let i = 1; i < n; i++) dd.push(haversine(pts[i - 1], pts[i]));
    for (let i = 1; i < n; i++) hh[i] = Math.min(hh[i], hh[i - 1] + .12 * dd[i] + .3);
    for (let i = n - 2; i >= 0; i--) hh[i] = Math.min(hh[i], hh[i + 1] + .12 * dd[i + 1] + .3);
    const P = pts.map((p, i) => world.llToScene(p.lat, p.lon, hh[i] + 2));
    const up = new THREE.Vector3(), d = new THREE.Vector3(), r = new THREE.Vector3();
    let acc = 0;
    for (let i = 0; i < n; i++) {
      if (i) acc += P[i].distanceTo(P[i - 1]);
      d.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      world.upAt(P[i], up); r.crossVectors(d, up).normalize();
      for (const k of [0, 1]) { const o = i * 2 + k; pos.set([P[i].x, P[i].y, P[i].z], o * 3); rgt.set([r.x, r.y, r.z], o * 3); side[o] = k ? 1 : -1; const c = cols[i]; col.set([c.r, c.g, c.b], o * 3); al[o] = acc; sp[o] = spd[i]; }
      if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rgt', new THREE.BufferAttribute(rgt, 3));
    g.setAttribute('side', new THREE.BufferAttribute(side, 1)); g.setAttribute('col', new THREE.BufferAttribute(col, 3));
    g.setAttribute('al', new THREE.BufferAttribute(al, 1)); g.setAttribute('spd', new THREE.BufferAttribute(sp, 1)); g.setIndex(idx);
    const a = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    a.frustumCulled = false; a.renderOrder = uniB ? 7 : 6; this.group.add(a);
    if (uniB) { // "raio-x" fraco por trás dos prédios
      const b = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: uniB, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      b.frustumCulled = false; b.renderOrder = 8; this.group.add(b);
    }
    return { P, len: acc };
  }
  build() {
    this.group.clear();
    if (this.pts.length < 2) return;
    for (const a of this.alts) this.mesh(a.pts, a.cols, a.spd, this.uniG, null);
    const m = this.mesh(this.pts, this.cols, this.spd, this.uniA, this.uniB);
    this.P = m.P; this.len = m.len;
  }
  frame() {
    const p = this.pts, mid = p[Math.floor(p.length / 2)];
    let span = 0; for (const q of p) span = Math.max(span, haversine(mid, q));
    ctx.travel.flyTo({ lat: mid.lat, lon: mid.lon, dist: Math.min(1150, Math.max(700, span * 2.1)), pitch: -58, heading: ctx.state.heading });
  }

  // ---------- câmera seguindo a rota ----------
  startFollow() {
    if (!this.P || this.pts.length < 2) return;
    ctx.travel.cancel(); ctx.state.busy = true;
    this.follow = { s: 0, v: Math.min(260, Math.max(35, this.len / 28)), look: new THREE.Vector3() };
    $('rcFollow').textContent = '■ Parar';
    toast('Seguindo a rota · Esc para parar', 2500);
  }
  stopFollow() {
    if (!this.follow) return;
    this.follow = null; ctx.state.busy = false;
    $('rcFollow').textContent = '▶ Seguir rota';
  }
  pointAt(s, out) {
    const P = this.P; let acc = 0;
    for (let i = 1; i < P.length; i++) { const L = P[i].distanceTo(P[i - 1]); if (acc + L >= s) return out.lerpVectors(P[i - 1], P[i], (s - acc) / (L || 1)); acc += L; }
    return out.copy(P.at(-1));
  }
  updateFollow(dt) {
    const f = this.follow, cam = ctx.camera, w = ctx.world;
    f.s += f.v * dt * Math.min(1, .25 + f.s / 150); // arranca suave
    if (f.s >= this.len) { this.stopFollow(); toast('Chegou ao destino.'); return; }
    const alvo = this.pointAt(Math.min(this.len, f.s + 70), new THREE.Vector3());
    const atras = this.pointAt(Math.max(0, f.s - 60), new THREE.Vector3());
    const up = w.upAt(atras, new THREE.Vector3());
    const want = atras.clone().addScaledVector(up, 55 + f.v * .25);
    if (!f.started) { cam.position.copy(want); f.look.copy(alvo); f.started = true; }
    cam.position.lerp(want, 1 - Math.exp(-dt * 3));
    f.look.lerp(alvo, 1 - Math.exp(-dt * 4));
    cam.up.copy(up); cam.lookAt(f.look);
  }

  update(dt = .016) {
    if (!this.pts.length) return;
    const w = Math.min(Math.max(ctx.state.agl * .006, 4), 160);
    this.uniA.uW.value = this.uniB.uW.value = w; this.uniG.uW.value = w * .7;
    this.uniA.uT.value += dt;
    if (this.follow) this.updateFollow(dt);
    // refina alturas aos poucos (rota principal e alternativas)
    let budget = 10, changed = false;
    for (const lista of [this.pts, ...this.alts.map(a => a.pts)]) for (const p of lista) {
      if (budget <= 0) break;
      if (p.h != null && p.ok) continue;
      if (p.next && p.next > performance.now()) continue;
      budget--;
      const g = ctx.world.groundSample(p.lat, p.lon, p.h ?? ctx.state.groundH);
      if (g) { p.h = g.h; p.ok = g.r <= FINE; changed = true; if (!p.ok) p.next = performance.now() + 3000; } else p.next = performance.now() + 1500;
    }
    if (changed && (this._b = (this._b || 0) + 1) % 4 === 0) this.build();
  }
}
