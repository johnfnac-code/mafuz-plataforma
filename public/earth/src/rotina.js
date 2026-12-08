// "Minha rotina" + busca por frase/voz.
//
// Minha rotina: até 3 lugares do dia a dia (trabalho, escola, academia…), salvos no aparelho.
// A partir do imóvel aberto (ou do ponto que você vê), mostra o tempo até cada um AGORA e às
// 8h do próximo dia útil (trânsito previsto pela Routes API). Clicar num lugar desenha a rota.
// "15 min a pé": pinta as ruas e calçadas alcançáveis a pé em 15 min, calculado no próprio grafo
// de ruas do OSM (Dijkstra local, custo zero).
//
// Busca por frase/voz: "3 quartos perto do BH Shopping até 2 mi", "apartamento para alugar na
// Savassi", "casa com 4 suítes". Interpreta localmente (sem custo de IA), filtra os imóveis e voa
// para o melhor. Voz pelo reconhecimento de fala do navegador (pt-BR), quando disponível.
import * as THREE from 'three';
import { ctx, $, toast, store, haversine, fmtDist } from './core.js';
import { searchText } from './places.js';

const sem = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const TIPOS = { casa: 'Casa', apartamento: 'Apartamento', apto: 'Apartamento', ap: 'Apartamento', cobertura: 'Cobertura', lote: 'Lote', terreno: 'Lote', sala: 'Sala', loja: 'Loja', studio: 'Studio', loft: 'Studio' };

export class Rotina {
  constructor() {
    this.lugares = store('we_rotina') || [];
    this.iso = null;
    this.montarPainel(); this.montarVoz();
  }

  // ------------------------------------------------------------------ painel
  montarPainel() {
    const sec = document.createElement('div');
    sec.className = 'rotina';
    sec.innerHTML = `<div class="sec-title">Minha rotina</div>
      <form class="rt-add"><input type="text" placeholder="Adicione trabalho, escola, academia…" aria-label="Adicionar lugar da rotina"><button class="btn btn-ghost sm">＋</button></form>
      <ul class="rt-lista"></ul>
      <div class="rt-acoes"><button class="btn btn-dark sm rt-ver">Ver tempos daqui</button><button class="btn btn-ghost sm rt-iso">15 min a pé</button></div>
      <div class="rt-res"></div>`;
    const exp = [...document.querySelectorAll('.sec-title')].find(e => /Experi/.test(e.textContent));
    (exp?.parentElement?.parentElement || document.getElementById('panel')).insertBefore(sec, exp?.parentElement || null);
    const css = document.createElement('style');
    css.textContent = `.rotina{padding:10px 0 4px}.rotina .rt-add{display:flex;gap:6px;margin:6px 0}
      .rotina input{flex:1;min-width:0;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:7px 10px;font:inherit;font-size:13px;background:rgba(255,255,255,.7)}
      .rt-lista{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
      .rt-lista li{display:flex;justify-content:space-between;align-items:center;font-size:12.5px;padding:5px 8px;border-radius:9px;background:rgba(0,0,0,.04)}
      .rt-lista li button{border:0;background:none;cursor:pointer;opacity:.55}.rt-acoes{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
      .rt-res{display:flex;flex-direction:column;gap:4px;margin-top:8px}.rt-res button{text-align:left;border:0;cursor:pointer;font:inherit;font-size:12.5px;padding:7px 9px;border-radius:10px;background:rgba(0,0,0,.05)}
      .rt-res b{display:block}.rt-res small{opacity:.7}
      .search{position:relative}.search .mic{position:absolute;right:8px;top:50%;transform:translateY(-50%);border:0;background:none;cursor:pointer;font-size:16px;opacity:.7}
      .search .mic.on{opacity:1;color:#e5484d}`;
    document.head.appendChild(css);
    this.sec = sec;
    sec.querySelector('.rt-add').onsubmit = async e => {
      e.preventDefault();
      const inp = sec.querySelector('.rt-add input'), q = inp.value.trim(); if (q.length < 3) return;
      if (this.lugares.length >= 3) return toast('Até 3 lugares na rotina. Remova um para adicionar outro.');
      try {
        const r = (await searchText(q))[0]; if (!r) return toast('Não achei “' + q + '”.');
        this.lugares.push({ nome: r.nome, lat: r.lat, lon: r.lon }); store('we_rotina', this.lugares); inp.value = ''; this.pintar();
      } catch (err) { toast('Busca indisponível agora.'); }
    };
    sec.querySelector('.rt-ver').onclick = () => this.tempos();
    sec.querySelector('.rt-iso').onclick = () => this.isocrona();
    this.pintar();
  }
  pintar() {
    const ul = this.sec.querySelector('.rt-lista');
    ul.innerHTML = this.lugares.map((l, i) => `<li><span>${['💼', '🎓', '🏋️'][i] || '📍'} ${l.nome}</span><button data-i="${i}" aria-label="Remover">✕</button></li>`).join('') || '<li><span style="opacity:.6">Nenhum lugar ainda</span></li>';
    ul.querySelectorAll('button').forEach(b => b.onclick = () => { this.lugares.splice(+b.dataset.i, 1); store('we_rotina', this.lugares); this.pintar(); });
  }
  origem() {
    const im = ctx.imoveis?.sel;
    if (im) return { lat: im.lat, lon: im.lon ?? im.lng, nome: im.titulo || 'o imóvel' };
    const s = ctx.state; return { lat: s.camLL.lat, lon: s.camLL.lon, nome: 'o ponto que você está vendo' };
  }
  /** Próximo dia útil às 8h no fuso do lugar (para o trânsito previsto do horário de pico). */
  pico() {
    const off = (ctx.state.utcOffset ?? -10800) * 1000, agora = Date.now(), loc = new Date(agora + off);
    let d = new Date(Date.UTC(loc.getUTCFullYear(), loc.getUTCMonth(), loc.getUTCDate(), 8, 0));
    while (d.getTime() - off <= agora + 120000 || d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 864e5);
    return new Date(d.getTime() - off).toISOString();
  }
  async duracao(a, b, quando) {
    const body = { origin: { location: { latLng: { latitude: a.lat, longitude: a.lon } } }, destination: { location: { latLng: { latitude: b.lat, longitude: b.lon } } }, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', languageCode: 'pt-BR' };
    if (quando) body.departureTime = quando;
    const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': ctx.config.googleMapsApiKey, 'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters' }, body: JSON.stringify(body) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || r.status);
    const rt = j.routes?.[0]; return rt ? { min: Math.max(1, Math.round(parseInt(rt.duration) / 60)), m: rt.distanceMeters } : null;
  }
  async tempos() {
    if (!this.lugares.length) return toast('Adicione primeiro seus lugares (trabalho, escola…).');
    const o = this.origem(), res = this.sec.querySelector('.rt-res'), pico = this.pico();
    res.innerHTML = '<small>Calculando com o trânsito de agora e das 8h…</small>';
    const linhas = await Promise.all(this.lugares.map(async (l, i) => {
      try {
        const [ag, pc] = await Promise.all([this.duracao(o, l), this.duracao(o, l, pico)]);
        return `<button data-i="${i}"><b>${['💼', '🎓', '🏋️'][i] || '📍'} ${l.nome}</b><small>agora ${ag?.min ?? '—'} min · às 8h ${pc?.min ?? '—'} min · ${ag ? fmtDist(ag.m) : ''}</small></button>`;
      } catch (e) { return `<button disabled><b>${l.nome}</b><small>sem rota (${String(e.message).slice(0, 40)})</small></button>`; }
    }));
    res.innerHTML = `<small>A partir de ${o.nome}:</small>` + linhas.join('');
    res.querySelectorAll('button[data-i]').forEach(b => b.onclick = () => { const l = this.lugares[+b.dataset.i]; ctx.route?.to({ lat: l.lat, lon: l.lon }, { lat: o.lat, lon: o.lon }); });
  }

  // ------------------------------------------------------------------ 15 min a pé
  isocrona() {
    if (this.iso) { ctx.scene.remove(this.iso); this.iso.geometry.dispose(); this.iso = null; this.sec.querySelector('.rt-iso').classList.remove('on'); return; }
    const T = ctx.traffic, o = this.origem();
    if (!T?.nodes || haversine(o, T.center) > 3000) return toast('Chegue mais perto (as ruas da região ainda estão carregando).');
    // grafo a pé: ruas (nos dois sentidos) + calçadas
    const viz = new Map(), liga = (a, b) => { const d = haversine(T.nodes[a], T.nodes[b]); (viz.get(a) || viz.set(a, []).get(a)).push([b, d]); (viz.get(b) || viz.set(b, []).get(b)).push([a, d]); };
    for (const w of T.ways) for (let i = 1; i < w.n.length; i++) liga(w.n[i - 1], w.n[i]);
    for (const p of T.pw || []) for (let i = 1; i < p.length; i++) liga(p[i - 1], p[i]);
    let ini = -1, best = Infinity;
    for (const k of viz.keys()) { const d = haversine(o, T.nodes[k]); if (d < best) { best = d; ini = k; } }
    if (ini < 0) return;
    const LIM = 15 * 60 * 1.3 - best, dist = new Map([[ini, 0]]), fila = [[0, ini]];
    while (fila.length) {
      fila.sort((a, b) => a[0] - b[0]); const [d, u] = fila.shift();
      if (d > (dist.get(u) ?? Infinity) || d > LIM) continue;
      for (const [v, c] of viz.get(u) || []) { const nd = d + c; if (nd < (dist.get(v) ?? Infinity) && nd <= LIM) { dist.set(v, nd); fila.push([nd, v]); } }
    }
    const pos = [], col = [], cA = new THREE.Color('#2fe08a'), cB = new THREE.Color('#38c6ff'), up = new THREE.Vector3(), cc = new THREE.Color();
    // pontos de luz a cada 6 m pelas ruas alcançáveis (linha de 1 px some no WebGL; ponto com tamanho no mundo não)
    const add = (a, b) => {
      const A = T.nodes[a], B = T.nodes[b]; if (A.h == null || B.h == null) return;
      const L = A.pos.distanceTo(B.pos), n = Math.max(1, Math.round(L / 6)), ka = dist.get(a), kb = dist.get(b);
      ctx.world.upAt(A.pos, up);
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = A.pos.clone().lerp(B.pos, t).addScaledVector(up, 2.5);
        pos.push(p.x, p.y, p.z); cc.copy(cA).lerp(cB, (ka + (kb - ka) * t) / LIM); col.push(cc.r, cc.g, cc.b);
      }
    };
    for (const [u] of dist) for (const [v] of viz.get(u) || []) if (dist.has(v) && u < v) add(u, v);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const cv = document.createElement('canvas'); cv.width = cv.height = 32; const x2 = cv.getContext('2d'), gr = x2.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x2.fillStyle = gr; x2.fillRect(0, 0, 32, 32);
    this.iso = new THREE.Points(g, new THREE.PointsMaterial({ size: 7, sizeAttenuation: true, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.iso.renderOrder = 11; this.iso.frustumCulled = false; ctx.scene.add(this.iso);
    this.sec.querySelector('.rt-iso').classList.add('on');
    ctx.travel?.flyTo({ lat: o.lat, lon: o.lon, dist: 900, pitch: -62, heading: ctx.state.heading });
    toast(`Tudo o que dá para alcançar a pé em 15 min a partir de ${o.nome}`, 4000);
  }

  // ------------------------------------------------------------------ busca por frase
  ehFrase(q) { return /\b(quartos?|qtos?|suites?|dorm|ate|r\$|mil|mi|milh|casa|apartamento|apto|cobertura|lote|alugar|aluguel|comprar)\b/.test(sem(q)); }
  interpretar(q) {
    const t = sem(q), f = {};
    let m = t.match(/(\d+)\s*(quartos?|qtos?|dorm)/); if (m) f.quartos = +m[1];
    m = t.match(/(\d+)\s*suites?/); if (m) f.suites = +m[1];
    m = t.match(/ate\s*(r\$\s*)?([\d.,]+)\s*(milhoes|milhao|mi|mil|k)?/);
    if (m) { let v = parseFloat(m[2].replace(/\./g, '').replace(',', '.')); const u = m[3] || ''; if (/^mi/.test(u) || /milh/.test(u)) v *= 1e6; else if (u === 'mil' || u === 'k') v *= 1e3; else if (v < 100) v *= 1e6; f.precoMax = v; }
    for (const k in TIPOS) if (new RegExp('\\b' + k + '\\b').test(t)) { f.tipo = TIPOS[k]; break; }
    if (/\b(alugar|aluguel|locacao)\b/.test(t)) f.finalidade = 'aluguel'; else if (/\b(comprar|venda)\b/.test(t)) f.finalidade = 'venda';
    m = t.match(/(?:perto d[eoa]s?|proximo (?:a|ao|a|de|do|da)|no|na|em)\s+(.+?)(?:\s+(?:ate|com|para|por)\b|$)/);
    if (m && m[1].length > 2) f.perto = m[1].trim();
    return f;
  }
  async frase(q) {
    if (!this.ehFrase(q)) return false;
    const f = this.interpretar(q), lista = ctx.imoveis?.list || [];
    let ref = null;
    if (f.perto) { try { ref = (await searchText(f.perto))[0] || null; } catch (e) { } }
    const lon = im => im.lon ?? im.lng;
    const ok = lista.filter(im => (!f.quartos || (im.quartos || 0) >= f.quartos) && (!f.suites || (im.suites || 0) >= f.suites)
      && (!f.precoMax || (im.preco || 0) <= f.precoMax) && (!f.tipo || im.tipo === f.tipo) && (!f.finalidade || im.finalidade === f.finalidade));
    const d = im => ref ? haversine(ref, { lat: im.lat, lon: lon(im) }) : 0;
    ok.sort((a, b) => ref ? d(a) - d(b) : (b.wsi || 0) - (a.wsi || 0));
    const desc = [f.tipo, f.quartos && f.quartos + '+ quartos', f.precoMax && 'até ' + (f.precoMax >= 1e6 ? (f.precoMax / 1e6).toLocaleString('pt-BR') + ' mi' : (f.precoMax / 1e3) + ' mil'), ref && 'perto de ' + ref.nome].filter(Boolean).join(', ');
    if (!ok.length) { toast(`Nenhum imóvel ${desc ? '(' + desc + ')' : ''} no catálogo agora.`, 5000); return true; }
    const im = ok[0];
    toast(`${ok.length} imóve${ok.length > 1 ? 'is' : 'l'} ${desc ? '· ' + desc : ''}${ref ? ' · o mais perto fica a ' + fmtDist(d(im)) : ''}`, 5500);
    ctx.imoveis.open(im);
    return true;
  }

  // ------------------------------------------------------------------ voz
  montarVoz() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition, inp = $('searchIn');
    if (!SR || !inp) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mic'; b.title = 'Falar (ex.: “3 quartos perto do BH Shopping até 2 milhões”)'; b.textContent = '🎤';
    inp.parentElement.appendChild(b); inp.style.paddingRight = '34px';
    b.onclick = () => {
      if (this.rec) { this.rec.stop(); return; }
      const r = this.rec = new SR(); r.lang = 'pt-BR'; r.interimResults = true; r.maxAlternatives = 1;
      b.classList.add('on');
      r.onresult = e => { inp.value = [...e.results].map(x => x[0].transcript).join(' '); if (e.results[e.results.length - 1].isFinal) inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); };
      r.onerror = e => { if (e.error !== 'aborted') toast('Não consegui ouvir (' + e.error + ').'); };
      r.onend = () => { b.classList.remove('on'); this.rec = null; };
      r.start();
    };
  }
}
