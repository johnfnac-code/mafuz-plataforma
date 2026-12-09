// Marcadores DOM ancorados em lat/lon (nítidos em qualquer tela, clicáveis).
// A altura do solo de cada pin é descoberta aos poucos por raycast, conforme os
// tiles daquela área carregam (no máximo N por quadro, para não pesar).
import * as THREE from 'three';
import { ctx } from './core.js';
import { FINE } from './world.js';

const _v = new THREE.Vector3(), _c = new THREE.Vector3();

export class Pins {
  constructor() {
    this.root = document.getElementById('pins');
    this.items = new Map();
    this.kindOn = { place: true, imovel: false, bairro: true }; // imóveis só aparecem quando a camada é ligada
    this.queue = [];
    ctx.recenterHooks.push(() => this.items.forEach(p => this.place(p)));
  }
  add(p) {
    // p: { id, kind, lat, lon, h?, el, onClick, maxDist, minDist, lift, cluster }
    if (this.items.has(p.id)) this.remove(p.id);
    p.h ??= null; p.refinedAt = Infinity; p.pos = new THREE.Vector3(); p.lift ??= 0;
    p.el.classList.add('pin', 'off'); p.hidden = true; // só aparece depois de projetado
    if (p.onClick) p.el.addEventListener('click', e => { e.stopPropagation(); p.onClick(p); });
    this.root.appendChild(p.el);
    this.items.set(p.id, p);
    this.place(p);
    return p;
  }
  remove(id) { const p = this.items.get(id); if (p) { p.el.remove(); this.items.delete(id); } }
  clearKind(kind, filter) { [...this.items.values()].filter(p => p.kind === kind && (!filter || filter(p))).forEach(p => this.remove(p.id)); }
  place(p) { ctx.world.llToScene(p.lat, p.lon, (p.h ?? ctx.state.groundH) + p.lift, p.pos); }

  update() {
    const { camera, world, state } = ctx;
    camera.updateMatrixWorld();
    const W = innerWidth, H = innerHeight;
    // 1) refina alturas: pins próximos e ainda sem altura (ou vistos agora de mais perto)
    let budget = state.level === 'leve' ? 3 : 6;
    for (const p of this.items.values()) {
      if (budget <= 0) break;
      const d = camera.position.distanceTo(p.pos);
      if (d < 20000 && (p.h == null || (!p.fine && d < 2500)) && (!p.nextTry || p.nextTry < performance.now())) {
        budget--;
        const g = world.groundSample(p.lat, p.lon, p.h ?? state.groundH);
        if (g) { p.h = g.h; p.fine = g.r <= FINE; this.place(p); p.nextTry = performance.now() + 2500; }
        else p.nextTry = performance.now() + 900;
      }
    }
    // 2) projeta e posiciona; agrupa lugares próximos na tela
    const grid = new Map(), camH = state.camLL.h;
    for (const p of this.items.values()) {
      const on = this.kindOn[p.kind] && camH < (p.maxAlt ?? 9e9);
      const d = camera.position.distanceTo(p.pos);
      _c.copy(p.pos).applyMatrix4(camera.matrixWorldInverse);
      const vis = on && _c.z < -1 && d < (p.maxDist ?? 1e9) && d > (p.minDist ?? 0);
      if (!vis) { if (!p.hidden) { p.el.classList.add('off'); p.hidden = true; } continue; }
      _v.copy(p.pos).project(camera);
      const x = (_v.x * .5 + .5) * W, y = (-_v.y * .5 + .5) * H;
      if (x < -200 || x > W + 200 || y < -200 || y > H + 200) { if (!p.hidden) { p.el.classList.add('off'); p.hidden = true; } continue; }
      if (p.cluster) {
        const key = Math.floor(x / 46) + ':' + Math.floor(y / 46);
        const lead = grid.get(key);
        if (lead) { lead.n++; if (!p.hidden) { p.el.classList.add('off'); p.hidden = true; } continue; }
        grid.set(key, p); p.n = 0;
      }
      if (p.hidden) { p.el.classList.remove('off'); p.hidden = false; }
      p.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      p.el.style.zIndex = String(100000 - Math.round(d / 10));
      p.dist = d;
      p.onFrame?.(p, d);
    }
    for (const p of grid.values()) {
      const c = p.el.querySelector('.cnt');
      if (p.n > 0) { if (c) c.textContent = '+' + p.n; else p.el.insertAdjacentHTML('beforeend', `<span class="cnt">+${p.n}</span>`); }
      else if (c) c.remove();
    }
  }
}
