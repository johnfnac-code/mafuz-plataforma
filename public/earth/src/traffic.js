// Trânsito na área premium (Vila da Serra e Belvedere): veículos modelados no
// Blender (assets/kit/veiculos.glb) rodando nas ruas reais do OpenStreetMap
// (data/vias.json), respeitando mão única e trocando de rua nos cruzamentos.
// Quantidade e velocidade seguem a hora local (pico 7–9h e 17–19h). À noite:
// faróis brancos na frente e lanternas vermelhas atrás (rios de luz).
// Carros seguem o modelo IDM (Intelligent Driver Model): distância segura, frenagem e
// arrancada → filas se formam de verdade nos trechos lentos do Google e nos cruzamentos ocupados.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, smooth, haversine, localHour, isTouch } from './core.js';
import { FINE } from './world.js';

const MAX = isTouch ? 300 : 600;
const PESO = [7, 6, 3.5, 2, .5, .2]; // avenidas concentram o trânsito
const DENS = [[0, .22], [5, .2], [6, .5], [7, .95], [9, 1], [10, .7], [16, .75], [17, 1], [19, .95], [20, .62], [22, .45], [23, .32], [24, .22]];
const FLOW = [[0, 1], [6, .95], [7, .55], [9, .5], [10, .8], [16, .75], [17, .5], [19, .55], [20, .85], [24, 1]];
const curve = (t, h) => { for (let i = 1; i < t.length; i++) if (h <= t[i][0]) { const [a, va] = t[i - 1], [b, vb] = t[i]; return va + (vb - va) * (h - a) / (b - a); } return t[0][1]; };
const CORES = [0xf2f2f2, 0xf2f2f2, 0xd9dadc, 0xb8bcc2, 0x9da3aa, 0x1b1d20, 0x1b1d20, 0x2b2f35, 0x5c6168, 0x8c1d22, 0x1f3f78, 0x7a6a55];
// frota (modelos do Blender: blender/kit_cidade.py) — peso na frota brasileira, comprimento, luzes e dinâmica
const TIPOS = [
  { nome: 'Hatch', p: 26, len: 3.9, luz: [1.95, 1.0], a: 1.7 },
  { nome: 'Sedan', p: 22, len: 4.6, luz: [2.3, 1.0], a: 1.6 },
  { nome: 'SUV', p: 20, len: 4.6, luz: [2.3, 1.15], a: 1.5 },
  { nome: 'Pickup', p: 8, len: 5.3, luz: [2.65, 1.1], a: 1.4 },
  { nome: 'Van', p: 5, len: 5.0, luz: [2.5, 1.2], a: 1.2, v: .92 },
  { nome: 'Moto', p: 12, len: 2.1, luz: [.8, .85], a: 2.4, v: 1.08 },
  { nome: 'Onibus', p: 4, len: 12, luz: [6.1, 1.3], a: 1.05, v: .8, bus: true }
];
const sorteiaTipo = () => { let r = Math.random() * TIPOS.reduce((a, t) => a + t.p, 0); for (let i = 0; i < TIPOS.length; i++) if ((r -= TIPOS[i].p) <= 0) return i; return 0; };
const TAXI = 0xf2c21b; // Rio: táxis amarelos
const IDM = { a: 1.6, b: 2.6, T: 1.25, s0: 2.4 }; // aceleração, frenagem confortável, tempo de seguimento, folga parado
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _z = new THREE.Vector3(), _c = new THREE.Color();

export class Traffic {
  constructor() { this.on = true; this.ready = false; this.cars = []; this.cur = 0; }

  async load() {
    const [vias, gltf] = await Promise.all([fetch('data/vias.json').then(r => r.json()), new GLTFLoader().loadAsync('assets/kit/veiculos.glb')]);
    this.setGraph(vias, { lat: -19.977, lon: -43.942 });
    this.loadMeshes(gltf);
    ctx.recenterHooks.push(() => this.nodes.forEach(n => n.h != null && ctx.world.llToScene(n.lat, n.lon, n.h, n.pos)));
    this.ready = true;
  }

  /** Troca o grafo de ruas (BH pré-gerado ou qualquer cidade via /api/vias). */
  setGraph(vias, center) {
    for (const c of this.cars) c.alive = false;
    this.segs = null; this.fila = null; this.cur = 0;
    this.nodes = vias.nodes.map(([lat, lon]) => ({ lat, lon, h: null, pos: new THREE.Vector3() }));
    this.ways = vias.ways.map(([n, c, ow, lanes, vmax, rb]) => ({ n, c, ow, lanes, vmax, rb }));
    // comprimento acumulado (m) de cada via, para medir distância entre carros na mesma faixa
    this.ways.forEach(w => { w.cum = [0]; for (let i = 1; i < w.n.length; i++) w.cum.push(w.cum[i - 1] + haversine(this.nodes[w.n[i - 1]], this.nodes[w.n[i]])); w.len = w.cum.at(-1); });
    // adjacência: nó → [(via, índice)]
    this.adj = new Map();
    this.ways.forEach((w, wi) => w.n.forEach((nd, i) => { if (!this.adj.has(nd)) this.adj.set(nd, []); this.adj.get(nd).push([wi, i]); }));
    // anéis de rotatória: vias rb ligadas por nós em comum → perímetro de cada anel (para medir voltas)
    const pai = this.ways.map((_, i) => i), raiz = i => pai[i] === i ? i : (pai[i] = raiz(pai[i]));
    for (const list of this.adj.values()) { const rbs = list.filter(([wi]) => this.ways[wi].rb); for (let k = 1; k < rbs.length; k++) pai[raiz(rbs[k][0])] = raiz(rbs[0][0]); }
    const perim = new Map(); this.ways.forEach((w, wi) => { if (w.rb) perim.set(raiz(wi), (perim.get(raiz(wi)) || 0) + w.len); });
    this.ways.forEach((w, wi) => { if (w.rb) { w.ring = raiz(wi); w.ringLen = perim.get(w.ring); } });
    this.center = center;
    this.taxi = center.lat > -23.1 && center.lat < -22.75 && center.lon > -43.8 && center.lon < -43.1;
    this.pw = vias.pw || [];
    ctx.pedestres?.setGraph(this);
  }

  /** Ruas de qualquer lugar: quando a câmera para longe da região atual, baixa as ruas de lá (OSM). */
  async loadRegion(lat, lon) {
    this.loadingRegion = true;
    try {
      const r = await fetch(`api/vias?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.ways?.length > 3) { this.setGraph(j, { lat: j.centro[0], lon: j.centro[1] }); this.regionKey = j.centro.join(); }
      else this.emptyKey = j.centro?.join();
    } catch (e) { console.warn('vias da região', e); this.nextRegionTry = performance.now() + 30000; }
    this.loadingRegion = false;
  }
  checkRegion() {
    const s = ctx.state;
    if (this.loadingRegion || s.busy || !s.ready || s.agl > 1500 || s.camLL.h > 60000 || (this.nextRegionTry || 0) > performance.now()) return;
    if (haversine(s.camLL, this.center) < 1800) return;
    const key = (Math.round(s.camLL.lat / .02) * .02) + ',' + (Math.round(s.camLL.lon / .02) * .02);
    if (key === this.emptyKey) return;
    // espera a câmera ficar ~2 s na região (não baixa nada no meio de um voo)
    if (this._rk !== key) { this._rk = key; this._rt = performance.now(); return; }
    if (performance.now() - this._rt > 2000) this.loadRegion(s.camLL.lat, s.camLL.lon);
  }

  loadMeshes(gltf) {
    // malhas instanciadas por tipo de veículo e por material
    this.types = [];
    const byName = {}; gltf.scene.traverse(o => { const k = o.name?.replace(/_\d+$/, ''); if (k && TIPOS.some(t => t.nome === k) && !byName[k]) byName[k] = o; });
    for (const { nome } of TIPOS) {
      const root = byName[nome]; const parts = [];
      if (!root) { this.types.push(parts); continue; }
      root.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone();
        if (/Farol/.test(mat.name)) { mat.emissive = new THREE.Color(1, .96, .88); this.farol = this.farol || []; this.farol.push(mat); }
        if (/Lanterna/.test(mat.name)) { mat.emissive = new THREE.Color(1, .06, .03); this.lant = this.lant || []; this.lant.push(mat); }
        const im = new THREE.InstancedMesh(o.geometry, mat, MAX);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0;
        if (/Carroceria/.test(mat.name)) { im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); this.bodies = this.bodies || []; }
        parts.push(im); ctx.scene.add(im);
      });
      this.types.push(parts);
    }
    // brilho dos faróis/lanternas à noite (pontos aditivos)
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.2, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    const mk = (col, n = MAX * 2) => {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      const p = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, color: col, vertexColors: true, size: 4, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }));
      p.frustumCulled = false; p.renderOrder = 9; ctx.scene.add(p); return p;
    };
    this.glowF = mk(0xfff1d6); this.glowR = mk(0xffffff);
    for (let i = 0; i < MAX; i++) this.cars.push({ alive: false, type: sorteiaTipo(), color: CORES[Math.floor(Math.random() * CORES.length)], k: .85 + Math.random() * .3, lane: Math.random() });
  }

  /** Mede a altura dos nós próximos da câmera (raycast nos tiles finos). */
  resolveNodes(budget) {
    const s = ctx.state, now = performance.now(), maxD = Math.max(2500, s.agl * 2.5);
    for (let k = 0; k < 120 && budget > 0; k++) {
      const n = this.nodes[this.cur = (this.cur + 1) % this.nodes.length];
      if ((n.h != null && n.fine) || (n.next && n.next > now)) continue;
      const dd = haversine(s.camLL, n);
      if (dd > maxD || (n.h != null && dd > 1400)) continue; // provisórios: refaz quando chega perto
      budget--;
      const g = ctx.world.groundSample(n.lat, n.lon, n.h ?? s.groundH);
      if (g && g.r <= 650) { n.h = g.h; n.fine = g.r <= FINE; ctx.world.llToScene(n.lat, n.lon, g.h, n.pos); if (!n.fine) n.next = now + 3000; } else n.next = now + 1500;
    }
  }
  ready2(nd) { return this.nodes[nd].h != null; }

  buildSegs() {
    // trechos ponderados por comprimento × importância da via
    this.segs = []; let acc = 0;
    this.ways.forEach((w, wi) => { for (let i = 0; i < w.n.length - 1; i++) {
      const A = this.nodes[w.n[i]], B = this.nodes[w.n[i + 1]];
      acc += haversine(A, B) * PESO[w.c] * (w.ow ? 1 : 1.6); this.segs.push([wi, i, acc]);
    } });
    this.segTot = acc;
  }
  pickSeg() {
    const r = Math.random() * this.segTot; let lo = 0, hi = this.segs.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.segs[m][2] < r) lo = m + 1; else hi = m; }
    return this.segs[lo];
  }
  /** Chave da faixa (via + sentido + faixa) e posição ao longo dela, em metros. */
  laneKey(wi, dir, lane) { const w = this.ways[wi], per = w.ow ? w.lanes : Math.max(1, Math.floor(w.lanes / 2)); return wi * 8 + (dir > 0 ? 0 : 4) + Math.min(3, Math.floor(lane * per)); }
  alongAt(wi, dir, i, t = 0) { const w = this.ways[wi], seg = Math.abs(w.cum[i + dir] - w.cum[i]) || 0; return (dir > 0 ? w.cum[i] : w.len - w.cum[i]) + t * seg; }
  /** Há carro na faixa entre [a - antes, a + depois] metros? (usa a fila do quadro atual) */
  occupied(key, a, antes, depois) { const l = this.fila?.get(key); if (!l) return false; for (const x of l) if (x.alive && x.along > a - antes && x.along < a + depois) return true; return false; }
  /** Ponto visível na tela agora? (para nunca nascer/sumir carro diante do usuário) */
  inView(pos, maxD = 1200) {
    const cam = ctx.camera; if (cam.position.distanceTo(pos) > maxD) return false;
    const v = pos.clone().project(cam); return v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
  }
  spawn(c) {
    // sorteia um trecho (avenidas pesam mais) com nós medidos, perto da câmera e FORA do campo de visão
    if (!this.segs) this.buildSegs();
    for (let t = 0; t < 40; t++) {
      const [wi, i] = this.pickSeg(), w = this.ways[wi];
      if (!this.ready2(w.n[i]) || !this.ready2(w.n[i + 1])) continue;
      const A = this.nodes[w.n[i]];
      if (haversine(ctx.state.camLL, A) > 2600 || this.inView(A.pos)) continue;
      const dir = w.ow === 1 ? 1 : w.ow === -1 ? -1 : (Math.random() < .5 ? 1 : -1);
      const lane = Math.random(), ii = dir > 0 ? i : i + 1, tt = Math.random();
      if (this.occupied(this.laneKey(wi, dir, lane), this.alongAt(wi, dir, ii, tt), 20, 20)) continue; // faixa ocupada: tenta outro lugar
      c.taxi = (TIPOS[c.type].nome === 'Sedan' || TIPOS[c.type].nome === 'Hatch') && Math.random() < .22;
      Object.assign(c, { alive: true, w: wi, i: dir > 0 ? i : i + 1, dir, t: Math.random(), rb: 0, fwd: null, dh: 0, v: null, gap: Infinity, stuck: 0 });
      c.lane = lane; c.i = ii; c.t = tt;
      return true;
    }
    return false;
  }
  /**
   * Chegou a um nó: escolhe o próximo trecho. A decisão acontece em TODO nó (não só
   * no fim da via): segue em frente (preferido), vira em cruzamentos e, em rotatórias,
   * a saída fica mais provável a cada nó percorrido e é forçada após ~1 volta.
   * Rua sem saída: faz o retorno (mão dupla) em vez de sumir.
   */
  advance(c) {
    const w = this.ways[c.w], ni = c.i + c.dir, nd = w.n[ni], opts = [];
    const onRb = !!w.rb;
    for (const [wi, idx] of this.adj.get(nd) || []) {
      const W = this.ways[wi];
      for (const d of [1, -1]) {
        if (W.ow && W.ow !== d) continue;
        const nx = idx + d; if (nx < 0 || nx >= W.n.length) continue;
        if (wi === c.w && d === -c.dir) continue; // sem meia-volta
        if (!this.ready2(W.n[nx])) continue;
        const segue = (wi === c.w && d === c.dir) || (onRb && W.rb && W.ring === w.ring); // anel dividido em várias vias = seguir no anel
        // quase uma volta completa: só valem as saídas (o anel não entra mais)
        if (onRb && W.rb && W.ring === w.ring && (c.rbD || 0) > (w.ringLen || 1e9) * .9) continue;
        let p;
        if (onRb && segue) p = c.rb < 2 ? 5 : Math.max(.02, 3 - c.rb * .45);   // dá a volta, mas não para sempre
        else if (onRb) p = W.rb ? .3 : 1.2 + c.rb * .6;                          // saídas da rotatória
        else if (segue) p = 4;                                                    // em frente
        else p = W.rb ? 2.5 : [2.4, 2.2, 1.8, 1.4, .8, .4][W.c];                 // conversões
        opts.push([wi, idx, d, p]);
      }
    }
    if (!opts.length) {
      if (onRb) return false; // rotatória sem saída (cortada na borda da região): sai de cena
      if (!w.ow && this.ready2(w.n[c.i])) { c.dir = -c.dir; c.i = ni; c.rb = 0; return true; } // retorno
      return false;
    }
    // descarta saídas com a entrada ocupada (alguém parado logo depois do cruzamento na mesma faixa)
    const livres = opts.filter(o => (o[0] === c.w && o[2] === c.dir) || !this.occupied(this.laneKey(o[0], o[2], c.lane), this.alongAt(o[0], o[2], o[1]), 3, TIPOS[c.type].len + 7)); // espaço do tamanho do veículo (ônibus 12 m)
    if (!livres.length) return 'wait';
    let tot = livres.reduce((x, o) => x + o[3], 0), r = Math.random() * tot;
    const o = livres.find(o => (r -= o[3]) <= 0) || livres[0];
    const W = this.ways[o[0]];
    c.rb = W.rb ? (W.ring === w.ring && w.rb ? c.rb + 1 : 1) : 0;
    c.w = o[0]; c.i = o[1]; c.dir = o[2]; return true;
  }

  update(dt) {
    if (!this.ready) return;
    if ((this._cr = (this._cr || 0) + 1) % 20 === 0) this.checkRegion();
    const s = ctx.state, look = ctx.look;
    const near = this.on && haversine(s.camLL, this.center) < 7000 && s.camLL.h < s.groundH + 9000;
    this.types.forEach(parts => parts.forEach(im => im.visible = near));
    this.glowF.visible = this.glowR.visible = near;
    if (!near) return;
    this.resolveNodes(s.level === 'leve' ? 6 : 14);
    const h = localHour(), dens = curve(DENS, h), flow = curve(FLOW, h);
    const target = Math.floor(MAX * dens * (s.level === 'leve' ? .6 : 1));
    const night = smooth(.15, .6, look.night);
    const counts = TIPOS.map(() => 0);
    const gf = this.glowF.geometry.attributes.position.array, gr = this.glowR.geometry.attributes.position.array;
    const gcF = this.glowF.geometry.attributes.color.array, gcR = this.glowR.geometry.attributes.color.array;
    let nG = 0, alive = 0, perto = 0; this._f = ((this._f || 0) + 1) % 30;
    // 1) quem está à frente de quem: carros agrupados por via + sentido + faixa, ordenados pela posição
    const fila = new Map();
    for (const c of this.cars) {
      if (!c.alive) continue;
      const w = this.ways[c.w], seg = Math.abs(w.cum[c.i + c.dir] - w.cum[c.i]) || 1;
      c.along = (c.dir > 0 ? w.cum[c.i] : w.len - w.cum[c.i]) + c.t * seg;
      const per = w.ow ? w.lanes : Math.max(1, Math.floor(w.lanes / 2));
      const k = c.w * 8 + (c.dir > 0 ? 0 : 4) + Math.min(3, Math.floor(c.lane * per));
      (fila.get(k) || fila.set(k, []).get(k)).push(c);
    }
    this.fila = fila;
    for (const lista of fila.values()) {
      lista.sort((a, b) => a.along - b.along);
      for (let i = 0; i < lista.length; i++) {
        const c = lista[i], L = lista[i + 1];
        if (L) { c.gap = L.along - c.along - (TIPOS[L.type].len + .4); c.vl = L.v || 0; } else { c.gap = Infinity; c.vl = 0; }
      }
    }
    for (let ci = 0; ci < this.cars.length; ci++) {
      const c = this.cars[ci];
      if (!c.alive) { if (alive < target && this.spawn(c)) { } else continue; }
      // acima da meta da hora: só remove quem está fora da tela
      if (alive >= target && !this.inView(this.nodes[this.ways[c.w].n[c.i]].pos)) { c.alive = false; continue; }
      // recicla quem ficou longe da câmera (a densidade acompanha você)
      if ((ci + this._f) % 30 === 0 && haversine(s.camLL, this.nodes[this.ways[c.w].n[c.i]]) > 3200) { c.alive = false; continue; }
      alive++;
      const w = this.ways[c.w], A = this.nodes[w.n[c.i]], B = this.nodes[w.n[c.i + c.dir]];
      if (!B || A.h == null || B.h == null) { c.alive = false; continue; }
      const segLen = Math.abs(w.cum[c.i + c.dir] - w.cum[c.i]) || 1;
      // velocidade desejada: real do Google quando há medição ao vivo neste trecho; senão, modelo por hora
      const live = A.live != null || B.live != null ? Math.min(A.live ?? 1, B.live ?? 1) : null;
      let v0 = Math.max(1, (w.vmax / 3.6) * (live ?? flow) * c.k * (TIPOS[c.type].v || 1));
      // freia antes de curva (pelo ângulo real do próximo trecho) e alivia chegando em cruzamento
      const rem0 = (1 - c.t) * segLen;
      if (rem0 < 35) {
        const iC = c.i + 2 * c.dir, C = iC >= 0 && iC < w.n.length ? this.nodes[w.n[iC]] : null;
        let vt = v0;
        if (C?.h != null) {
          _d.subVectors(B.pos, A.pos).normalize(); _z.subVectors(C.pos, B.pos).normalize();
          const ang = Math.acos(Math.max(-1, Math.min(1, _d.dot(_z))));          // 0 = reto, π/2 = esquina
          vt = Math.min(vt, Math.max(4.5, v0 * (1 - ang / 1.9)));
        }
        if ((this.adj.get(w.n[c.i + c.dir])?.length || 0) > 2) vt = Math.min(vt, w.c <= 1 ? 14 : w.c <= 3 ? 10 : 7.5);
        v0 = Math.min(v0, vt + (v0 - vt) * (rem0 / 35));                         // aproximação gradual
      }
      if (c.v == null) c.v = v0 * .7;
      let gap = c.gap ?? Infinity, vl = c.vl ?? v0;
      // IDM (Intelligent Driver Model): distância segura, frenagem e arrancada
      gap = Math.max(.1, gap);
      const v = c.v, sEst = IDM.s0 + Math.max(0, v * IDM.T + v * (v - vl) / (2 * Math.sqrt(IDM.a * IDM.b)));
      const aMax = TIPOS[c.type].a;
      const acc = Math.max(-8, Math.min(aMax, aMax * (1 - Math.pow(v / v0, 4) - (sEst / gap) ** 2)));
      c.v = Math.max(0, v + acc * dt);
      c.brake = acc < -1 || (c.v < .6 && gap < 15);
      // sobreposição residual (ex.: duas entradas no mesmo instante): recicla fora da tela depois de 4 s
      c.stuck = (c.gap ?? 0) < 0 && c.v < .3 ? (c.stuck || 0) + dt : 0;
      if (c.stuck > 4 && !this.inView(A.pos)) { c.alive = false; continue; }
      c.t += c.v * dt / segLen;
      c.rbD = w.rb ? (c.rbD || 0) + c.v * dt : 0; // metros rodados dentro da rotatória (1 volta = w.ringLen)
      while (c.t >= 1) {
        c.t -= 1; const r = this.advance(c);
        if (r === 'wait') { c.t = .999; c.v = 0; c.waitT = (c.waitT || 0) + dt; if (c.waitT > 20 && !this.inView(A.pos)) c.alive = false; break; } // cruzamento bloqueado: aguarda (fila real)
        c.waitT = 0;
        if (!r) { c.alive = false; break; }
      }
      if (!c.alive) continue;
      const W2 = this.ways[c.w], P = this.nodes[W2.n[c.i]], Q = this.nodes[W2.n[c.i + c.dir]];
      if (!Q || Q.h == null) { c.alive = false; continue; }
      if (c.lastSeg !== c.w * 1e4 + c.i) { c.lastSeg = c.w * 1e4 + c.i; c.dh = 0; }
      _d.subVectors(Q.pos, P.pos).normalize();
      // direção suavizada: o carro esterça nas curvas em vez de girar de uma vez no nó
      if (!c.fwd) c.fwd = _d.clone(); else { c.fwd.lerp(_d, Math.min(1, dt * 6)).normalize(); }
      _d.copy(c.fwd);
      _p.lerpVectors(P.pos, Q.pos, c.t);
      ctx.world.upAt(_p, _u);
      _r.crossVectors(_d, _u).normalize(); // direita (mão inglesa não: Brasil dirige à direita)
      const lanes = W2.lanes, lw = 3.1;
      // mão única: espalha nas faixas; mão dupla: usa a metade direita da via
      const per = W2.ow ? lanes : Math.max(1, Math.floor(lanes / 2));
      const off = W2.ow ? (Math.floor(c.lane * per) - (per - 1) / 2) * lw : (Math.floor(c.lane * per) + .5) * lw;
      _p.addScaledVector(_r, off);
      // corrige a altura pelo asfalto real (raycast distribuído: ~1 por carro a cada 30 quadros)
      if ((ci + this._f) % 30 === 0) { const gp = ctx.world.groundAt(_p, 30, 1500); if (gp) c.dh = gp.sub(_p).dot(_u); }
      _p.addScaledVector(_u, (c.dh || 0) + .05);
      _z.crossVectors(_d, _u).normalize();
      _m.makeBasis(_d, _u, _z).setPosition(_p);
      if (_p.distanceToSquared(ctx.camera.position) < 62500) perto += TIPOS[c.type].bus ? 2.5 : TIPOS[c.type].nome === 'Moto' ? 1.4 : 1; // som do trânsito
      const parts = this.types[c.type], k = counts[c.type]++;
      for (const im of parts) { im.setMatrixAt(k, _m); if (im.instanceColor) im.setColorAt(k, _c.setHex(this.taxi && c.taxi ? TAXI : c.color)); }
      if (night > .01 || c.brake) {
        const [L, hh] = TIPOS[c.type].luz;
        gf.set([_p.x + _d.x * L + _u.x * hh, _p.y + _d.y * L + _u.y * hh, _p.z + _d.z * L + _u.z * hh], nG * 3);
        gr.set([_p.x - _d.x * L + _u.x * hh, _p.y - _d.y * L + _u.y * hh, _p.z - _d.z * L + _u.z * hh], nG * 3);
        const k = night > .01 ? (c.brake ? 1 : .42) : .75; // freio acende forte; de dia só aparece freando
        gcR.set([k, k * .07, k * .03], nG * 3); gcF.set(night > .01 ? [1, 1, 1] : [0, 0, 0], nG * 3);
        nG++;
      }
    }
    this.types.forEach((parts, t) => parts.forEach(im => { im.count = counts[t]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }));
    this.glowF.geometry.setDrawRange(0, nG); this.glowR.geometry.setDrawRange(0, nG);
    this.glowF.geometry.attributes.position.needsUpdate = this.glowR.geometry.attributes.position.needsUpdate = true;
    this.glowF.geometry.attributes.color.needsUpdate = this.glowR.geometry.attributes.color.needsUpdate = true;
    this.glowF.material.opacity = night; this.glowR.material.opacity = 1;
    const sz = 7 + s.agl * .012; this.glowF.material.size = sz; this.glowR.material.size = sz * (night > .3 ? .9 : .32); // de dia: só o ponto da lanterna de freio
    (this.farol || []).forEach(m => m.emissiveIntensity = .3 + night * 6);
    (this.lant || []).forEach(m => m.emissiveIntensity = .4 + night * 5);
    this.alive = alive; this.perto = perto;
  }
}
