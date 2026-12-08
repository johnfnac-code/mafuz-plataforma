// Apresentação guiada (≈ 2 min), conduzida pelo sistema e NAVEGÁVEL:
//  - "‹ Anterior" / "Próximo ›" na legenda, setas ← → do teclado e pontos clicáveis para ir a qualquer etapa;
//  - cada etapa leva a câmera ao seu próprio lugar (dá para pular para frente e para trás sem quebrar);
//  - pular no meio de um voo corta direto para a próxima etapa; "Encerrar" (ou Esc) devolve o controle.
// Roteiro: Nova Lima (boas-vindas, imóvel, lançamento holográfico, sol→noite, rota com trânsito)
// → Rio de Janeiro (cidade viva, cápsula rasante) → Alpes suíços (Matterhorn) → "agora é com você".
import { ctx, $, toast, haversine } from './core.js';
import { Weather } from './weather.js';

const VDS = { lat: -19.9794, lon: -43.9420 }, BHS = { lat: -19.9762, lon: -43.9450 };
const RIO = { lat: -22.9717, lon: -43.1840 }, LEME = { lat: -22.9640, lon: -43.1700 };
const ZERMATT = { lat: 45.9763, lon: 7.6586 }; // Matterhorn

export class Apresentacao {
  constructor() {
    this.ativo = false; this.i = 0;
    this.etapas = [
      { ttl: 'MAFUZ Earth', fn: () => this.boasVindas() },
      { ttl: 'Imóveis', fn: () => this.imovel() },
      { ttl: 'Lançamentos', fn: () => this.lancamento() },
      { ttl: 'Hora real', fn: () => this.noite() },
      { ttl: 'Rotas', fn: () => this.rota() },
      { ttl: 'Rio de Janeiro', fn: () => this.rio() },
      { ttl: 'Cápsula', fn: () => this.capsula() },
      { ttl: 'Alpes suíços', fn: () => this.alpes() },
      { ttl: 'Agora é com você', fn: () => this.fim() }
    ];
    this.montarControles();
    addEventListener('keydown', e => {
      if (!this.ativo) return;
      if (e.key === 'Escape') this.parar(true);
      if (e.key === 'ArrowRight') this.ir(this.i + 1);
      if (e.key === 'ArrowLeft') this.ir(this.i - 1);
    });
  }
  montarControles() {
    const box = $('apres'); if (!box) return;
    $('apresPular').textContent = 'Encerrar ✕';
    $('apresPular').onclick = () => this.parar(true);
    const nav = document.createElement('div'); nav.className = 'apres-nav';
    nav.innerHTML = `<button class="ap-prev" aria-label="Etapa anterior">‹ Anterior</button><div class="ap-dots">${this.etapas.map((e, i) => `<i data-i="${i}" title="${e.ttl}"></i>`).join('')}</div><button class="ap-next" aria-label="Próxima etapa">Próximo ›</button>`;
    box.appendChild(nav);
    nav.querySelector('.ap-prev').onclick = () => this.ir(this.i - 1);
    nav.querySelector('.ap-next').onclick = () => this.ir(this.i + 1);
    nav.querySelector('.ap-dots').onclick = e => { const d = e.target.closest('i'); if (d) this.ir(+d.dataset.i); };
    const css = document.createElement('style');
    css.textContent = `.apres-nav{display:flex;align-items:center;gap:10px;margin-top:2px}
      .apres-nav button{border:0;background:rgba(255,255,255,.14);color:#fff;font:inherit;font-size:13px;font-weight:600;padding:7px 14px;border-radius:999px;cursor:pointer}
      .apres-nav button:hover{background:rgba(255,255,255,.26)}.apres-nav .ap-next{margin-left:auto;background:#fff;color:#111}
      .ap-dots{display:flex;gap:6px;flex:1;justify-content:center}.ap-dots i{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.3);cursor:pointer;transition:all .25s}
      .ap-dots i.on{background:#fff;width:20px;border-radius:4px}.ap-dots i.feito{background:rgba(255,255,255,.65)}`;
    document.head.appendChild(css);
  }
  preparar() { this.legenda('Apresentação', 'Preparando o voo…'); }
  legenda(ttl, txt) {
    const box = $('apres'); if (!box) return;
    $('apresTtl').textContent = ttl; const t = $('apresTxt');
    t.style.opacity = 0; setTimeout(() => { t.textContent = txt; t.style.opacity = 1; }, 160);
    $('apresBar').style.width = Math.round((this.i + 1) / this.etapas.length * 100) + '%';
    box.querySelectorAll('.ap-dots i').forEach((d, k) => { d.classList.toggle('on', k === this.i); d.classList.toggle('feito', k < this.i); });
    box.classList.add('on');
  }
  /** Interrompido quando o usuário pula/volta de etapa ou encerra. */
  get cortado() { return this.pulou || this.salto != null; }
  espera(ms) { return new Promise(r => { const t0 = performance.now(), f = () => (this.cortado || performance.now() - t0 >= ms) ? r() : setTimeout(f, 80); f(); }); }
  voar(o) {
    if (this.cortado) return Promise.resolve();
    return new Promise(res => {
      const w = ctx.world;
      if (haversine(w.origin, o) > 50000) w.setOrigin(o.lat, o.lon);
      let ok = false; const fim = () => { if (!ok) { ok = true; res(); } };
      ctx.travel.flyTo({ cancellable: false, ...o, onArrive: () => { ctx.weather?.fetchReal(true); fim(); } });
      const vigia = () => { if (ok) return; if (this.cortado) { ctx.travel.cancel(); fim(); } else setTimeout(vigia, 100); }; vigia();
    });
  }
  /** Voo rasante e suave até o destino, a ~agl metros do chão, olhando à frente (cápsula). */
  planar(dest, dur, agl = 110) {
    if (this.cortado) return Promise.resolve();
    const c = ctx, w = c.world, ini = { lat: c.state.camLL.lat, lon: c.state.camLL.lon }, agl0 = Math.min(400, c.state.agl || agl);
    c.travel.cancel(); c.state.busy = true;
    let hg = null; const t0 = performance.now();
    return new Promise(res => {
      const f = () => {
        if (this.cortado) return res();
        const k = Math.min(1, (performance.now() - t0) / (dur * 1000)), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const lat = ini.lat + (dest.lat - ini.lat) * e, lon = ini.lon + (dest.lon - ini.lon) * e;
        const g = w.groundSample(lat, lon, c.state.groundH)?.h ?? c.state.groundH;
        hg = hg == null ? g : hg + (g - hg) * .06;
        const alt = agl0 + (agl - agl0) * Math.min(1, k * 4);
        w.llToScene(lat, lon, hg + alt, c.camera.position);
        const la = lat + (dest.lat - ini.lat) * .05, lo = lon + (dest.lon - ini.lon) * .05;
        c.camera.up.copy(w.upAt(c.camera.position)); c.camera.lookAt(w.llToScene(la, lo, hg + alt - 30)); c.camera.updateMatrixWorld();
        if (k >= 1) return res();
        requestAnimationFrame(f);
      };
      f();
    });
  }
  async hora(h, ms) {
    const sl = $('timeSlider'); if (!sl) return;
    const de = +sl.value, n = Math.max(1, Math.round(ms / 60));
    for (let i = 1; i <= n && !this.cortado; i++) { sl.value = de + (h - de) * (i / n); sl.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 60)); }
  }
  hoje(h) { const sl = $('timeSlider'); if (sl) { sl.value = h; sl.dispatchEvent(new Event('input')); } }
  async fuso(p) { const r = await Weather.probe(p.lat, p.lon).catch(() => null); if (r) { ctx.state.utcOffset = r.utcOffset; ctx.state.tz = r.tz; } }
  /** Garante a câmera na região certa (para dá para pular etapas em qualquer ordem). */
  async emNovaLima() { if (haversine(ctx.state.camLL, VDS) > 15000) { await this.fuso(VDS); await this.voar({ lat: VDS.lat, lon: VDS.lon, dist: 900, pitch: -20, heading: 300 }); } }
  async noRio() { if (haversine(ctx.state.camLL, RIO) > 15000) { await this.fuso(RIO); await this.voar({ lat: RIO.lat, lon: RIO.lon, h: null, guessH: 5, dist: 650, pitch: -20, heading: 200 }); } }

  // ------------------------------------------------------------------------- etapas
  async boasVindas() {
    this.legenda('MAFUZ Earth', 'O mundo real em 3D e ao vivo: sol, clima, trânsito, pessoas e imóveis de verdade.');
    await this.emNovaLima(); this.hoje(10); await this.espera(5000);
  }
  async imovel() {
    const c = ctx, im = c.imoveis.byId('exemplo-vila-serra') || c.imoveis.list.find(i => !i.lancamento);
    this.legenda('Imóveis', 'Cada pin é um imóvel. Passe o mouse para uma prévia; toque para ver preço justo, quem está visitando agora e os corretores.');
    await this.emNovaLima();
    if (im) { c.imoveis.open(im); await this.espera(7500); c.imoveis.close(); }
  }
  async lancamento() {
    const c = ctx, L = c.imoveis.byId('lanc-aurora');
    this.legenda('Lançamentos', 'Lançamentos são pins dourados com maquete holográfica no terreno. Em obras, a parte construída fica sólida.');
    await this.emNovaLima();
    if (L) { c.imoveis.open(L); await this.espera(7500); c.imoveis.close(); }
  }
  async noite() {
    const c = ctx;
    this.legenda('Hora real', 'O sol, a lua, as estrelas e as luzes seguem a hora e a posição reais. Do pôr do sol à noite em segundos.');
    await this.emNovaLima();
    await this.voar({ lat: VDS.lat, lon: VDS.lon, dist: 900, pitch: -18, heading: 300, dur: 2.5 });
    const luz0 = c.city?.on; if (c.city) c.city.on = true;   // na noite da demonstração, acende os prédios
    await this.hora(18.4, 2800); await this.espera(1800); await this.hora(21, 2200); await this.espera(2600);
    if (c.city) c.city.on = !!luz0;
    this.hoje(9.5);
  }
  async rota() {
    const c = ctx;
    this.legenda('Rotas', 'Marque dois pontos e veja a rota com o trânsito de agora, trecho a trecho — e quanto leva às 8h.');
    await this.emNovaLima();
    await c.route?.to(BHS, VDS); await this.espera(7000); c.route?.clear();
  }
  async rio() {
    const c = ctx;
    this.legenda('Rio de Janeiro', 'Qualquer lugar do mundo. Mar com ondas e som, ônibus nas linhas reais, barcos, pedestres e aviões ao vivo.');
    await this.fuso(RIO);
    await this.voar({ lat: RIO.lat, lon: RIO.lon, h: null, guessH: 5, dist: 650, pitch: -20, heading: 200, dur: 9 });
    this.hoje(9);
    if (!c.state.sound) c.audio?.setOn(true);
    await this.espera(7000);
  }
  async capsula() {
    const c = ctx;
    this.legenda('Cápsula', 'Voe de cápsula, em terceira ou primeira pessoa — tecla C ou botão Cápsula.');
    await this.noRio();
    c.capsula?.alternar(1);
    await this.planar(LEME, 12, 110);
    await this.espera(1200);
    if (c.capsula?.modo) c.capsula.alternar(0);
    c.state.busy = false;
  }
  async alpes() {
    this.legenda('Alpes suíços', 'E até os Alpes: o Matterhorn com neve, luz e clima de agora.');
    await this.fuso(ZERMATT);
    await this.voar({ lat: ZERMATT.lat, lon: ZERMATT.lon, h: null, guessH: 4000, dist: 2600, pitch: -8, heading: 230, dur: 11 });
    await this.espera(6500);
  }
  async fim() {
    this.legenda('Agora é com você', 'Busque um lugar, fale "3 quartos perto do BH Shopping", trace sua rotina e chame um corretor. Bom voo.');
    await this.espera(5000);
  }

  // ------------------------------------------------------------------------- condução
  /** Vai para a etapa n (próxima, anterior ou um ponto clicado): corta o que está acontecendo. */
  ir(n) {
    if (!this.ativo) return;
    n = Math.max(0, Math.min(this.etapas.length - 1, n));
    if (n === this.i && this.salto == null) return;
    this.salto = n;
    ctx.imoveis?.close(); ctx.route?.clear?.();
    if (ctx.capsula?.modo) ctx.capsula.alternar(0);
  }
  async rodar() {
    if (this.ativo) return;
    this.ativo = true; this.pulou = false; this.salto = null; this.i = 0;
    const c = ctx; if (c.flight) c.flight.enabled = false;
    $('panel')?.classList.add('collapsed');
    while (!this.pulou && this.i < this.etapas.length) {
      this.salto = null;
      try { await this.etapas[this.i].fn(); } catch (e) { console.warn('apresentação', e); }
      if (this.pulou) break;
      if (this.salto != null) { this.i = this.salto; continue; }
      if (this.i === this.etapas.length - 1) break;
      this.i++;
    }
    this.parar(false);
  }
  parar(pulou) {
    if (!this.ativo) return;
    this.pulou = true; this.ativo = false; this.salto = null; ctx.state.apresentacao = false;
    $('apres')?.classList.remove('on');
    if (ctx.capsula?.modo) ctx.capsula.alternar(0);
    if (ctx.flight) ctx.flight.enabled = true;
    ctx.state.busy = false;
    toast(pulou ? 'Apresentação encerrada · você está no controle' : 'Você está no controle · W A S D / joystick para voar', 3500);
  }
}
