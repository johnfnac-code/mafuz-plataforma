// Régua de distância: toque em pontos do mapa (ou em pins) para medir.
// Mostra a distância em linha reta (e o desnível) com uma linha 3D e etiqueta;
// "De carro" / "A pé" calculam o trajeto real pela Routes API (com trânsito).
import * as THREE from 'three';
import { ctx, $, haversine, toast, fmtDist } from './core.js';

export class Measure {
  constructor(pins) {
    this.pins = pins; this.active = false; this.pts = [];
    this.line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 6, gapSize: 4, transparent: true, opacity: .95, depthTest: false, fog: false }));
    this.line.renderOrder = 12; this.line.frustumCulled = false; ctx.scene.add(this.line);
    ctx.recenterHooks.push(() => this.draw());
    $('btnMeasure').onclick = () => this.toggle();
    $('measureClose').onclick = () => this.toggle(false);
    $('mbClear').onclick = () => this.clear();
    $('mbCar').onclick = () => this.route('DRIVE');
    $('mbWalk').onclick = () => this.route('WALK');
    addEventListener('keydown', e => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'KeyM') this.toggle();
      if (e.code === 'Escape' && this.active) this.toggle(false);
    });
    // clique (sem arrastar) no mapa adiciona um ponto
    const el = ctx.renderer.domElement; let down = null;
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', e => {
      if (!this.active || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const p = ctx.world.raycastScreen(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
      if (p) { const ll = ctx.world.sceneToLL(p); this.add({ lat: ll.lat, lon: ll.lon, h: ll.h }); }
    });
    // clique em pins também vira ponto, enquanto a régua está ativa
    document.getElementById('pins').addEventListener('click', e => {
      if (!this.active) return;
      const pinEl = e.target.closest('.pin'); if (!pinEl) return;
      const p = [...this.pins.items.values()].find(q => q.el === pinEl); if (!p) return;
      e.stopPropagation(); e.preventDefault();
      this.add({ lat: p.lat, lon: p.lon, h: p.h ?? ctx.state.groundH, nome: p.data?.nome || p.el.textContent.trim().slice(0, 30) });
    }, true);
  }
  toggle(v = !this.active) {
    this.active = v;
    document.body.classList.toggle('measuring', v);
    $('btnMeasure').classList.toggle('on', v);
    $('measureBox').classList.toggle('open', v);
    if (v && !this.pts.length) $('mbHint').textContent = 'Toque em dois pontos do mapa ou em pins';
    if (!v) this.clear();
  }
  startFrom(p) { this.toggle(true); this.clear(); this.add({ ...p, h: null }); }
  clear() {
    this.pts = []; this.draw();
    this.pins.clearKind('measure');
    $('mbDist').textContent = '—'; $('mbSub').textContent = ''; $('mbHint').textContent = 'Toque em dois pontos do mapa ou em pins';
  }
  add(p) {
    if (p.h == null) p.h = ctx.world.groundHeight(p.lat, p.lon, ctx.state.groundH) ?? ctx.terrain?.groundEll(p.lat, p.lon) ?? ctx.state.groundH;
    this.pts.push(p);
    const el = document.createElement('div'); el.className = 'pin-measure';
    el.innerHTML = `<i></i><b>${String.fromCharCode(64 + this.pts.length)}${p.nome ? ' · ' + p.nome : ''}</b>`;
    this.pins.add({ id: 'mz:' + this.pts.length + ':' + Date.now(), kind: 'measure', lat: p.lat, lon: p.lon, h: p.h, el, lift: 2 });
    this.pins.kindOn.measure = true;
    this.draw(); this.paint();
  }
  draw() {
    const w = ctx.world;
    if (this.pts.length < 2) { this.line.visible = false; return; }
    const pos = [];
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1], n = 24;
      for (let k = 0; k <= n; k++) { // acompanha a curvatura e sobe um pouco no meio
        const t = k / n, lat = a.lat + (b.lat - a.lat) * t, lon = a.lon + (b.lon - a.lon) * t;
        const h = a.h + (b.h - a.h) * t + 6 + Math.sin(Math.PI * t) * Math.min(80, haversine(a, b) * .04);
        const v = w.llToScene(lat, lon, h); pos.push(v.x, v.y, v.z);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.line.geometry.dispose(); this.line.geometry = g; this.line.computeLineDistances(); this.line.visible = true;
  }
  paint() {
    if (this.pts.length < 2) { $('mbDist').textContent = '—'; $('mbHint').textContent = 'Agora toque no ponto B'; return; }
    let total = 0; for (let i = 1; i < this.pts.length; i++) total += haversine(this.pts[i - 1], this.pts[i]);
    const a = this.pts[0], b = this.pts.at(-1), dz = Math.round(b.h - a.h);
    $('mbDist').textContent = fmtDist(total);
    $('mbHint').textContent = this.pts.length > 2 ? `em linha reta · ${this.pts.length - 1} trechos` : 'em linha reta';
    const pe = Math.round(total * 1.3 / 80);
    $('mbSub').textContent = `${dz === 0 ? 'mesmo nível' : (dz > 0 ? '↑ ' : '↓ ') + Math.abs(dz) + ' m de desnível'} · ~${pe} min a pé (estimado)`;
    // etiqueta no meio do último trecho
    this.pins.clearKind('measure', p => p.id.startsWith('mzl'));
    const m = this.pts.at(-2), el = document.createElement('div'); el.className = 'pin-mlabel';
    el.innerHTML = `<span>${fmtDist(haversine(m, b))}</span>`;
    this.pins.add({ id: 'mzl' + Date.now(), kind: 'measure', lat: (m.lat + b.lat) / 2, lon: (m.lon + b.lon) / 2, h: (m.h + b.h) / 2 + 10, el });
  }
  async route(mode) {
    if (this.pts.length < 2) return toast('Marque dois pontos primeiro.');
    const a = this.pts[0], b = this.pts.at(-1);
    $('mbSub').textContent = 'Calculando trajeto real…';
    try {
      const body = { origin: { location: { latLng: { latitude: a.lat, longitude: a.lon } } }, destination: { location: { latLng: { latitude: b.lat, longitude: b.lon } } }, travelMode: mode, languageCode: 'pt-BR' };
      if (mode === 'DRIVE') body.routingPreference = 'TRAFFIC_AWARE';
      const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': ctx.config.googleMapsApiKey, 'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters' }, body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || r.status);
      const rt = j.routes?.[0]; if (!rt) throw new Error('sem rota');
      $('mbSub').textContent = `${mode === 'DRIVE' ? '🚗 De carro, com trânsito agora' : '🚶 A pé'}: ${Math.max(1, Math.round(parseInt(rt.duration) / 60))} min · ${fmtDist(rt.distanceMeters)} pelo caminho`;
      // desenha a rota inteira no mapa (trânsito por trecho, alternativas, "Seguir rota")
      ctx.route?.to({ lat: b.lat, lon: b.lon }, { lat: a.lat, lon: a.lon }, mode);
    } catch (e) { $('mbSub').textContent = 'Não deu para calcular: ' + String(e.message).slice(0, 60); }
  }
}
