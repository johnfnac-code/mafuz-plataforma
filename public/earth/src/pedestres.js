// Pedestres em qualquer cidade: caminham nas calçadas e calçadões do OpenStreetMap
// (highway=footway/pedestrian) e, onde não há calçada mapeada, ao lado das ruas.
// Modelos do Blender (blender/kit_cidade.py → assets/kit/pessoas.glb): homem, mulher de vestido,
// praia (bermuda e regata), com mochila e criança; cores de roupa, calça, pele e cabelo variam
// por pessoa. A passada (pernas e braços balançando) é animada no shader, sem custo de CPU.
// Dinâmica: velocidades diferentes, gente andando em dupla, paradas curtas (olhar vitrine,
// celular), afastamento lateral para não andarem na mesma linha.
// Usa o mesmo grafo do trânsito (traffic.js → setGraph), com as alturas já medidas nos tiles.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, haversine, localHour, isTouch } from './core.js';

const MAX = isTouch ? 120 : 280;
const DENS = [[0, .12], [5, .1], [6, .35], [8, .8], [12, 1], [17, 1], [19, .85], [21, .5], [23, .25], [24, .12]];
const curve = (t, h) => { for (let i = 1; i < t.length; i++) if (h <= t[i][0]) { const [a, va] = t[i - 1], [b, vb] = t[i]; return va + (vb - va) * (h - a) / (b - a); } return t[0][1]; };
// tipos do Blender: peso, altura do quadril (pivô das pernas), ombro (pivô dos braços), escala
const TIPOS = [
  { nome: 'P_Homem', p: 30, hip: .88, omb: 1.44 },
  { nome: 'P_Mulher', p: 28, hip: .88, omb: 1.44 },
  { nome: 'P_Praia', p: 16, hip: .88, omb: 1.44 },
  { nome: 'P_Mochila', p: 16, hip: .88, omb: 1.44 },
  { nome: 'P_Crianca', p: 10, hip: .88 * .64, omb: 1.44 * .64 }
];
const CORES = {
  Roupa: [0xf4f4f2, 0x1d1f24, 0x2c4a7a, 0x8f2b2b, 0x3e6b48, 0xd9c7a1, 0x6b6f76, 0xe8833a, 0x2a8c8c, 0xb7b9bd, 0xc94f7c, 0xf2d04b],
  Calca: [0x1f2a44, 0x2b2f35, 0x4a5a78, 0xc9b99a, 0x111214, 0x5b4a3a, 0x6d7480],
  Pele: [0xf1c8a8, 0xe0b08c, 0xc68e64, 0x9b6a45, 0x6e4529, 0x4a2e1c],
  Cabelo: [0x0e0a08, 0x2b1b10, 0x4a3020, 0x7a5532, 0xb89060, 0x8a8a8a],
  Sapato: [0x111111, 0xf2f2f2, 0x5b3a22, 0x2c4a7a]
};
const pickW = () => { let r = Math.random() * TIPOS.reduce((a, t) => a + t.p, 0); for (let i = 0; i < TIPOS.length; i++) if ((r -= TIPOS[i].p) <= 0) return i; return 0; };
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _z = new THREE.Vector3();

export class Pedestres {
  constructor() {
    this.on = true; this.ready = false; this.paths = []; this.walk = []; this.tipos = [];
    for (let i = 0; i < MAX; i++) {
      const cor = {}; for (const k in CORES) cor[k] = CORES[k][Math.floor(Math.random() * CORES[k].length)];
      this.walk.push({ alive: false, tipo: pickW(), v0: .95 + Math.random() * .6, ph: Math.random() * 6.28, cor, lat: (Math.random() - .5) * 2.2 });
    }
    new GLTFLoader().loadAsync('assets/kit/pessoas.glb').then(g => this.montar(g)).catch(e => console.warn('pessoas', e));
  }
  /** Uma malha instanciada por tipo e material; a passada é injetada no shader (fase por instância). */
  montar(gltf) {
    const raiz = {}; gltf.scene.traverse(o => { const k = o.name?.replace(/_\d+$/, ''); if (TIPOS.some(t => t.nome === k) && !raiz[k]) raiz[k] = o; });
    for (const T of TIPOS) {
      const partes = [], fase = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
      fase.setUsage(THREE.DynamicDrawUsage);
      raiz[T.nome]?.traverse(o => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone(); geo.setAttribute('aFase', fase);
        const mat = o.material.clone(); mat.roughness = .85; mat.metalness = 0;
        if (CORES[(mat.name || '').replace(/\.\d+$/, '')]) mat.color.set(0xffffff); // a cor vem por pessoa (instância)
        const U = { uHip: { value: T.hip }, uOmb: { value: T.omb } };
        mat.onBeforeCompile = sh => {
          Object.assign(sh.uniforms, U);
          sh.vertexShader = 'attribute vec2 aFase; uniform float uHip, uOmb;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
            // passada: pernas giram no quadril (frente/trás, opostas), braços no ombro ao contrário.
            // aFase.x = fase do passo; aFase.y = amplitude (0 parado, 1 andando)
            float lado = sign(transformed.x), amp = aFase.y, sw = sin(aFase.x);
            if (transformed.y < uHip && abs(transformed.x) < .2) {
              float a = sw * .42 * lado * amp, r = uHip - transformed.y;
              transformed.z += r * sin(a); transformed.y = uHip - r * cos(a);
            } else if (abs(transformed.x) > .2 && transformed.y < uOmb && transformed.y > uHip) {
              float a = -sw * .35 * lado * amp, r = uOmb - transformed.y;
              transformed.z += r * sin(a); transformed.y = uOmb - r * cos(a);
            }`);
        };
        const im = new THREE.InstancedMesh(geo, mat, MAX);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0;
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        im.userData.cor = (mat.name || '').replace(/\.\d+$/, '');
        ctx.scene.add(im); partes.push(im);
      });
      this.tipos.push({ partes, fase, n: 0 });
    }
    this.malhas = true;
  }

  /** Caminhos a partir do grafo do trânsito: calçadas do OSM + laterais das ruas locais. */
  setGraph(T) {
    this.T = T; this.paths = []; this.near = null;
    for (const w of this.walk) w.alive = false;
    const mk = (n, off) => {
      const cum = [0]; for (let i = 1; i < n.length; i++) cum.push(cum[i - 1] + haversine(T.nodes[n[i - 1]], T.nodes[n[i]]));
      if (cum.at(-1) > 15) this.paths.push({ n, off, cum, len: cum.at(-1) });
    };
    for (const n of T.pw || []) mk(n, 0);
    for (const w of T.ways) if (w.c >= 2 && !w.rb) { const off = (w.ow ? w.lanes : Math.max(2, w.lanes)) * 1.75 + 2.6; mk(w.n, off); mk(w.n, -off); }
    this.tot = this.paths.reduce((a, p) => a + p.len, 0);
    this.ready = this.paths.length > 0;
  }
  /** Caminhos perto da câmera (refeito a cada ~2 s); calçadas/calçadões pesam o dobro. */
  refreshNear() {
    const cam = ctx.state.camLL, N = this.T.nodes, lista = [];
    for (const p of this.paths) { const m = N[p.n[p.n.length >> 1]]; if (haversine(cam, m) < 550 + p.len / 2) lista.push(p); }
    this.near = lista; this.nearTot = lista.reduce((a, p) => a + p.len * (p.off ? 1 : 2), 0);
  }
  pick() {
    const L = this.near?.length ? this.near : this.paths, tot = this.near?.length ? this.nearTot : this.tot;
    let r = Math.random() * tot;
    for (const p of L) if ((r -= p.len * (L === this.near && !p.off ? 2 : 1)) <= 0) return p;
    return L[0];
  }
  /** Posição no caminho (m ao longo) → ponto na cena e direção. Falso se os nós ainda não têm altura. */
  at(w, out, dir) {
    const p = w.path, N = this.T.nodes; let i = w.i;
    while (i < p.n.length - 2 && p.cum[i + 1] < w.s) i++;
    while (i > 0 && p.cum[i] > w.s) i--;
    w.i = i;
    const A = N[p.n[i]], B = N[p.n[i + 1]];
    if (A.h == null || B.h == null) return false;
    const seg = p.cum[i + 1] - p.cum[i] || 1, t = (w.s - p.cum[i]) / seg;
    out.lerpVectors(A.pos, B.pos, Math.min(1, Math.max(0, t)));
    dir.subVectors(B.pos, A.pos).normalize();
    _r.crossVectors(dir, _u).normalize();
    out.addScaledVector(_r, p.off + w.lat * (p.off ? .5 : 1)); // cada um num lado da calçada
    return true;
  }
  spawn(w) {
    for (let k = 0; k < 25; k++) {
      const path = this.pick(), s0 = Math.random() * path.len;
      Object.assign(w, { path, s: s0, i: 0, dir: Math.random() < .5 ? 1 : -1, alive: true, pausa: 0, v: w.v0 });
      if (!this.at(w, _p, _d)) continue;
      const d = ctx.camera.position.distanceTo(_p);
      if (d > 650 || (d < 350 && this.T.inView(_p, 350))) continue; // nasce longe do olhar
      // às vezes vem acompanhado: o próximo livre vira dupla (mesmo passo, lado a lado)
      if (Math.random() < .3) {
        const par = this.walk.find(x => !x.alive);
        if (par) Object.assign(par, { path, s: s0 + (Math.random() - .5) * .6, i: 0, dir: w.dir, alive: true, pausa: 0, v: w.v0, lat: w.lat + (w.lat > 0 ? -.75 : .75) });
      }
      return true;
    }
    w.alive = false; return false;
  }
  update(dt) {
    const s = ctx.state, T = this.T;
    const near = this.on && this.ready && this.malhas && T?.on && s.agl < 600 && s.camLL.h < 60000 && haversine(s.camLL, T.center) < 4500;
    for (const t of this.tipos) for (const im of t.partes) im.visible = near;
    if (!near) return;
    ctx.world.upAt(ctx.camera.position, _u);
    if ((this._nr = (this._nr || 0) + 1) % 120 === 1) this.refreshNear();
    const alvo = Math.round(MAX * curve(DENS, localHour()) * (1 - Math.min(1, s.rain / 8) * .75));
    for (const t of this.tipos) t.n = 0;
    let vivos = 0;
    for (let i = 0; i < MAX; i++) {
      const w = this.walk[i];
      if (!w.alive) { if (vivos < alvo && (this._sp = (this._sp || 0) + 1) % 3 === 0) this.spawn(w); if (!w.alive) continue; }
      vivos++;
      // paradas curtas de vez em quando (celular, vitrine, conversa)
      if (w.pausa > 0) w.pausa -= dt; else if (Math.random() < dt * .012) w.pausa = 1.5 + Math.random() * 5;
      const anda = w.pausa > 0 ? 0 : 1;
      w.amp = (w.amp ?? 1) + (anda - (w.amp ?? 1)) * Math.min(1, dt * 4); // para e volta a andar sem tranco
      w.s += w.v * w.dir * dt * w.amp * (s.rain > 2 ? 1.3 : 1);
      if (w.s < 0 || w.s > w.path.len) { w.dir = -w.dir; w.s = Math.max(0, Math.min(w.path.len, w.s)); }
      if (!this.at(w, _p, _d)) { w.alive = false; continue; }
      const dist = ctx.camera.position.distanceTo(_p);
      if (dist > 800 || (vivos > alvo + 8 && dist > 300 && !T.inView(_p, 600))) { w.alive = false; continue; }
      if (w.dir < 0) _d.negate();
      w.ph += dt * w.v * 5.6 * w.amp;
      _p.addScaledVector(_u, Math.abs(Math.sin(w.ph)) * .035 * w.amp); // sobe-e-desce da passada
      _r.crossVectors(_d, _u).normalize();
      // legível de longe: cresce aos poucos a partir de 70 m (como nos jogos), sem exagero de perto
      const sc = Math.min(2.3, Math.max(1, dist / 70));
      _z.copy(_d).negate().multiplyScalar(sc);
      _m.makeBasis(_r.multiplyScalar(sc), _u.clone().multiplyScalar(sc), _z).setPosition(_p);
      const t = this.tipos[w.tipo]; if (!t) continue;
      const k = t.n++;
      t.fase.setXY(k, w.ph, w.amp);
      for (const im of t.partes) { im.setMatrixAt(k, _m); const c = w.cor[im.userData.cor]; if (c != null) im.setColorAt(k, _c.setHex(c)); else im.setColorAt(k, _c.setHex(0xffffff)); }
    }
    for (const t of this.tipos) {
      t.fase.needsUpdate = true;
      for (const im of t.partes) { im.count = t.n; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
    }
    this.alive = vivos;
  }
}
