// Ônibus nas linhas reais (OpenStreetMap route=bus, via /api/onibus com cache), em qualquer cidade.
// Cada linha recebe ônibus espaçados pelo comprimento; eles seguem o trajeto real pela direita,
// param nos pontos (~400 m: desaceleram, esperam 8–15 s, arrancam), na cor da linha.
// Alturas pelos tiles finos (com o mesmo envelope de rampa das rotas: não sobem em telhado).
// Clique num ônibus: número e nome da linha. Modelo do Blender (veiculos.glb → Onibus).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, haversine, toast, isTouch, localHour } from './core.js';
import { FINE } from './world.js';

const MAX = isTouch ? 18 : 40;
const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color();

export class Onibus {
  constructor() {
    this.on = true; this.linhas = []; this.bus = []; this.partes = []; this.ready = false;
    new GLTFLoader().loadAsync('assets/kit/veiculos.glb').then(g => {
      let raiz = null; g.scene.traverse(o => { if (!raiz && o.name?.replace(/_\d+$/, '') === 'Onibus') raiz = o; });
      raiz?.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone(), n = (mat.name || '').replace(/\.\d+$/, '');
        if (n === 'Carroceria') mat.color.set(0xffffff);
        const im = new THREE.InstancedMesh(o.geometry, mat, MAX);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0;
        if (n === 'Carroceria') im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        ctx.scene.add(im); this.partes.push(im);
      });
      this.ready = true;
    }).catch(e => console.warn('ônibus', e));
    const el = ctx.renderer.domElement; let down = null; const rc = new THREE.Raycaster();
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', e => {
      if (!this.partes.length || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || ctx.measure?.active) return;
      rc.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), ctx.camera);
      const hit = rc.intersectObjects(this.partes, false)[0]; if (!hit) return;
      const b = this.vis?.[hit.instanceId]; if (!b) return;
      const L = this.linhas[b.li];
      toast(`🚌 Linha ${L.ref || '—'}${L.nome ? ' · ' + L.nome : ''}`, 4500);
    });
  }
  async carregar(c) {
    const key = c.lat.toFixed(2) + ',' + c.lon.toFixed(2); if (key === this.key || this.loading) return;
    this.loading = true; this.key = key;
    try {
      const r = await fetch(`api/onibus?lat=${c.lat}&lon=${c.lon}`); if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      this.linhas = j.linhas.map(l => {
        const pts = l.pts.map(([lat, lon]) => ({ lat, lon, h: null, ok: false })), cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
        const cor = /^#?[0-9a-f]{6}$/i.test(l.cor) ? parseInt(l.cor.replace('#', ''), 16) : 0x2b6cb0;
        return { ...l, pts, cum, len: cum.at(-1), cor, P: pts.map(() => new THREE.Vector3()) };
      }).filter(l => l.len > 400);
      // frota: um ônibus a cada ~1,3 km de linha (respeitando o máximo)
      this.bus = []; let tot = this.linhas.reduce((a, l) => a + l.len, 0);
      for (let li = 0; li < this.linhas.length; li++) {
        const L = this.linhas[li], n = Math.max(1, Math.round(L.len / 1300 * Math.min(1, MAX * 1300 / tot)));
        for (let k = 0; k < n && this.bus.length < MAX; k++) this.bus.push({ li, s: (k + Math.random() * .5) / n * L.len, v: 0, parada: 0, prox: 0, i: 0 });
      }
      for (const b of this.bus) b.prox = b.s + 150 + Math.random() * 300;
    } catch (e) { console.warn('linhas de ônibus', e); this.key = null; }
    this.loading = false;
  }
  /** Alturas dos pontos das linhas perto da câmera (aos poucos) + envelope de rampa máxima. */
  alturas() {
    const s = ctx.state; let budget = isTouch ? 6 : 14;
    for (const L of this.linhas) {
      let mudou = false;
      for (let i = 0; i < L.pts.length && budget > 0; i++) {
        const p = L.pts[i]; if (p.ok || (p.next || 0) > performance.now()) continue;
        if (haversine(s.camLL, p) > 2500) { p.next = performance.now() + 4000; continue; }
        budget--;
        const g = ctx.world.groundSample(p.lat, p.lon, p.h ?? s.groundH);
        if (g) { p.h = g.h; p.ok = g.r <= FINE; mudou = true; if (!p.ok) p.next = performance.now() + 3000; } else p.next = performance.now() + 1500;
      }
      if (mudou) {
        const n = L.pts.length, hh = L.pts.map(p => p.h);
        for (let i = 1; i < n; i++) if (hh[i] != null && hh[i - 1] != null) hh[i] = Math.min(hh[i], hh[i - 1] + .12 * (L.cum[i] - L.cum[i - 1]) + .3);
        for (let i = n - 2; i >= 0; i--) if (hh[i] != null && hh[i + 1] != null) hh[i] = Math.min(hh[i], hh[i + 1] + .12 * (L.cum[i + 1] - L.cum[i]) + .3);
        L.pts.forEach((p, i) => { if (hh[i] != null) ctx.world.llToScene(p.lat, p.lon, hh[i], L.P[i]); p.has = hh[i] != null; });
      }
      if (budget <= 0) break;
    }
  }
  update(dt) {
    const s = ctx.state, T = ctx.traffic;
    const near = this.on && this.ready && T?.ready && s.agl < 1500 && s.camLL.h < 60000 && haversine(s.camLL, T.center) < 4000;
    for (const im of this.partes) im.visible = near;
    if (!near) return;
    if (T.center) this.carregar(T.center);
    if ((this._k = (this._k || 0) + 1) % 2 === 0) this.alturas();
    const h = localHour(), vCruzeiro = (h >= 7 && h < 9.5) || (h >= 17 && h < 19.5) ? 6.5 : 10;
    let n = 0; this.vis = [];
    for (const b of this.bus) {
      const L = this.linhas[b.li]; if (!L) continue;
      // parada de ônibus: desacelera nos últimos 40 m, espera, arranca
      if (b.parada > 0) { b.parada -= dt; b.v = 0; if (b.parada <= 0) b.prox = b.s + 320 + Math.random() * 200; }
      else {
        const falta = b.prox - b.s, alvo = falta < 40 ? Math.max(.8, vCruzeiro * falta / 40) : vCruzeiro;
        b.v += Math.max(-1.6, Math.min(1.0, alvo - b.v)) * dt;
        b.s += b.v * dt;
        if (falta <= .5) { b.parada = 8 + Math.random() * 7; b.v = 0; }
      }
      if (b.s >= L.len) { b.s = 0; b.i = 0; b.prox = 300; }
      while (b.i < L.pts.length - 2 && L.cum[b.i + 1] < b.s) b.i++;
      while (b.i > 0 && L.cum[b.i] > b.s) b.i--;
      const A = L.pts[b.i], B = L.pts[b.i + 1]; if (!A.has || !B.has) continue;
      const t = (b.s - L.cum[b.i]) / ((L.cum[b.i + 1] - L.cum[b.i]) || 1);
      _a.copy(L.P[b.i]); _b.copy(L.P[b.i + 1]);
      _p.lerpVectors(_a, _b, t);
      if (ctx.camera.position.distanceTo(_p) > 2600) continue;
      ctx.world.upAt(_p, _u); _d.subVectors(_b, _a).normalize();
      if (!b.fwd) b.fwd = _d.clone(); else b.fwd.lerp(_d, Math.min(1, dt * 3)).normalize();
      _d.copy(b.fwd); _r.crossVectors(_d, _u).normalize();
      _p.addScaledVector(_r, 1.9).addScaledVector(_u, .05);
      _m.makeBasis(_d, _u, _r).setPosition(_p);
      for (const im of this.partes) { im.setMatrixAt(n, _m); if (im.instanceColor) im.setColorAt(n, _c.setHex(L.cor)); }
      this.vis[n++] = b;
    }
    for (const im of this.partes) { im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    this.count = n;
  }
}
