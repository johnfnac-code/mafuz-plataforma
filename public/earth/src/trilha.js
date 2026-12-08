// Trilha sonora opcional.
//  - Busca pelo NOME (artista e música) ou por link do Spotify, no mesmo campo.
//  - Com credenciais do Spotify no servidor (config.local.json → spotifyClientId/Secret) a busca usa a
//    API oficial e toca no player oficial do Spotify (iFrame API). Logado no Spotify no navegador = faixa
//    inteira; sem login, prévia de 30 s (regra do Spotify).
//  - Sem credenciais, busca no catálogo aberto do iTunes/Apple Music e toca a prévia de 30 s.
//  - Ao tocar em "windoor" para começar, toca "Flower In A Hurricane" (GTA VI · Justice, SZA, Tame
//    Impala, King Gizzard) — dá para desligar no card.
//  - Enquanto a música toca, o som ambiente (mar, pássaros, vento, trânsito) abaixa sozinho.
import { ctx, $, toast, store } from './core.js';

const INICIO = 'Flower In A Hurricane Justice SZA Tame Impala';
function uriDe(txt) {
  const m = String(txt).trim().match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?|spotify:)(track|playlist|album|artist|episode)[/:]([A-Za-z0-9]{10,})/);
  return m ? `spotify:${m[1]}:${m[2]}` : null;
}

export class Trilha {
  constructor() {
    this.aberta = false; this.ctrl = null; this.audio = new Audio(); this.audio.crossOrigin = 'anonymous';
    this.audio.addEventListener('play', () => { ctx.state.musica = true; });
    ['pause', 'ended'].forEach(ev => this.audio.addEventListener(ev, () => { ctx.state.musica = false; }));
    const card = this.card = document.createElement('div');
    card.className = 'trilha-card glass-solid';
    card.innerHTML = `
      <div class="tr-top"><b>♪ Trilha sonora</b><button class="card-close sm" aria-label="Fechar">✕</button></div>
      <div class="tr-agora" id="trAgora"></div>
      <div class="tr-player"><div id="trilhaEmbed"></div></div>
      <form class="tr-form"><input type="text" placeholder="Artista e música, ou link do Spotify" aria-label="Buscar música"><button class="btn btn-dark sm">Buscar</button></form>
      <ul class="tr-res" id="trRes"></ul>
      <label class="tr-ini"><input type="checkbox" id="trIni"> Tocar “Flower In A Hurricane” ao entrar</label>
      <small id="trNota">O som ambiente abaixa enquanto a música toca.</small>`;
    document.body.appendChild(card);
    card.querySelector('.card-close').onclick = () => this.toggle(false);
    const ini = card.querySelector('#trIni'); ini.checked = store('we_trilha_ini') !== false; ini.onchange = () => store('we_trilha_ini', ini.checked);
    card.querySelector('form').onsubmit = e => { e.preventDefault(); const v = card.querySelector('input').value.trim(); if (v) this.buscar(v); };
    const css = document.createElement('style');
    css.textContent = `.trilha-card{position:fixed;right:16px;bottom:120px;width:min(340px,calc(100vw - 32px));padding:12px;border-radius:20px;z-index:40;display:none;flex-direction:column;gap:8px}
      .trilha-card.open{display:flex}.trilha-card .tr-top{display:flex;justify-content:space-between;align-items:center}
      .trilha-card .tr-top .card-close{position:static}.trilha-card .tr-player:empty,.trilha-card .tr-player:not(.on){display:none}.trilha-card .tr-player{border-radius:12px;overflow:hidden}
      .trilha-card iframe{border-radius:12px}.trilha-card .tr-form{display:flex;gap:6px}
      .trilha-card input[type=text]{flex:1;min-width:0;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:7px 10px;font:inherit;font-size:13px;background:rgba(255,255,255,.7)}
      .tr-res{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:200px;overflow:auto}
      .tr-res li{display:flex;align-items:center;gap:8px;padding:5px;border-radius:10px;cursor:pointer;font-size:12.5px}.tr-res li:hover{background:rgba(0,0,0,.05)}
      .tr-res img,.tr-agora img{width:36px;height:36px;border-radius:7px;object-fit:cover}.tr-res span,.tr-agora span{display:flex;flex-direction:column;min-width:0}
      .tr-res small,.tr-agora small{opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .tr-agora{display:none;align-items:center;gap:8px;font-size:12.5px}.tr-agora.on{display:flex}.tr-agora button{margin-left:auto}
      .tr-ini{font-size:12px;display:flex;gap:6px;align-items:center;opacity:.8}.trilha-card small{opacity:.65;font-size:11px;line-height:1.35}`;
    document.head.appendChild(css);
    $('btnTrilha')?.addEventListener('click', () => this.toggle());
  }
  toggle(v = !this.aberta) { this.aberta = v; this.card.classList.toggle('open', v); $('btnTrilha')?.classList.toggle('on', v); }

  /** Busca pelo nome (servidor: Spotify oficial ou catálogo aberto) ou toca o link do Spotify colado. */
  async buscar(q, tocarPrimeira = false) {
    const u = uriDe(q); if (u) return this.spotify(u);
    const ul = this.card.querySelector('#trRes'); ul.innerHTML = '<li>Buscando…</li>';
    try {
      const r = await fetch('api/musica?q=' + encodeURIComponent(q)); if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); this.fonte = j.fonte;
      this.card.querySelector('#trNota').textContent = j.fonte === 'spotify' ? 'Spotify: logado neste navegador, toca completo. O som ambiente abaixa enquanto a música toca.'
        : 'Prévias de 30 s (catálogo aberto). Para tocar completo pelo Spotify, configure as credenciais no servidor (ver docs).';
      ul.innerHTML = j.itens.map((t, i) => `<li data-i="${i}"><img src="${t.capa || ''}" alt=""><span><b>${t.titulo}</b><small>${t.artista}</small></span></li>`).join('') || '<li>Nada encontrado.</li>';
      ul.querySelectorAll('li[data-i]').forEach(li => li.onclick = () => this.tocar(j.itens[+li.dataset.i]));
      if (tocarPrimeira && j.itens[0]) this.tocar(j.itens[0]);
    } catch (e) { ul.innerHTML = '<li>Busca indisponível agora.</li>'; }
  }
  tocar(t) {
    const ag = this.card.querySelector('#trAgora');
    ag.innerHTML = `<img src="${t.capa || ''}" alt=""><span><b>${t.titulo}</b><small>${t.artista}${t.preview ? ' · prévia' : ''}</small></span><button class="btn btn-ghost sm" id="trPausa">⏸</button>`;
    ag.classList.add('on');
    ag.querySelector('#trPausa').onclick = () => { if (this.audio.src && !this.audio.paused) this.audio.pause(); else if (this.audio.src) this.audio.play(); else this.ctrl?.togglePlay(); };
    if (t.uri) { this.audio.pause(); this.spotify(t.uri); }
    else if (t.preview) { this.ctrl?.pause?.(); this.audio.src = t.preview; this.audio.volume = .9; this.audio.play().catch(() => toast('Toque em ▶ na trilha para ouvir (o navegador bloqueou o som automático).')); }
    toast(`♪ ${t.titulo} · ${t.artista}`, 3500);
  }
  /** Player oficial do Spotify (iFrame API). */
  spotify(uri) {
    const box = this.card.querySelector('.tr-player'); box.classList.add('on');
    const tocar = () => { try { this.ctrl.loadUri(uri); setTimeout(() => this.ctrl.play(), 700); } catch (e) { } };
    if (this.ctrl) return tocar();
    const montar = API => API.createController(document.getElementById('trilhaEmbed'), { uri, width: '100%', height: 152 }, c => {
      this.ctrl = c; c.addListener('playback_update', e => { ctx.state.musica = !e.data.isPaused; });
      c.addListener('ready', () => c.play());
    });
    if (window.__spotifyAPI) return montar(window.__spotifyAPI);
    window.onSpotifyIframeApiReady = API => { window.__spotifyAPI = API; montar(API); };
    const s = document.createElement('script'); s.src = 'https://open.spotify.com/embed/iframe-api/v1'; s.async = true;
    s.onerror = () => toast('Não consegui carregar o player do Spotify (sem internet?).');
    document.body.appendChild(s);
  }
  /** Música da intro: volume cai suavemente conforme a câmera desce do espaço até perto do chão. */
  update() {
    if (!this.intro) return;
    const h = ctx.state.camLL?.h ?? 1e7, k = Math.max(0, Math.min(1, (h - 1800) / (60000 - 1800)));
    const alvo = .9 * Math.pow(k, .6);
    if (!this.audio.paused) this.audio.volume += (alvo - this.audio.volume) * .04;
    if (ctx.state.ready && h < 3000 && this.audio.volume < .03) {
      this.intro = false; this.audio.pause(); this.ctrl?.pause?.();
      this.card.querySelector('#trAgora')?.classList.remove('on');
    }
  }
  /** Chamado no clique de entrada (gesto do usuário: o navegador deixa tocar som). */
  inicio() {
    if (store('we_trilha_ini') === false) return;
    this.audio.play().catch(() => { }); // "destrava" o áudio no gesto
    this.intro = true; this.buscar(INICIO, true);
  }
}
