// Aviões ao vivo (ADS-B via adsb.lol, passando pelo servidor com cache compartilhado).
// Cada aeronave chega a cada ~10 s com posição, altitude geométrica (elipsoidal, como a cena),
// velocidade, rumo e razão de subida. Entre as atualizações ela voa por estimativa (dead
// reckoning) e a posição desenhada corrige devagar para a real — sem saltos. Inclina nas curvas
// (pela taxa de curva real) e arfa ao subir/descer. Modelos do Blender (blender/kit_ceu_mar.py):
// jato (linhas aéreas) e monomotor (aviação geral). Cor da pintura pela companhia (prefixo).
// Clique num avião: voo, altitude e velocidade.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, haversine, toast, isTouch, D2R } from './core.js';

const MAX = isTouch ? 40 : 90;
const CIA = { GLO: 0xff7a00, AZU: 0x1e5aa8, TAM: 0xd7192d, LAN: 0xd7192d, PTB: 0x0d6e3a, ONE: 0xd7192d, AAL: 0x9aa6b2, UAL: 0x1b3d8f, DAL: 0xc8102e, AFR: 0x0b1f5c, KLM: 0x00a1de, TAP: 0x2ca02c, IBE: 0xd81e05, ARG: 0x4fa3d9, CMP: 0x1d3c8f };
const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _q = new THREE.Quaternion();
const FT = .3048, KT = .514444;

export class Avioes {
  constructor() {
    this.on = true; this.ac = new Map(); this.tipos = []; this.ready = false; this.next = 0;
    new GLTFLoader().loadAsync('assets/kit/avioes.glb').then(g => this.montar(g)).catch(e => console.warn('aviões', e));
    // clique num avião → informações do voo
    const el = ctx.renderer.domElement; let down = null; const rc = new THREE.Raycaster();
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', e => {
      if (!this.ready || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || ctx.measure?.active) return;
      rc.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), ctx.camera);
      const hit = rc.intersectObjects(this.tipos.map(t => t.partes[0]).filter(Boolean), false)[0];
      if (!hit) return;
      const t = this.tipos.find(t => t.partes[0] === hit.object), a = t?.ids[hit.instanceId] && this.ac.get(t.ids[hit.instanceId]);
      if (a) toast(`✈ ${a.voo || a.id.toUpperCase()}${a.tipoAv ? ' · ' + a.tipoAv : ''} · ${a.solo ? 'em solo' : Math.round(a.alt).toLocaleString('pt-BR') + ' m'} · ${Math.round((a.gs || 0) * 3.6)} km/h`, 4500);
    });
  }
  montar(gltf) {
    const raiz = {}; gltf.scene.traverse(o => { const k = o.name?.replace(/_\d+$/, ''); if ((k === 'Jato' || k === 'Monomotor') && !raiz[k]) raiz[k] = o; });
    for (const nome of ['Jato', 'Monomotor']) {
      const partes = [];
      raiz[nome]?.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone(), n = (mat.name || '').replace(/\.\d+$/, '');
        if (n === 'Pintura') mat.color.set(0xffffff);
        if (n === 'Strobe') this.strobe = (this.strobe || []).concat(mat);
        if (/Nav|Strobe/.test(n)) mat.toneMapped = false;
        const im = new THREE.InstancedMesh(o.geometry, mat, MAX);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0;
        if (n === 'Pintura') im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        ctx.scene.add(im); partes.push(im);
      });
      this.tipos.push({ nome, partes, ids: [] });
    }
    this.ready = true;
  }
  async poll() {
    const s = ctx.state;
    try {
      const r = await fetch(`api/avioes?lat=${s.camLL.lat.toFixed(2)}&lon=${s.camLL.lon.toFixed(2)}`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), agora = performance.now() / 1000, vistos = new Set();
      for (const a of j.ac) {
        if (a.alt == null && !a.solo) continue;
        vistos.add(a.id);
        let x = this.ac.get(a.id);
        if (!x) { x = { id: a.id, cor: CIA[(a.voo || '').slice(0, 3)] ?? [0xffffff, 0x1e5aa8, 0xd7192d, 0x2b2f35][Math.floor(Math.random() * 4)] }; this.ac.set(a.id, x); }
        const jato = /^A[345]/.test(a.cat) || (a.gs || 0) > 180 || /^(A3|B7|E1|E2|A2)/.test(a.tipo || '');
        Object.assign(x, { voo: a.voo, tipoAv: a.tipo, solo: a.solo, jato, rlat: a.lat, rlon: a.lon,
          ralt: a.solo ? null : a.alt * FT, gs: (a.gs || 0) * KT, rumo: a.rumo ?? x.rumo ?? 0, vz: (a.vz || 0) * FT / 60, t0: agora - (a.idade || 0) });
        if (x.lat == null) { x.lat = a.lat; x.lon = a.lon; x.alt = x.ralt; x.hd = x.rumo; x.bank = 0; }
      }
      for (const id of this.ac.keys()) if (!vistos.has(id)) this.ac.delete(id);
      this.falhas = 0;
    } catch (e) { this.falhas = (this.falhas || 0) + 1; }
  }
  update(dt) {
    if (!this.ready) return;
    const s = ctx.state, agora = performance.now() / 1000;
    const vis = this.on && s.camLL.h < 80000;
    for (const t of this.tipos) for (const im of t.partes) im.visible = vis;
    if (!vis) return;
    if (agora > this.next && !document.hidden) { this.next = agora + (isTouch ? 15 : 10) * (1 + Math.min(4, this.falhas || 0)); this.poll(); }
    const w = ctx.world, cam = ctx.camera, R = 6371000;
    for (const t of this.tipos) t.n = 0;
    for (const x of this.ac.values()) {
      // posição estimada agora (rumo e velocidade reais) e correção suave da posição desenhada
      const el = Math.min(40, agora - x.t0), d = x.gs * el, rr = x.rumo * D2R;
      const elat = x.rlat + (d * Math.cos(rr)) / R / D2R, elon = x.rlon + (d * Math.sin(rr)) / (R * Math.cos(x.rlat * D2R)) / D2R;
      const k = Math.min(1, dt * .8);
      x.lat += (elat - x.lat) * k; x.lon += (elon - x.lon) * k;
      // avanço do quadro (para não "andar aos trancos" entre as correções)
      const hd0 = x.hd; let dh = ((x.rumo - x.hd + 540) % 360) - 180;
      x.hd = (x.hd + dh * Math.min(1, dt * 1.2) + 360) % 360;
      if (x.solo) { const g = w.groundSample(x.lat, x.lon, x.alt ?? s.groundH); x.alt = (g?.h ?? x.alt ?? s.groundH) + 2.5; }
      else { const ealt = x.ralt + x.vz * el; x.alt = x.alt == null ? ealt : x.alt + (ealt - x.alt) * k; }
      // inclinação nas curvas: tan(banco) = v·ω/g; arfagem pela razão de subida
      const omega = (((x.hd - hd0 + 540) % 360) - 180) * D2R / Math.max(dt, 1e-3);
      const bancoAlvo = x.solo ? 0 : Math.max(-.5, Math.min(.5, Math.atan(x.gs * omega / 9.81)));
      x.bank += (bancoAlvo - x.bank) * Math.min(1, dt * 1.5);
      const pitch = x.solo || x.gs < 1 ? 0 : Math.max(-.2, Math.min(.25, Math.atan2(x.vz, x.gs)));
      w.llToScene(x.lat, x.lon, x.alt, _p);
      const b = w.basisAt(x.lat, x.lon), hr = x.hd * D2R;
      _f.copy(b.N).multiplyScalar(Math.cos(hr)).addScaledVector(b.E, Math.sin(hr)).normalize();
      _u.copy(b.U); _r.crossVectors(_f, _u).normalize();
      _q.setFromAxisAngle(_r, pitch); _f.applyQuaternion(_q); _u.applyQuaternion(_q);
      _q.setFromAxisAngle(_f, x.bank); _u.applyQuaternion(_q); _r.crossVectors(_f, _u).normalize();
      // legível de longe (de verdade, um jato a 10 km vira um ponto): cresce com a distância
      const dist = cam.position.distanceTo(_p), sc = Math.min(5, Math.max(1, dist / 2500));
      _m.makeBasis(_f.multiplyScalar(sc), _u.multiplyScalar(sc), _r.multiplyScalar(sc)).setPosition(_p);
      const t = this.tipos[x.jato ? 0 : 1]; if (!t || t.n >= MAX) continue;
      const i = t.n++; t.ids[i] = x.id;
      for (const im of t.partes) { im.setMatrixAt(i, _m); if (im.instanceColor) im.setColorAt(i, _c.setHex(x.cor)); }
    }
    for (const t of this.tipos) for (const im of t.partes) { im.count = t.n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    // strobe piscando (duplo flash a cada 1,2 s) e luzes de navegação mais fortes à noite
    const ph = agora % 1.2, flash = ph < .05 || (ph > .15 && ph < .2) ? 1 : 0;
    for (const m of this.strobe || []) m.emissiveIntensity = flash * 14;
    this.count = this.ac.size;
  }
}
