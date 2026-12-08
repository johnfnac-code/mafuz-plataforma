// Relevo de referência (DEM) ao redor da câmera, pela API gratuita de elevação do
// Open-Meteo (Copernicus, ~90 m). Usado para saber a "altura acima do terreno" de
// qualquer ponto: as luzes da cidade só acendem em superfícies bem acima do relevo
// (prédios), nunca em encostas ou na mata rente ao chão; também serve de piso de
// segurança da câmera quando os tiles finos ainda não chegaram.
import * as THREE from 'three';
import { ctx, haversine, D2R, store } from './core.js';

const N = 10, SPAN = 3600; // grade 10×10 cobrindo 3,6 km

export class Terrain {
  constructor() {
    this.data = new Float32Array(N * N);
    this.tex = new THREE.DataTexture(new Uint16Array(N * N), N, N, THREE.RedFormat, THREE.HalfFloatType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    this.center = null; this.offset = 0; this.ready = false; this.busy = false;
    this.U = { uDemTex: { value: this.tex }, uDemCenter: { value: new THREE.Vector3() }, uDemE: { value: new THREE.Vector3(1, 0, 0) }, uDemN: { value: new THREE.Vector3(0, 0, -1) }, uDemSize: { value: SPAN }, uDemRef: { value: 0 }, uDemOn: { value: 0 } };
    ctx.recenterHooks.push(() => this.place());
  }
  async refresh() {
    const ll = ctx.state.camLL;
    if (this.busy || ctx.state.busy || (this.center && haversine(this.center, ll) < 1100) || ll.h > 40000) return; // não busca no meio de cinemáticas
    if (this.retryAt && Date.now() < this.retryAt) return; // recuo após falha (evita 429 do Open-Meteo)
    this.busy = true;
    try {
      // grade ancorada numa malha fixa de ~1,1 km (para reaproveitar o cache) e guardada 30 dias: o relevo não muda
      const c = { lat: Math.round(ll.lat * 100) / 100, lon: Math.round(ll.lon * 100) / 100 }, ck = 'we_dem1:' + c.lat + ':' + c.lon, hit = store(ck);
      if (hit && Date.now() - hit.t < 30 * 864e5 && hit.e?.length === N * N) { this.data.set(hit.e); this.center = c; this.upload(); this.place(); this.ready = true; this.busy = false; return; }
      const lats = [], lons = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const e = (i / (N - 1) - .5) * SPAN, n = (j / (N - 1) - .5) * SPAN;
        lats.push((c.lat + n / 110540).toFixed(5)); lons.push((c.lon + e / (111320 * Math.cos(c.lat * D2R))).toFixed(5));
      }
      const q = `latitude=${lats.join(',')}&longitude=${lons.join(',')}`;
      let r = Date.now() < (this.proxyAte || 0) ? null : await fetch('https://api.open-meteo.com/v1/elevation?' + q).catch(() => null);
      if (!r?.ok) { // Open-Meteo sobrecarregado: rota do servidor (outra fonte) e fica nela por 10 min
        if (r) this.proxyAte = Date.now() + 600000;
        r = await fetch('api/elevacao?' + q).catch(() => null);
      }
      if (!r?.ok) throw new Error('HTTP ' + r?.status);
      const j = await r.json();
      if (j.elevation?.length === N * N) {
        this.data.set(j.elevation); this.center = c; store(ck, { t: Date.now(), e: j.elevation }); this.upload(); this.place(); this.ready = true; this.fails = 0; this.retryAt = 0;
      }
    } catch (e) { console.warn('dem', e); this.fails = (this.fails || 0) + 1; this.retryAt = Date.now() + Math.min(300, 15 * 2 ** this.fails) * 1000; }
    this.busy = false;
  }
  /** Elevação (DEM, ortométrica) bilinear em lat/lon. */
  demAt(lat, lon) {
    if (!this.ready) return null;
    const e = (lon - this.center.lon) * 111320 * Math.cos(this.center.lat * D2R), n = (lat - this.center.lat) * 110540;
    const x = Math.min(N - 1.001, Math.max(0, (e / SPAN + .5) * (N - 1))), y = Math.min(N - 1.001, Math.max(0, (n / SPAN + .5) * (N - 1)));
    const i = Math.floor(x), k = Math.floor(y), fx = x - i, fy = y - k, d = this.data;
    const v = (a, b) => d[b * N + a];
    return (v(i, k) * (1 - fx) + v(i + 1, k) * fx) * (1 - fy) + (v(i, k + 1) * (1 - fx) + v(i + 1, k + 1) * fx) * fy;
  }
  /** Altura elipsoidal do terreno (DEM + desvio calibrado pelos tiles). */
  groundEll(lat, lon) { const d = this.demAt(lat, lon); return d == null ? null : d + this.offset; }
  upload() {
    // relevo local (amplitude da grade): em montanha o teto de voo sobe (ver ground.js)
    let mn = Infinity, mx = -Infinity; for (const v of this.data) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    this.relevo = mx - mn; this.altMedia = (mx + mn) / 2;
    const h = new Uint16Array(N * N);
    // relativo ao centro (o desvio de calibração entra só na referência uDemRef)
    for (let i = 0; i < N * N; i++) h[i] = THREE.DataUtils.toHalfFloat(this.data[i] - this.base());
    this.tex.image.data = h; this.tex.needsUpdate = true;
  }
  base() { return this.center ? this.data[Math.floor(N * N / 2)] : 0; }
  place() {
    if (!this.center) return;
    const w = ctx.world, b = w.basisAt(this.center.lat, this.center.lon);
    this.U.uDemCenter.value.copy(w.llToScene(this.center.lat, this.center.lon, 0));
    this.U.uDemE.value.copy(b.E); this.U.uDemN.value.copy(b.N);
    this._baseH = this.base() + this.offset;
  }
  update() {
    const s = ctx.state;
    if ((this._t = (this._t || 0) + 1) % 60 === 0) this.refresh();
    if (!this.ready) return;
    // calibra o desvio DEM→elipsoide com o chão medido nos tiles (geoide + erro do DEM)
    if (s.groundKnown && s.agl < 3000) {
      const d = this.demAt(s.camLL.lat, s.camLL.lon);
      if (d != null) { const off = s.groundH - d; if (Math.abs(off) < 80) this.offset += (off - this.offset) * .02; }
    }
    if ((this._u = (this._u || 0) + 1) % 120 === 0) this.place();
    // referência de altura no espaço do shader: dot(posição, up) do elipsoide 0 no centro, + base
    const up = ctx.city?.U.uWinUp.value || ctx.world.upAt(ctx.camera.position);
    this.U.uDemRef.value = this.U.uDemCenter.value.dot(up) + (this._baseH ?? 0);
    this.U.uDemOn.value = 1;
  }
}
