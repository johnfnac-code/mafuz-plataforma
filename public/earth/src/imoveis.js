// Imóveis da Windoor: pins com preço e faixa WSI, card com fotos e ações,
// voo cinematográfico até o imóvel, local exato ou aproximado (definido por
// quem anunciou), agendamento e "salvar" com login obrigatório.
import * as THREE from 'three';
import { ctx, $, fmtBRL, toast, openModal, emit, destination, bearing, haversine, store } from './core.js';
import { geocode } from './places.js';
import { auth, readHash, clearHashAction } from './auth.js';
import { FINE } from './world.js';

const BANDS = [[90, 'Diamante', 'var(--wsi-diamante)'], [75, 'Ouro', 'var(--wsi-ouro)'], [60, 'Prata', 'var(--wsi-prata)'], [0, 'Bronze', 'var(--wsi-bronze)']];
const band = w => BANDS.find(b => w >= b[0]);
// deslocamento determinístico (mesmo imóvel → mesmo ponto aproximado), 120–260 m
function fuzz(id, lat, lon) {
  let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const a = ((h >>> 0) % 360), d = 120 + ((h >>> 9) % 140);
  return destination({ lat, lon }, a, d);
}

export class Imoveis {
  constructor(pins) {
    this.pins = pins; this.list = []; this.sel = null; this.slide = 0;
    this.rings = new THREE.Group(); ctx.scene.add(this.rings);
    ctx.recenterHooks.push(() => this.placeRings());
    $('cardClose').onclick = () => this.close();
    addEventListener('keydown', e => { if (e.key === 'Escape') { this.close(); document.getElementById('placeCard').classList.remove('open'); } });
  }

  async load() {
    let data;
    try { data = ctx.config.catalogo ? { imoveis: await ctx.config.catalogo() } : await (await fetch(ctx.config.catalogUrl || 'data/imoveis.json', { cache: 'no-store' })).json(); }
    catch (e) { console.warn('catálogo', e); return; }
    const arr = data.imoveis || data;
    for (const im of arr) {
      let lat = im.lat, lon = im.lng ?? im.lon;
      if (lat == null || lon == null) {
        // sem coordenadas: usa o endereço
        try { const g = await geocode(im.endereco); if (g) { lat = g.lat; lon = g.lon; } } catch (e) { console.warn('geocode', im.endereco, e); }
      }
      if (lat == null) continue;
      im.real = { lat, lon };
      im.aprox = im.localizacao === 'aproximada';
      const p = im.aprox ? fuzz(im.id, lat, lon) : { lat, lon };
      im.lat = p.lat; im.lon = p.lon;
      this.list.push(im);
      this.addPin(im);
    }
    // lançamentos (catálogo de incorporadoras; aqui, exemplos)
    if (!ctx.config.catalogo) try {
      const L = await (await fetch('data/lancamentos.json', { cache: 'no-store' })).json();
      for (const l of L.lancamentos || []) {
        const aj = store('we_lanc_' + l.id); if (aj) { l.lat = aj.lat; l.lng = aj.lon; l.rot = aj.rot; } // posição ajustada no aparelho
        const im = { ...l, lon: l.lng, tipo: 'Lançamento', finalidade: 'venda', preco: l.preco_desde, lancamento: true, exemplo: true, wsi: null, real: { lat: l.lat, lon: l.lng } };
        this.list.push(im); this.addPin(im); ctx.vitrine?.holograma(im);
      }
    } catch (e) { console.warn('lançamentos', e); }
    // âncoras já encontradas (imóvel de exemplo em cima do prédio/casa certo)
    for (const im of this.list) { const a = !im.lancamento && store('we_anc2_' + im.id); if (a) { this.mover(im, a.lat, a.lon); im.anc = true; } }
    $('imvCount').textContent = this.list.length;
    this.placeRings();
  }

  addPin(im) {
    const el = document.createElement('div');
    const hov = () => { const h = el.querySelector('.hov'); if (h && ctx.vitrine) h.innerHTML = ctx.vitrine.hoverText(im); };
    el.addEventListener('mouseenter', hov);
    if (im.lancamento) {
      el.className = 'pin-lanc';
      el.innerHTML = `<i class="stem"></i><i class="dia"></i><div class="tag"><small>${im.fase.toUpperCase()}</small><span>${im.titulo} · a partir de ${fmtBRL(im.preco)}</span></div><div class="hov"></div>`;
      this.pins.add({ id: 'im:' + im.id, kind: 'imovel', lat: im.lat, lon: im.lon, el, maxDist: 12000, lift: 2, onClick: () => {
        if (matchMedia('(hover: none)').matches && !el.classList.contains('exp')) {
          document.querySelectorAll('.pin-lanc.exp').forEach(x => x.classList.remove('exp'));
          el.classList.add('exp'); hov(); return;
        }
        el.classList.remove('exp'); this.open(im);
      } });
      return;
    }
    el.className = 'pin-imv';
    const b = band(im.wsi || 0);
    el.innerHTML = `<i class="stem"></i><i class="foot"></i><div class="tag">${im.wsi != null ? `<span class="w" style="background:${b[2]}">${im.wsi}</span>` : ''}<span>${im.aprox ? '<span class="approx">≈ </span>' : ''}${fmtBRL(im.preco, im.finalidade === 'aluguel')}</span></div><div class="hov"></div>`;
    this.pins.add({ id: 'im:' + im.id, kind: 'imovel', lat: im.lat, lon: im.lon, el, maxDist: 12000, lift: 2,
      onFrame: (p, d) => p.el.classList.toggle('far', d > 6000),
      onClick: () => this.open(im) });
  }

  placeRings() {
    // anel translúcido no chão para localização aproximada
    this.rings.clear();
    for (const im of this.list) {
      if (!im.aprox) continue;
      const m = new THREE.Mesh(new THREE.RingGeometry(150, 260, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .14, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const c = new THREE.Mesh(new THREE.CircleGeometry(150, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .07, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const g = new THREE.Group(); g.add(m, c); g.userData.im = im; g.renderOrder = 1;
      this.rings.add(g);
    }
    this.updateRings();
  }
  updateRings() {
    const { world, state } = ctx;
    for (const g of this.rings.children) {
      const im = g.userData.im, pin = this.pins.items.get('im:' + im.id);
      const h = (pin?.h ?? state.groundH) + 3;
      world.llToScene(im.lat, im.lon, h, g.position);
      const b = world.basisAt(im.lat, im.lon);
      g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(b.E, b.N, b.U));
      // o anel é desenhado por cima de tudo: só faz sentido visto do alto
      const k = Math.min(1, Math.max(0, (state.agl - 250) / 650));
      g.children[0].material.opacity = .14 * k; g.children[1].material.opacity = .07 * k;
      g.visible = this.pins.kindOn.imovel && state.camLL.h < 40000 && k > 0;
    }
  }
  update() {
    if (this.rings.children.length && (this._t = (this._t || 0) + 1) % 10 === 0) this.updateRings();
    this.ancorar();
  }
  mover(im, lat, lon) {
    im.lat = lat; im.lon = lon;
    const p = this.pins.items.get('im:' + im.id); if (p) { p.lat = lat; p.lon = lon; p.h = null; p.fine = false; p.nextTry = 0; this.pins.place(p); }
  }
  /**
   * Imóveis de EXEMPLO em cima de construção de verdade: amostra uma grade de 9×9 pontos (±120 m)
   * nos tiles finos; altura de cada ponto acima do chão local (menor amostra a até 45 m dele).
   * Apartamento/cobertura → o prédio mais alto por perto (≥ 12 m); casa → construção baixa (3–14 m).
   * Imóveis reais mantêm o ponto do anunciante. Resultado salvo no aparelho.
   */
  ancorar() {
    const s = ctx.state; let budget = 5;
    for (const im of this.list) {
      if (!im.exemplo || im.lancamento || im.anc || im.real == null) continue;
      if (haversine(s.camLL, im.real) > 2500 || s.busy) continue;
      const j = im.ancJob || (im.ancJob = { pts: [], i: 0, espera: 0 });
      if (!j.pts.length) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const p = destination(im.real, 0, a * 30); const q = destination(p, 90, b * 30); j.pts.push({ lat: q.lat, lon: q.lon, a, b, h: null }); }
      if (j.espera > performance.now()) continue;
      while (budget > 0 && j.i < j.pts.length) {
        const p = j.pts[j.i]; budget--;
        const g = ctx.world.groundSample(p.lat, p.lon, s.groundH);
        if (!g || g.r > FINE) { j.espera = performance.now() + 2000; break; } // tile fino ainda não chegou
        p.h = g.h; j.i++;
      }
      if (j.i < j.pts.length) { if (budget <= 0) break; continue; }
      const alto = /Apartamento|Cobertura|Sala|Studio/.test(im.tipo);
      let melhor = null, nota = -Infinity;
      for (const p of j.pts) {
        let chao = p.h;
        for (const q of j.pts) if (Math.abs(q.a - p.a) <= 1.5 && Math.abs(q.b - p.b) <= 1.5) chao = Math.min(chao, q.h);
        const alt = p.h - chao, dist = Math.hypot(p.a, p.b) * 30;
        const n = alto ? (alt >= 12 ? alt - dist * .05 : -Infinity) : (alt >= 3 && alt <= 14 ? 10 - Math.abs(alt - 6) - dist * .03 : -Infinity);
        if (n > nota) { nota = n; melhor = p; }
      }
      im.anc = true;
      if (melhor) { this.mover(im, melhor.lat, melhor.lon); store('we_anc2_' + im.id, { lat: melhor.lat, lon: melhor.lon }); }
      break;
    }
  }

  byId(id) { return this.list.find(i => i.id === id); }

  open(im, { fly = true } = {}) {
    this.sel = im; this.slide = 0;
    document.querySelectorAll('.pin-imv.sel').forEach(e => e.classList.remove('sel'));
    this.pins.items.get('im:' + im.id)?.el.classList.add('sel');
    $('placeCard').classList.remove('open');
    // conteúdo
    const rent = im.finalidade === 'aluguel';
    $('cardEx').style.display = im.exemplo ? '' : 'none';
    $('cardKicker').textContent = `${im.tipo} · ${rent ? 'Aluguel' : 'Venda'} · ${im.bairro}, ${im.cidade}`;
    $('cardTitle').textContent = im.titulo;
    $('cardPrice').textContent = fmtBRL(im.preco, rent);
    const fair = $('cardFair');
    if (im.preco_justo && !rent) {
      const diff = (im.preco - im.preco_justo) / im.preco_justo * 100;
      fair.style.display = ''; fair.className = 'fair' + (diff > 2 ? ' acima' : '');
      fair.textContent = Math.abs(diff) <= 2 ? 'No preço justo' : diff < 0 ? `${Math.abs(diff).toFixed(0)}% abaixo do preço justo` : `${diff.toFixed(0)}% acima do preço justo`;
    } else fair.style.display = 'none';
    $('cardSpecs').innerHTML = im.lancamento
      ? `<li><b>${im.andares}</b>andares</li><li><b>${im.unidades}</b>unidades</li><li><b>${im.entrega}</b>entrega</li><li><b>${im.fase === 'Em obras' ? 'obra' : 'planta'}</b>fase</li>`
      : `<li><b>${im.area_m2}</b>m²</li><li><b>${im.quartos}</b>quartos</li><li><b>${im.suites ?? '—'}</b>suítes</li><li><b>${im.vagas}</b>vagas</li>`;
    $('cardLanc').style.display = im.lancamento ? '' : 'none';
    if (im.lancamento) { $('cardKicker').textContent = `${im.fase} · ${im.bairro}, ${im.cidade}`; $('cardPrice').textContent = 'a partir de ' + fmtBRL(im.preco); }
    $('cardLive').innerHTML = ctx.vitrine ? ctx.vitrine.liveHTML(im) : '';
    ctx.vitrine?.ligar(im);
    const b = band(im.wsi || 0);
    $('cardWsi').innerHTML = im.lancamento ? `<div class="txt"><b>${im.tipologias}</b> · ${im.resumo || ''}</div>` : im.wsi != null ? `<div class="ring" style="border:3px solid ${b[2]};color:${b[2]}">${im.wsi}</div><div class="txt"><b>WSI ${b[1]}</b> · nota de qualidade do imóvel (0 a 100), com base em localização, entorno e dados públicos. ${im.resumo || ''}</div>` : `<div class="txt">${im.resumo || ''}</div>`;
    const me = ctx.state.userLL ? ` · a ${(d => d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' km')(haversine(ctx.state.userLL, im.real))} de você` : '';
    $('cardLoc').textContent = (im.aprox ? 'Localização aproximada: o anunciante preferiu não exibir o endereço exato. O endereço é enviado após a visita ser confirmada.' : (im.endereco || '')) + me;
    // fotos (fallback: Street View só quando o local é exato)
    const fotos = (im.fotos || []).slice(0, 6);
    if (!fotos.length && !im.aprox) fotos.push(`https://maps.googleapis.com/maps/api/streetview?size=768x480&location=${im.lat},${im.lon}&fov=80&key=${ctx.config.googleMapsApiKey}`);
    $('cardSlides').innerHTML = fotos.map(f => `<div style="background-image:url('${f}')"></div>`).join('');
    $('cardDots').innerHTML = fotos.length > 1 ? fotos.map((_, i) => `<i data-i="${i}" class="${i ? '' : 'on'}"></i>`).join('') : '';
    $('cardDots').onclick = e => { const i = e.target.dataset.i; if (i != null) this.go(+i); };
    $('cardMedia').onclick = e => { if (e.target.closest('.card-dots')) return; this.go((this.slide + 1) % fotos.length); };
    this.nFotos = fotos.length; this.go(0);
    // ações
    this.paintSave();
    $('btnEnter').onclick = () => this.enter(im);
    $('btnVisit').onclick = () => ctx.config.whatsapp ? window.open(ctx.config.whatsapp(im), '_blank', 'noopener') : ctx.agenda?.abrir(im); // agendar SEM login: corretor → quando → confirmar
    $('btnSave').onclick = () => { if (!auth.require('salvar', im.id)) return; const on = auth.toggleSave(im.id); this.paintSave(); toast(on ? 'Imóvel salvo na sua conta' : 'Removido dos salvos'); emit('mafuz:salvar', { imovelId: im.id, salvo: on }); };
    $('btnRoute').onclick = () => ctx.route.to({ lat: im.real.lat, lon: im.real.lon, nome: im.titulo, aprox: im.aprox });
    $('card').classList.add('open');
    history.replaceState(null, '', '#imovel=' + encodeURIComponent(im.id));
    emit('windoor:imovel', { imovelId: im.id });
    if (fly) this.flyTo(im);
  }
  go(i) { this.slide = i; $('cardSlides').style.transform = `translateX(${-i * 100}%)`; [...$('cardDots').children].forEach((d, k) => d.classList.toggle('on', k === i)); }
  paintSave() { const on = this.sel && auth.logged() && auth.saved().has(this.sel.id); $('btnSave').classList.toggle('saved', !!on); }
  close() {
    $('card').classList.remove('open');
    document.querySelectorAll('.pin-imv.sel').forEach(e => e.classList.remove('sel'));
    if (ctx.travel.orbit) ctx.travel.cancel();
    this.sel = null;
    if (location.hash) history.replaceState(null, '', location.pathname);
  }

  flyTo(im, extra = {}) {
    const s = ctx.state, big = /Cobertura|Apartamento/.test(im.tipo);
    const dist = im.aprox ? 820 : big ? 330 : 270;
    const d = haversine(s.camLL, im);
    // chega pelo lado de onde a câmera vem; se já está perto, gira 35° para revelar o imóvel
    const heading = d > 400 ? bearing(s.camLL, im) : (s.heading + 35) % 360;
    // no desktop o card ocupa a direita: desloca o alvo para o imóvel ficar no terço esquerdo
    const pin = this.pins.items.get('im:' + im.id);
    const wide = innerWidth > 720;
    ctx.travel.flyTo({ lat: im.lat, lon: im.lon, h: pin?.h ?? null, dist, pitch: im.aprox ? -38 : -24, heading, orbit: true, orbitSpeed: 1.6,
      shift: wide ? .2 : 0, shiftDown: wide ? 0 : .22, ...extra });
  }

  enter(im) {
    emit('windoor:entrar', { imovelId: im.id });
    // Demonstração: o mesmo walkthrough (penthouse em splats, prévia do WHITE STONE/STUDIO) abre em
    // qualquer imóvel. Fica num iframe (three/Spark próprios) e o mundo para de desenhar enquanto isso.
    if (this.walk) return;
    const q = new URLSearchParams({ titulo: im.titulo, local: [im.bairro, im.cidade].filter(Boolean).join(', ') });
    const box = this.walk = document.createElement('div'); box.className = 'walk';
    box.innerHTML = `<iframe src="walkthrough.html?${q}" title="Entrar no imóvel" allow="fullscreen; xr-spatial-tracking"></iframe><div class="walk-veu">mafuz.</div>`;
    document.body.appendChild(box);
    requestAnimationFrame(() => box.classList.add('on'));
    const au = ctx.audio;
    setTimeout(() => {
      if (this.walk !== box) return;
      ctx.pausado = true;                                          // o mundo para de desenhar
      if (au?.master) au.master.gain.setTargetAtTime(0, au.ac.currentTime, .3);   // silencia a cidade (sem mudar a preferência)
    }, 700);
    const fechar = () => {
      if (this.walk !== box) return;
      removeEventListener('message', ouvir); this.walk = null;
      ctx.pausado = false; au?.setOn?.(ctx.state.sound);
      box.classList.remove('on'); setTimeout(() => box.remove(), 600);
    };
    const ouvir = e => {
      if (e.origin !== location.origin || e.source !== box.querySelector('iframe').contentWindow) return;
      const t = e.data?.windoor;
      if (t === 'walk-fechar') fechar();
      if (t === 'walk-agendar') { fechar(); setTimeout(() => ctx.agenda?.abrir(im), 350); }
    };
    addEventListener('message', ouvir);
  }

  schedule(im) {
    const dias = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() + i + 1); return d; });
    const horas = ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];
    let dSel = 0, hSel = null;
    const u = auth.user();
    openModal(`<h3>Agendar visita</h3><p>${im.titulo}<br><small style="color:var(--muted)">${u?.nome ? 'Olá, ' + u.nome.split(' ')[0] + '. ' : ''}Escolha o melhor dia e horário. O corretor confirma pelo WhatsApp oficial da MAFUZ.</small></p>
      <div class="days">${dias.map((d, i) => `<button data-d="${i}" class="${i ? '' : 'on'}">${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}<small>${d.getDate()}/${d.getMonth() + 1}</small></button>`).join('')}</div>
      <div class="hours">${horas.map(h => `<button data-h="${h}">${h}</button>`).join('')}</div>
      <div class="mrow"><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-dark" id="okVisit" disabled>Confirmar pedido</button></div>`, (box, close) => {
      box.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { dSel = +b.dataset.d; box.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x === b)); });
      box.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { hSel = b.dataset.h; box.querySelectorAll('[data-h]').forEach(x => x.classList.toggle('on', x === b)); box.querySelector('#okVisit').disabled = false; });
      box.querySelector('#okVisit').onclick = () => {
        const data = dias[dSel].toISOString().slice(0, 10);
        emit('windoor:agendar', { imovelId: im.id, data, hora: hSel });
        close(); toast(`Pedido enviado: ${dias[dSel].toLocaleDateString('pt-BR')} às ${hSel}. Você recebe a confirmação no WhatsApp.`, 4500);
      };
    });
  }

  /** Volta da criação de conta (ou link compartilhado): abre o imóvel e retoma a ação. */
  async resumeFromHash(arrived) {
    const { imovel, acao } = readHash();
    if (!imovel) return false;
    const im = this.byId(imovel); if (!im) return false;
    const retomar = acao && auth.logged();
    if (retomar) clearHashAction(im.id);
    // a ação pendente (agendar/salvar) acontece quando a câmera chega ao imóvel
    this.flyTo(im, { cancellable: false, onArrive: () => {
      arrived?.();
      if (!retomar) return;
      if (acao === 'agendar') this.schedule(im);
      if (acao === 'salvar') { if (!auth.saved().has(im.id)) auth.toggleSave(im.id); this.paintSave(); toast('Conta pronta. Imóvel salvo.'); }
    } });
    this.open(im, { fly: false });
    return true;
  }
}
