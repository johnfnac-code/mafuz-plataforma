// Barcos no mar (simulados: não há AIS aberto e gratuito). Só aparecem onde há mar de verdade
// (DEM ~0 m, a ≥ 300 m da costa), no nível do mar medido pelo ocean.js. Lancha rápida (proa
// levanta), veleiro lento, pesqueiro; balançam com as ondas (arfagem e rolagem) e deixam esteira
// proporcional à velocidade. Antes de bater na costa (DEM à frente) mudam de rumo para o mar aberto.
// Modelos do Blender (blender/kit_ceu_mar.py → barcos.glb).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, isTouch, D2R } from './core.js';

const MAX = isTouch ? 6 : 14;
const TIPOS = [
  { nome: 'Lancha', p: 45, v: [7, 13], esteira: 1.4 },
  { nome: 'Veleiro', p: 35, v: [2.2, 3.6], esteira: .5 },
  { nome: 'Pesqueiro', p: 20, v: [3, 4.5], esteira: .8 }
];
const CASCO = [0xf2f2f2, 0x1f3f78, 0xb02a2a, 0x2b2f35, 0x2a8c8c, 0xe8e0c8];
const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _c = new THREE.Color();
const sorteia = () => { let r = Math.random() * 100; for (let i = 0; i < TIPOS.length; i++) if ((r -= TIPOS[i].p) <= 0) return i; return 0; };

export class Barcos {
  constructor() {
    this.on = true; this.ready = false; this.tipos = []; this.b = [];
    for (let i = 0; i < MAX; i++) this.b.push({ vivo: false, tipo: sorteia(), cor: CASCO[Math.floor(Math.random() * CASCO.length)], ph: Math.random() * 6 });
    new GLTFLoader().loadAsync('assets/kit/barcos.glb').then(g => this.montar(g)).catch(e => console.warn('barcos', e));
    // esteira: triângulo que abre atrás do barco, branco com degradê (aditivo)
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
    const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
    const geo = new THREE.BufferGeometry();
    // no espaço do barco: x para trás (negativo), abre em y (lados), plano da água
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, .05, 0, -1, .05, -.36, -1, .05, .36], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([.5, 0, 0, 1, 1, 1], 2));
    this.wake = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), MAX);
    this.wake.frustumCulled = false; this.wake.count = 0; this.wake.renderOrder = 5; ctx.scene.add(this.wake);
  }
  montar(gltf) {
    const raiz = {}; gltf.scene.traverse(o => { const k = o.name?.replace(/_\d+$/, ''); if (TIPOS.some(t => t.nome === k) && !raiz[k]) raiz[k] = o; });
    for (const T of TIPOS) {
      const partes = [];
      raiz[T.nome]?.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone(), n = (mat.name || '').replace(/\.\d+$/, '');
        if (n === 'Casco') mat.color.set(0xffffff);
        const im = new THREE.InstancedMesh(o.geometry, mat, MAX);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0;
        if (n === 'Casco') im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        ctx.scene.add(im); partes.push(im);
      });
      this.tipos.push({ partes, n: 0 });
    }
    this.ready = true;
  }
  /** Mar aberto no ponto: DEM ~0 m nele e a 300 m em volta. */
  mar(lat, lon, folga = 300) {
    const T = ctx.terrain; const dl = folga / 110540, dn = folga / (111320 * Math.cos(lat * D2R));
    for (const [a, b] of [[0, 0], [dl, 0], [-dl, 0], [0, dn], [0, -dn]]) { const d = T.demAt(lat + a, lon + b); if (d == null || d > .3) return false; }
    return true;
  }
  spawn(b) {
    const s = ctx.state;
    for (let k = 0; k < 20; k++) {
      const ang = Math.random() * 6.283, d = 400 + Math.random() * 1800;
      const lat = s.camLL.lat + d * Math.cos(ang) / 110540, lon = s.camLL.lon + d * Math.sin(ang) / (111320 * Math.cos(s.camLL.lat * D2R));
      if (!this.mar(lat, lon)) continue;
      const T = TIPOS[b.tipo];
      return Object.assign(b, { vivo: true, lat, lon, rumo: Math.random() * 360, alvoRumo: Math.random() * 360, v: T.v[0] + Math.random() * (T.v[1] - T.v[0]), muda: 10 + Math.random() * 30 });
    }
    return false;
  }
  update(dt) {
    const s = ctx.state, O = ctx.ocean;
    const near = this.on && this.ready && O && O.seaFrac > 0 && O.seaH != null && ctx.terrain?.ready && s.agl < 1500 && s.camLL.h < 60000;
    for (const t of this.tipos) for (const im of t.partes) im.visible = near;
    this.wake.visible = near;
    if (!near) return;
    const w = ctx.world, t0 = performance.now() / 1000, alvo = Math.round(MAX * Math.min(1, O.seaFrac * 3));
    for (const t of this.tipos) t.n = 0;
    let nw = 0, vivos = 0;
    for (const b of this.b) {
      if (!b.vivo) { if (vivos < alvo && Math.random() < .05) this.spawn(b); if (!b.vivo) continue; }
      vivos++;
      // rumo: deriva devagar; costa à frente (80 m) → vira para o mar aberto
      if ((b.muda -= dt) < 0) { b.alvoRumo = (b.rumo + (Math.random() - .5) * 120 + 360) % 360; b.muda = 15 + Math.random() * 35; }
      const rr = b.rumo * D2R, la = b.lat + 80 * Math.cos(rr) / 110540, lo = b.lon + 80 * Math.sin(rr) / (111320 * Math.cos(b.lat * D2R));
      if (!this.mar(la, lo, 120)) { const sd = O.U.uSeaDir.value; b.alvoRumo = (Math.atan2(-sd.x, -sd.y) / D2R + (Math.random() - .5) * 60 + 360) % 360; }
      const dh = ((b.alvoRumo - b.rumo + 540) % 360) - 180;
      b.rumo = (b.rumo + Math.sign(dh) * Math.min(Math.abs(dh), dt * (b.tipo === 0 ? 12 : 6)) + 360) % 360;
      const r2 = b.rumo * D2R;
      b.lat += b.v * dt * Math.cos(r2) / 110540; b.lon += b.v * dt * Math.sin(r2) / (111320 * Math.cos(b.lat * D2R));
      w.llToScene(b.lat, b.lon, O.seaH, _p);
      if (ctx.camera.position.distanceTo(_p) > 3500) { b.vivo = false; continue; }
      // balanço nas ondas: arfagem e rolagem; a lancha levanta a proa em velocidade
      b.ph += dt;
      const T = TIPOS[b.tipo], arf = Math.sin(b.ph * 1.3) * .035 + (b.tipo === 0 ? .07 : 0), rol = Math.sin(b.ph * .9 + 1) * (b.tipo === 1 ? .09 : .05);
      const bs = w.basisAt(b.lat, b.lon);
      _f.copy(bs.N).multiplyScalar(Math.cos(r2)).addScaledVector(bs.E, Math.sin(r2)).normalize();
      _u.copy(bs.U); _r.crossVectors(_f, _u).normalize();
      _p.addScaledVector(_u, Math.sin(b.ph * 1.1) * .15);
      _q.setFromAxisAngle(_r, arf); _f.applyQuaternion(_q); _u.applyQuaternion(_q);
      _q.setFromAxisAngle(_f, rol); _u.applyQuaternion(_q); _r.crossVectors(_f, _u).normalize();
      _m.makeBasis(_f, _u, _r).setPosition(_p);
      const tp = this.tipos[b.tipo]; if (!tp) continue;
      const i = tp.n++;
      for (const im of tp.partes) { im.setMatrixAt(i, _m); if (im.instanceColor) im.setColorAt(i, _c.setHex(b.cor)); }
      // esteira atrás da popa, comprimento pela velocidade
      const L = b.v * 4.5 * T.esteira + 6;
      _f.copy(bs.N).multiplyScalar(Math.cos(r2)).addScaledVector(bs.E, Math.sin(r2)).normalize(); _u.copy(bs.U); _r.crossVectors(_f, _u).normalize();
      _p.addScaledVector(_f, -3);
      _m.makeBasis(_f.multiplyScalar(L), _u, _r.multiplyScalar(L)).setPosition(_p);
      this.wake.setMatrixAt(nw++, _m);
    }
    for (const t of this.tipos) for (const im of t.partes) { im.count = t.n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    this.wake.count = nw; this.wake.instanceMatrix.needsUpdate = true;
    this.count = vivos;
  }
}
