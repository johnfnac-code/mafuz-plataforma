// Painel operacional (canto superior esquerdo, retrátil): "aqui, agora",
// busca com teletransporte, controle do horário e do clima, camadas, qualidade.
import * as THREE from 'three';
import { ctx, $, now, localHour, fmtHour, toast, openModal, haversine, store, isTouch, destination } from './core.js';
import { CATS, svgIcon, searchText } from './places.js';
import { prepararVista } from './tours.js';
import { vistaBonita } from './travel.js';
import { wxLabel, wxIcon } from './weather.js';
import { sunPos } from './sky.js';

export class Panel {
  constructor({ weather, places, post, imoveis, premium, pins, audio, sky }) {
    Object.assign(this, { weather, places, post, imoveis, premium, pins, audio, sky });
    const p = $('panel');
    $('panelToggle').onclick = () => { const c = p.classList.toggle('collapsed'); $('panelToggle').setAttribute('aria-expanded', String(!c)); };

    // ---- busca / teletransporte ----
    const inp = $('searchIn'), res = $('searchRes');
    let results = [], sel = -1, deb;
    const render = () => { res.innerHTML = results.map((r, i) => `<li data-i="${i}" class="${i === sel ? 'sel' : ''}">${r.nome}<small>${r.end || ''}</small></li>`).join(''); res.classList.toggle('open', results.length > 0); };
    const go = r => { results = []; render(); inp.value = r.nome; inp.blur(); this.teleport(r); };
    inp.addEventListener('keydown', async e => {
      e.stopPropagation();
      if (e.key === 'ArrowDown') { sel = Math.min(results.length - 1, sel + 1); render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
      else if (e.key === 'Enter') {
        if (results[sel]) return go(results[sel]);
        const q = inp.value.trim(); if (q.length < 3) return;
        // frase de imóvel ("3 quartos perto do BH Shopping até 2 mi"): busca no catálogo
        if (ctx.rotina?.ehFrase(q)) { results = []; render(); inp.blur(); try { if (await ctx.rotina.frase(q)) return; } catch (err) { console.warn(err); } }
        try { results = await searchText(q); sel = 0; render(); if (results.length === 1) go(results[0]); if (!results.length) toast('Nada encontrado para “' + q + '”.'); }
        catch (err) { toast('Busca indisponível: ' + String(err.message).slice(0, 80)); }
      } else if (e.key === 'Escape') { results = []; render(); }
    });
    // sugestões depois de uma pausa na digitação (economiza chamadas)
    inp.addEventListener('input', () => {
      clearTimeout(deb); const q = inp.value.trim();
      if (q.length < 4 || ctx.rotina?.ehFrase(q)) { results = []; return render(); }
      deb = setTimeout(async () => { try { results = await searchText(q); sel = 0; render(); } catch (e) { } }, 900);
    });
    res.addEventListener('click', e => { const li = e.target.closest('li'); if (li) go(results[+li.dataset.i]); });

    // ---- horário ----
    const sl = $('timeSlider');
    sl.addEventListener('input', () => {
      const s = ctx.state; s.live = false; s.lapse = false; $('btnLapse').classList.remove('on');
      s.manualDate = this.dateAtLocalHour(+sl.value);
      this.paintLive();
    });
    $('btnNow').onclick = () => { ctx.state.live = true; ctx.state.lapse = false; $('btnLapse').classList.remove('on'); this.paintLive(); toast('De volta ao horário real'); };
    $('btnLapse').onclick = () => {
      const s = ctx.state; s.lapse = !s.lapse;
      if (s.lapse && s.live) { s.manualDate = new Date(); s.live = false; }
      $('btnLapse').classList.toggle('on', s.lapse); this.paintLive();
    };

    // ---- clima ----
    $('wxSeg').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      $('wxSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      this.weather.setMode(b.dataset.wx);
      this.syncWxSliders(); this.paintLive();
    });
    $('cloudSl').addEventListener('input', e => { this.weather.setManual(e.target.value / 100, null); this.markCustom(); });
    $('rainSl').addEventListener('input', e => { this.weather.setManual(null, +e.target.value); this.markCustom(); });

    // ---- camadas ----
    $('tgImoveis').onchange = e => { pins.kindOn.imovel = e.target.checked; imoveis.updateRings(); };
    $('tgPremium').onchange = e => { premium.on = e.target.checked; pins.kindOn.bairro = e.target.checked; };
    $('tgAvioes').onchange = e => { if (ctx.avioes) ctx.avioes.on = e.target.checked; };
    $('tgOnibus').onchange = e => { if (ctx.onibus) ctx.onibus.on = e.target.checked; };
    $('tgBarcos').onchange = e => { if (ctx.barcos) ctx.barcos.on = e.target.checked; };
    $('tgTraffic').onchange = e => { if (ctx.traffic) ctx.traffic.on = e.target.checked; if (ctx.pedestres) ctx.pedestres.on = e.target.checked; };
    $('tgLive').onchange = e => { if (ctx.live) { ctx.live.show = e.target.checked; if (e.target.checked) ctx.live.refresh(); } };
    $('tgCity').onchange = e => { if (ctx.city) ctx.city.on = e.target.checked; };
    $('tgTrees').onchange = e => { if (ctx.trees) ctx.trees.on = e.target.checked; };
    document.querySelectorAll('[data-tour]').forEach(b => b.onclick = e => { e.stopPropagation(); if (isTouch) $('panel').classList.add('collapsed'); ctx.tours?.play(b.dataset.tour); });
    $('plChips').innerHTML = CATS.map(c => `<button class="chip ${places.on.has(c.id) ? 'on' : ''}" data-c="${c.id}"><i style="background:${c.cor}">${svgIcon(c.icon).replace('<svg', '<svg width="11" height="11"')}</i>${c.nome}<span class="n" data-n="${c.id}"></span></button>`).join('');
    $('plChips').addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const on = !b.classList.contains('on'); b.classList.toggle('on', on); places.set(b.dataset.c, on);
      if (on && ctx.state.agl > 7000) toast('Aproxime-se (abaixo de 7 km) para ver os lugares.');
    });
    $('plAll').onclick = () => { places.setAll(true); $('plChips').querySelectorAll('.chip').forEach(b => b.classList.add('on')); };
    $('plNone').onclick = () => { places.setAll(false); $('plChips').querySelectorAll('.chip').forEach(b => b.classList.remove('on')); this.updateCounts(); };

    // ---- experiência ----
    $('qSeg').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      $('qSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      ctx.state.quality = b.dataset.q; store('we_quality', b.dataset.q);
      if (b.dataset.q !== 'auto') post.setLevel(b.dataset.q); else toast('Qualidade automática');
    });
    $('btnMe').onclick = () => this.goMe();
    $('btnCinema').onclick = e => { e.stopPropagation(); this.cinema(true); };
    $('btnSound').onclick = () => { audio.start(); audio.setOn(!ctx.state.sound); $('btnSound').textContent = 'Som: ' + (ctx.state.sound ? 'ligado' : 'desligado'); };
    $('btnHelp').onclick = () => this.help();
    $('btnDiag').onclick = () => ctx.diag?.toggle();
    $('compass').onclick = () => { const s = ctx.state; ctx.travel.flyTo({ lat: s.camLL.lat, lon: s.camLL.lon, dist: Math.min(1300, Math.max(s.agl, 60) * 1.3), pitch: -40, heading: 0, dur: 1.6 }); };
    addEventListener('keydown', e => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'KeyH') this.help();
      if (e.code === 'KeyK') this.cinema(!ctx.state.cinema);
      if (e.code === 'KeyP') $('panelToggle').click();
    });
    document.body.addEventListener('click', e => { if (ctx.state.cinema && !e.target.closest('#modal')) this.cinema(false); });

    const q = store('we_quality'); if (q) { ctx.state.quality = q; $('qSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.q === q)); }
    this.t = 0;
    ctx.onWeather = () => { this.syncWxSliders(); this.paint(); };
  }

  /** "Aqui, agora": nome exato do lugar sob a câmera (OSM) e posição; consulta só quando a câmera assenta. */
  lugarExato(s) {
    const ll = s.camLL; if (!ll || ll.h > 60000) return;
    const lat = ll.lat, lon = ll.lon, f = (v, p, n) => Math.abs(v).toFixed(4).replace('.', ',') + '° ' + (v >= 0 ? p : n);
    $('herePos').textContent = `${f(lat, 'N', 'S')} · ${f(lon, 'L', 'O')} · ${Math.round(s.agl || 0)} m do solo`;
    const parado = (s.speed || 0) < 3 && !s.busy, longe = !this._ultLugar || haversine(this._ultLugar, ll) > 250;
    if (!parado || !longe || this._buscandoLugar || performance.now() < (this._proxLugar || 0)) return;
    this._buscandoLugar = true; this._proxLugar = performance.now() + 2500;
    fetch(`api/lugar?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`).then(r => r.ok ? r.json() : null).then(j => {
      if (!j) return;
      this._ultLugar = { lat, lon };
      const principal = j.nome && j.nome !== j.rua ? j.nome : j.rua;
      s.placeName = [principal, j.bairro, j.cidade].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ') || j.cidade || j.pais || '—';
    }).catch(() => { }).finally(() => { this._buscandoLugar = false; });
  }
  dateAtLocalHour(h) {
    const s = ctx.state, base = s.manualDate || new Date();
    const localMid = Math.floor((base.getTime() + s.utcOffset * 1000) / 864e5) * 864e5 - s.utcOffset * 1000;
    return new Date(localMid + h * 3600e3);
  }
  markCustom() { $('wxSeg').querySelectorAll('button').forEach(x => x.classList.remove('on')); this.syncWxSliders(true); this.paintLive(); }
  syncWxSliders(skipSet) {
    const t = ctx.state.target;
    if (!skipSet) { $('cloudSl').value = Math.round(t.cloud * 100); $('rainSl').value = t.rain.toFixed(1); }
    $('cloudLbl').textContent = Math.round(t.cloud * 100) + '%';
    $('rainLbl').textContent = (+t.rain).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mm/h';
  }
  paintLive() {
    const s = ctx.state, live = s.live && !s.manualWx;
    const b = $('liveBadge'); b.textContent = live ? 'ao vivo' : 'simulado'; b.className = 'badge ' + (live ? 'live' : 'manual');
  }
  updateCounts() {
    const c = {}; for (const p of this.pins.items.values()) if (p.kind === 'place') c[p.cat] = (c[p.cat] || 0) + 1;
    document.querySelectorAll('[data-n]').forEach(e => e.textContent = c[e.dataset.n] ? c[e.dataset.n] : '');
  }

  async teleport(r) {
    const cityish = r.types.some(t => /locality|administrative_area|country|sublocality|neighborhood/.test(t));
    ctx.state.placeName = r.nome;
    $('herePlace').textContent = r.nome;
    if (cityish) {
      const v = await vistaBonita(r.lat, r.lon);
      ctx.travel.flyTo({ lat: r.lat, lon: r.lon, dist: v.dist, pitch: v.pitch, heading: v.heading, respiro: true, onArrive: () => { this.weather.fetchReal(true); } });
    } else ctx.travel.flyTo({ lat: r.lat, lon: r.lon, dist: 520, pitch: -26, heading: null, orbit: true, orbitSpeed: .9, onArrive: () => { this.weather.fetchReal(true); } });
    if (isTouch) $('panel').classList.add('collapsed');
  }
  goMe() {
    if (!navigator.geolocation) return toast('Localização indisponível neste navegador.');
    toast('Localizando você…');
    navigator.geolocation.getCurrentPosition(p => {
      ctx.state.userLL = { lat: p.coords.latitude, lon: p.coords.longitude };
      ctx.travel.flyTo({ lat: p.coords.latitude, lon: p.coords.longitude, dist: 700, pitch: -30, heading: null, onArrive: () => this.weather.fetchReal(true) });
      ctx.state.placeName = 'Você está aqui';
    }, () => toast('Não foi possível obter sua localização.'), { enableHighAccuracy: true, timeout: 9000, maximumAge: 120000 });
  }
  cinema(on) {
    ctx.state.cinema = on; document.body.classList.toggle('cinema', on);
    if (on) {
      const s = ctx.state, G = { lat: s.camLL.lat, lon: s.camLL.lon, h: s.groundH }, dist = Math.min(1500, Math.max(400, s.agl * 1.4)), ang = (s.heading + 180) % 360;
      // vista completa antes de girar: pré-carrega os quatro lados da órbita
      const w = ctx.world, alvo = w.llToScene(G.lat, G.lon, G.h);
      const poses = [0, 90, 180, 270].map(d => {
        const p = destination(G, (ang + d) % 360, dist * Math.cos(.42)), pos = w.llToScene(p.lat, p.lon, G.h + dist * Math.sin(.42));
        const up = w.upAt(pos), m = new THREE.Matrix4().lookAt(pos, alvo, up);
        return { pos, q: new THREE.Quaternion().setFromRotationMatrix(m), up };
      });
      prepararVista(poses, 'Preparando o modo cinema…', 12000).then(() => {
        if (!ctx.state.cinema) return;
        toast('Modo cinema · clique para sair', 2200);
        ctx.travel.orbit = { G, dist, pitch: -.42, ang, speed: 2.4 };
      });
    }
    else if (ctx.travel.orbit) ctx.travel.cancel();
  }
  help() {
    openModal(`<h3>Controles</h3><div class="kbd">
      <kbd>W A S D</kbd><span>voar (para onde você olha)</span>
      <kbd>arrastar</kbd><span>olhar em volta</span>
      <kbd>Q / E</kbd><span>descer / subir</span>
      <kbd>Shift</kbd><span>turbo · <kbd>Ctrl</kbd> devagar</span>
      <kbd>roda</kbd><span>avançar / recuar</span>
      <kbd>duplo clique</kbd><span>voar até o ponto</span>
      <kbd>P</kbd><span>abrir/fechar painel · <kbd>K</kbd> modo cinema</span>
      <kbd>toque</kbd><span>joystick move · 1 dedo olha · pinça avança · 2 dedos ↕ altitude · toque duplo voa até o ponto</span>
      <kbd>controle</kbd><span>analógicos movem e olham · gatilhos sobem/descem · A turbo</span>
    </div><div class="mrow"><button class="btn btn-dark" data-close>Voar</button></div>`);
  }

  update(dt) {
    this.t += dt;
    const s = ctx.state;
    if (s.lapse) s.manualDate = new Date(s.manualDate.getTime() + dt * 900e3); // 15 min por segundo
    if (this.t > .25) { this.t = 0; this.paint(); }
  }
  paint() {
    const s = ctx.state, h = localHour(), r = s.real;
    const t = fmtHour(h);
    $('hdTime').textContent = t; $('hereTime').textContent = t; $('timeLbl').textContent = t;
    if (document.activeElement !== $('timeSlider')) $('timeSlider').value = h;
    const temp = r ? Math.round(r.temp) + '°' : '';
    $('hdWx').textContent = `${wxIcon()} ${temp}  ${wxLabel()}`;
    $('hereWx').textContent = `${temp} ${wxLabel()}`.trim();
    $('hereCloud').textContent = `${Math.round(s.cloud * 100)}% · ${s.rain < .05 ? 'sem chuva' : s.rain.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mm/h'}`;
    const alt = this.sky.info.alt * 180 / Math.PI;
    $('hereSun').textContent = alt > -0.8 ? `${alt.toFixed(0)}° acima` : `abaixo (${alt.toFixed(0)}°)`;
    const tm = this.sky.info.times;
    if (tm) {
      const fh = ms => ms ? fmtHour(((ms + s.utcOffset * 1000) % 864e5) / 3600e3) : '—';
      const mi = this.sky.astro?.moonInfo; $('hereFoot').textContent = `Sol: nasce ${fh(tm.rise)} · põe ${fh(tm.set)}${mi?.name ? ` · 🌙 ${mi.name} ${Math.round(mi.frac * 100)}%` : ''}`;
      const ticks = [[tm.rise, '☀ ' + fh(tm.rise)], [tm.set, '☾ ' + fh(tm.set)]].filter(a => a[0]);
      $('sunTicks').innerHTML = ticks.map(([ms, l]) => `<span style="left:${(((ms + s.utcOffset * 1000) % 864e5) / 864e5 * 100).toFixed(1)}%">${l}</span>`).join('');
    }
    this.lugarExato(s);
    $('herePlace').textContent = s.placeName || '—';
    // HUD
    const a = s.agl, H = s.camLL.h;
    $('hudAlt').textContent = H > 30000 ? `${Math.round(H / 1000).toLocaleString('pt-BR')} km de altitude` : `${a < 1000 ? Math.round(a) + ' m' : (a / 1000).toFixed(1) + ' km'} do solo`;
    $('hudSpd').textContent = `${Math.round(s.speed * 3.6).toLocaleString('pt-BR')} km/h`;
    $('hudQ').textContent = `qualidade ${s.level}${s.quality === 'auto' ? ' (auto)' : ''}`;
    $('compassN').style.transform = `rotate(${-s.heading}deg)`;
    $('attribTxt').textContent = ctx.world.attribution();
    if (ctx.traffic?.ready) $('carCount').textContent = ctx.traffic.alive ? ctx.traffic.alive + ' veículos' : '';
    if (ctx.avioes) $('avCount').textContent = ctx.avioes.count ? ctx.avioes.count + ' agora' : '';
    if (ctx.live?.ready) { const a = ctx.live.age(); $('liveStatus').textContent = ctx.live.status + (a != null ? ` · há ${a} min` : ''); }
  }
}
