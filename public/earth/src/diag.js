// Painel de diagnóstico (tecla ` ou botão "Diagnóstico"): mede o que importa para
// a sensação de jogo — FPS e p95 do quadro, custo por sistema, render, fila de
// tiles e LOD dinâmico, raycasts e cache do chão (GroundService), chamadas de API
// do dia e o tempo até o detalhe máximo depois de parar.
import { ctx, store } from './core.js';
import { FINE } from './world.js';

// conta chamadas de rede por serviço (para ver custo/abuso de API ao vivo)
const calls = {}; export const fails = {};
const origFetch = window.fetch.bind(window);
window.fetch = (u, o) => {
  try {
    const url = String(u?.url || u), k = /places\.googleapis.*searchNearby/.test(url) ? 'Places · lugares' : /places\.googleapis.*searchText/.test(url) ? 'Places · busca' : /places\.googleapis/.test(url) ? 'Places · detalhes/fotos' :
      /routes\.googleapis/.test(url) ? 'Routes' : /open-meteo/.test(url) ? 'Open-Meteo' : /tile\.googleapis.*root\.json/.test(url) ? 'Map Tiles · sessão' : null;
    if (k) { const d = new Date().toISOString().slice(0, 10), all = store('we_calls') || {}; if (all.d !== d) { all.d = d; all.c = {}; } all.c[k] = (all.c[k] || 0) + 1; store('we_calls', all); calls[k] = (calls[k] || 0) + 1; }
  } catch (e) { }
  const p = origFetch(u, o);
  // registra falhas por serviço (ex.: 429 = cota/limite por minuto estourado)
  p.then(r => { if (!r.ok) { const url = String(u?.url || u), host = url.includes('tile.googleapis') ? 'Map Tiles' : url.includes('open-meteo') ? 'Open-Meteo' : url.includes('places.') ? 'Places' : url.includes('routes.') ? 'Routes' : 'outro'; const k = host + ' ' + r.status; fails[k] = (fails[k] || 0) + 1; } }).catch(() => {});
  return p;
};

export class Diag {
  constructor() {
    this.on = false; this.frames = []; this.sys = {}; this.acc = {}; this.t = 0;
    this.el = document.createElement('div'); this.el.className = 'diag'; document.body.appendChild(this.el);
    addEventListener('keydown', e => { if (e.code === 'Backquote' && !/INPUT|TEXTAREA/.test(e.target.tagName)) this.toggle(); });
    this.still = null; this.lastFine = null;
  }
  toggle(v = !this.on) { this.on = v; this.el.classList.toggle('on', v); }
  /** Cronômetro por sistema: chamar mark(nome) depois de cada bloco do laço. */
  begin() { this.t0 = performance.now(); }
  mark(name) { const n = performance.now(); this.acc[name] = (this.acc[name] || 0) + (n - this.t0); this.t0 = n; }
  frame(dt) {
    this.frames.push(dt * 1000); if (this.frames.length > 240) this.frames.shift();
    this.n = (this.n || 0) + 1;
    // tempo até o detalhe máximo depois de parar
    const s = ctx.state, w = ctx.world;
    if (s.speed > 3 || s.busy) this.still = null;
    else if (!this.still) this.still = performance.now();
    if (this.still && !this.fineAt && (this.n % 10 === 0)) {
      const st = w.tiles.stats, g = w.groundSample(s.camLL.lat, s.camLL.lon, s.groundH);
      if (g && g.r <= FINE && st.downloading === 0 && st.parsing === 0) { this.lastFine = (performance.now() - this.still) / 1000; this.fineAt = true; }
    }
    if (!this.still) this.fineAt = false;
    if ((this.t += dt) < .5) return;
    // fecha a janela de meio segundo
    for (const k in this.acc) this.sys[k] = this.acc[k] / this.n; this.acc = {}; this.n = 0; this.t = 0;
    const rays = w.stats.rays, hits = w.stats.hits, miss = w.stats.miss; w.stats.rays = w.stats.hits = w.stats.miss = 0;
    this.rays = rays * 2; this.hit = hits + miss ? Math.round(hits / (hits + miss) * 100) : 0;
    if (this.on) this.paint();
  }
  paint() {
    const r = ctx.renderer, w = ctx.world, st = w.tiles.stats, s = ctx.state;
    const f = [...this.frames].sort((a, b) => a - b), avg = f.reduce((a, b) => a + b, 0) / f.length, p95 = f[Math.floor(f.length * .95)] || 0;
    const fps = 1000 / avg, cls = fps >= 55 ? 'ok' : fps >= 30 ? 'warn' : 'bad';
    const sys = Object.entries(this.sys).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div><span>${k}</span><b>${v.toFixed(2)} ms</b></div>`).join('');
    const hoje = (store('we_calls') || {}).c || {};
    const api = Object.entries(hoje).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('') || '<div><span>nenhuma</span></div>';
    const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : '—';
    this.el.innerHTML = `
      <div class="dg-h">Diagnóstico <small>tecla \`</small></div>
      <div class="dg-big ${cls}"><b>${fps.toFixed(0)}</b> FPS · ${avg.toFixed(1)} ms · p95 ${p95.toFixed(1)} ms</div>
      <div class="dg-sec">Por sistema (ms/quadro)</div>${sys}
      <div class="dg-sec">Render</div>
      <div><span>draw calls</span><b>${r.info.render.calls}</b></div><div><span>triângulos</span><b>${Math.round(r.info.render.triangles / 1000)}k</b></div>
      <div><span>geometrias · texturas</span><b>${r.info.memory.geometries} · ${r.info.memory.textures}</b></div>
      <div><span>qualidade · DPR</span><b>${s.level} · ${r.getPixelRatio().toFixed(2)}</b></div>
      <div class="dg-sec">Tiles (streaming)</div>
      <div><span>baixando · processando</span><b>${st.downloading} · ${st.parsing}</b></div>
      <div><span>visíveis · em cache</span><b>${st.visible} · ${st.inCache}</b></div>
      <div><span>erro alvo (LOD)</span><b>${w.tiles.errorTarget.toFixed(1)} (${w.lodK.toFixed(2)}×)</b></div>
      <div><span>pré-carga ativa</span><b>${[...w.preCams].map(x => x === w.destCam ? 'destino' : 'à frente').join(' + ') || '—'}</b></div>
      <div><span>memória dos tiles</span><b>${Math.round((w.tiles.lruCache.cachedBytes || 0) / 1048576)} / ${Math.round(w.tiles.lruCache.maxBytesSize / 1048576)} MB${w.press > 1.01 ? ' · alívio ' + w.press.toFixed(2) + '×' : ''}</b></div>
      <div><span>fila BVH</span><b>${w.bvhQueue.length}</b></div>
      <div><span>detalhe máx. após parar</span><b>${this.lastFine != null ? this.lastFine.toFixed(1) + ' s' : '—'}</b></div>
      <div class="dg-sec">Chão (GroundService)</div>
      <div><span>raycasts/s</span><b>${this.rays}</b></div><div><span>cache acerto</span><b>${this.hit}%</b></div>
      <div><span>altura do solo · AGL</span><b>${Math.round(s.groundH)} · ${Math.round(s.agl)} m</b></div>
      <div class="dg-sec">APIs hoje</div>${api}${Object.keys(fails).length ? '<div class="dg-sec">Falhas nesta sessão</div>' + Object.entries(fails).map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join('') : ''}
      <div><span>memória JS</span><b>${mem}</b></div>`;
  }
}
