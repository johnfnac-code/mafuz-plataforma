// Contexto compartilhado entre os módulos do Windoor Earth.
export const D2R = Math.PI / 180, R2D = 180 / Math.PI;
export const $ = id => document.getElementById(id);
export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window && innerWidth < 1100;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // in-out cúbico
export const damp = (dt, k) => 1 - Math.exp(-dt * k);

export const ctx = {
  renderer: null, scene: null, camera: null, world: null, post: null,
  config: {},
  hooks: [],          // fn(dt, t) a cada frame
  recenterHooks: [],  // fn() quando a origem do mundo muda
  inputHooks: [],     // fn() quando o usuário mexe (cancela cinemáticas)
  state: {
    quality: 'auto', level: isTouch ? 'leve' : 'alta',
    live: true, manualDate: null, lapse: false,
    utcOffset: -10800, tz: 'America/Sao_Paulo', placeName: 'Belo Horizonte',
    wxMode: 'real', manualWx: false,
    cloud: .3, rain: 0, fog: 0, storm: false, windDir: 150, windSpeed: 2,
    target: { cloud: .3, rain: 0, fog: 0 },
    real: null,
    agl: 600, groundH: 900, groundKnown: false, camLL: { lat: -19.98, lon: -43.94, h: 1500 },
    heading: 0, speed: 0,
    userLL: null, sound: true, cinema: false, ready: false,
    busy: false // cinemática em curso
  },
  look: { exposure: 1, warm: 0, cool: 0, sat: 1.05, con: 1.04, vig: .28, flash: 0, bloom: .2, grain: .018, fogDensity: 2e-5, fogColor: null, night: 0 }
};

export function now() { return ctx.state.live || !ctx.state.manualDate ? new Date() : ctx.state.manualDate; }
export function localHour(d = now()) {
  const ms = d.getTime() + ctx.state.utcOffset * 1000;
  const u = new Date(ms);
  return u.getUTCHours() + u.getUTCMinutes() / 60 + u.getUTCSeconds() / 3600;
}
export function fmtHour(h) {
  h = ((h % 24) + 24) % 24;
  const H = Math.floor(h), M = Math.floor((h - H) * 60);
  return String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0');
}
export function fmtBRL(v, rent) {
  if (v >= 1e6 && !rent) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }) + (rent ? '/mês' : '');
}
export function fmtDist(m) { return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: m < 10000 ? 1 : 0 }) + ' km'; }
export function haversine(a, b) {
  const R = 6371008, dLat = (b.lat - a.lat) * D2R, dLon = (b.lon - a.lon) * D2R;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
export function bearing(a, b) {
  const y = Math.sin((b.lon - a.lon) * D2R) * Math.cos(b.lat * D2R);
  const x = Math.cos(a.lat * D2R) * Math.sin(b.lat * D2R) - Math.sin(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.cos((b.lon - a.lon) * D2R);
  return (Math.atan2(y, x) * R2D + 360) % 360;
}
export function destination(p, brgDeg, distM) {
  const R = 6371008, d = distM / R, b = brgDeg * D2R, la = p.lat * D2R, lo = p.lon * D2R;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
  const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return { lat: la2 * R2D, lon: ((lo2 * R2D + 540) % 360) - 180 };
}

let toastT;
export function toast(msg, ms = 3000) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
export function fatal(msg) { const f = $('fatal'); f.style.display = 'block'; f.textContent = msg; }

export function store(key, val) { try { if (val === undefined) return JSON.parse(localStorage.getItem(key)); localStorage.setItem(key, JSON.stringify(val)); } catch (e) { return null; } }

export function openModal(html, onMount) {
  const m = $('modal'), box = $('modalBox');
  box.innerHTML = html; m.classList.add('open');
  const close = () => m.classList.remove('open');
  m.onclick = e => { if (e.target === m) close(); };
  box.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  if (onMount) onMount(box, close);
  return close;
}
export function emit(type, detail) {
  window.dispatchEvent(new CustomEvent(type, { detail }));
  try { if (window.parent !== window) window.parent.postMessage({ fonte: 'windoor-earth', tipo: type, ...detail }, '*'); } catch (e) { }
}
