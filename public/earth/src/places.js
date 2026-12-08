// Lugares do Google (Places API New) por categoria, com cache por célula
// geográfica (~1,3 km) e teto diário de chamadas (orçamento de testes).
import { ctx, $, store, toast, haversine } from './core.js';

const ICON = {
  gym: '<path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
  food: '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-1.5 2-2 4-2 6s1 3 2 3v9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>',
  mall: '<path d="M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
  cafe: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 4h-2" stroke="currentColor" stroke-width="2" fill="none"/>',
  cart: '<path d="M3 4h2l2.5 11h10L20 8H6.5M9 20h.01M17 20h.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
  school: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
  health: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  pill: '<rect x="4" y="9" width="16" height="7" rx="3.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 9v7" stroke="currentColor" stroke-width="2"/>',
  park: '<path d="M12 3l5 8h-3l4 6H6l4-6H7zM12 17v4" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
  bar: '<path d="M5 4h14l-7 8zM12 12v7M8 20h8" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>'
};
export const CATS = [
  { id: 'academias', nome: 'Academias', types: ['gym', 'fitness_center'], cor: '#E5484D', icon: 'gym' },
  { id: 'restaurantes', nome: 'Restaurantes', types: ['restaurant'], cor: '#F76B15', icon: 'food' },
  { id: 'shoppings', nome: 'Shoppings', types: ['shopping_mall'], cor: '#8E4EC6', icon: 'mall' },
  { id: 'cafes', nome: 'Cafés', types: ['cafe', 'coffee_shop'], cor: '#A0643A', icon: 'cafe' },
  { id: 'mercados', nome: 'Mercados', types: ['supermarket', 'grocery_store'], cor: '#30A46C', icon: 'cart' },
  { id: 'escolas', nome: 'Escolas', types: ['school'], cor: '#3979DC', icon: 'school' },
  { id: 'hospitais', nome: 'Hospitais', types: ['hospital'], cor: '#CE2C31', icon: 'health' },
  { id: 'farmacias', nome: 'Farmácias', types: ['pharmacy', 'drugstore'], cor: '#12A594', icon: 'pill' },
  { id: 'parques', nome: 'Parques', types: ['park'], cor: '#46A758', icon: 'park' },
  { id: 'bares', nome: 'Bares', types: ['bar'], cor: '#D6409F', icon: 'bar' }
];
const TYPE_PT = { gym: 'Academia', fitness_center: 'Academia', restaurant: 'Restaurante', shopping_mall: 'Shopping', cafe: 'Café', coffee_shop: 'Café', supermarket: 'Supermercado', grocery_store: 'Mercado', school: 'Escola', hospital: 'Hospital', pharmacy: 'Farmácia', drugstore: 'Drogaria', park: 'Parque', bar: 'Bar' };
const CELL = 0.012, TTL = 7 * 864e5, DAILY_CAP = 400;

export const svgIcon = id => `<svg viewBox="0 0 24 24">${ICON[id]}</svg>`;

export class Places {
  constructor(pins) {
    this.pins = pins;
    this.on = new Set(store('we_places_on') || []);
    this.inflight = new Set();
    this.counts = {};
    this.t = 0; this.lastCenter = null;
  }
  key() { return ctx.config.googleMapsApiKey; }
  budgetOk() {
    const day = new Date().toISOString().slice(0, 10), b = store('we_places_budget') || {};
    if (b.day !== day) { b.day = day; b.n = 0; }
    if (b.n >= DAILY_CAP) return false;
    b.n++; store('we_places_budget', b); return true;
  }
  set(id, v) {
    v ? this.on.add(id) : this.on.delete(id);
    store('we_places_on', [...this.on]);
    if (!v) this.pins.clearKind('place', p => p.cat === id);
    this.lastCenter = null; this.refresh(true);
  }
  setAll(v) { CATS.forEach(c => v ? this.on.add(c.id) : this.on.delete(c.id)); store('we_places_on', [...this.on]); if (!v) this.pins.clearKind('place'); this.lastCenter = null; this.refresh(true); }

  update(dt) {
    this.t += dt;
    if (this.t > 1.2) { this.t = 0; this.refresh(); }
  }
  /** Busca as células visíveis que ainda não estão no cache. */
  refresh(force) {
    if (!this.on.size || !ctx.state.ready) return;
    const s = ctx.state, ll = s.camLL;
    if (s.agl > 7000) return;
    // centro: um pouco à frente da câmera
    const c = { lat: ll.lat + Math.cos(s.heading * Math.PI / 180) * Math.min(s.agl, 2500) / 110540, lon: ll.lon + Math.sin(s.heading * Math.PI / 180) * Math.min(s.agl, 2500) / (111320 * Math.cos(ll.lat * Math.PI / 180)) };
    if (!force && this.lastCenter && haversine(this.lastCenter, c) < 400) return;
    this.lastCenter = c;
    const R = Math.min(Math.max(s.agl * .9, 700), 2600);
    const ci = Math.floor(c.lat / CELL), cj = Math.floor(c.lon / CELL), n = R > 1400 ? 1 : 0;
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) for (const cat of CATS) if (this.on.has(cat.id)) this.loadCell(cat, i, j);
  }
  async loadCell(cat, i, j) {
    const k = `we_pl1:${cat.id}:${i}:${j}`;
    if (this.inflight.has(k)) return;
    let data = store(k);
    if (!data || Date.now() - data.t > TTL) {
      if (!this.budgetOk()) { if (!this._warned) { this._warned = true; toast('Limite diário de buscas de lugares atingido (orçamento de testes).'); } return; }
      this.inflight.add(k);
      try {
        const r = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.key(), 'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.primaryType,places.formattedAddress,places.googleMapsUri' },
          body: JSON.stringify({ includedTypes: cat.types, maxResultCount: 20, rankPreference: 'POPULARITY', languageCode: 'pt-BR',
            locationRestriction: { circle: { center: { latitude: (i + .5) * CELL, longitude: (j + .5) * CELL }, radius: 950 } } })
        });
        const j2 = await r.json();
        if (!r.ok) throw new Error(j2.error?.message || r.status);
        data = { t: Date.now(), p: (j2.places || []).map(p => [p.id, p.displayName?.text, p.location.latitude, p.location.longitude, p.primaryType, p.formattedAddress, p.googleMapsUri]) };
        store(k, data);
      } catch (e) { console.warn('places', e); this.inflight.delete(k); if (!this._err) { this._err = true; toast('Não foi possível buscar lugares: ' + String(e.message).slice(0, 80)); } return; }
      this.inflight.delete(k);
    }
    if (!this.on.has(cat.id)) return;
    for (const [id, nome, lat, lon, tipo, end, uri] of data.p) this.addPin(cat, { id, nome, lat, lon, tipo, end, uri });
    this.counts[cat.id] = [...this.pins.items.values()].filter(p => p.cat === cat.id).length;
    ctx.panel?.updateCounts();
  }
  addPin(cat, pl) {
    const pid = 'pl:' + pl.id;
    if (this.pins.items.has(pid)) return;
    const el = document.createElement('div');
    el.className = 'pin-place';
    el.innerHTML = `<div class="dotp" style="background:${cat.cor}">${svgIcon(cat.icon)}</div><span class="lbl"></span>`;
    el.querySelector('.lbl').textContent = pl.nome || '';
    this.pins.add({ id: pid, kind: 'place', cat: cat.id, lat: pl.lat, lon: pl.lon, el, cluster: true, maxDist: 9000, lift: 6, data: pl,
      onFrame: (p, d) => p.el.classList.toggle('near', d < 700),
      onClick: () => this.openCard(cat, pl) });
  }
  /** Card do estabelecimento (perfil do Google Meu Negócio): abre na hora com o básico
   *  e completa com fotos, nota, horário, telefone e site (Place Details, só no clique). */
  openCard(cat, pl) {
    const card = $('placeCard');
    $('pcType').textContent = TYPE_PT[pl.tipo] || cat.nome;
    $('pcName').textContent = pl.nome || '';
    $('pcAddr').textContent = pl.end || '';
    $('pcRating').innerHTML = ''; $('pcInfo').innerHTML = ''; $('pcSum').textContent = ''; $('pcCredit').innerHTML = '';
    $('pcPhotos').innerHTML = ''; $('pcPhotos').classList.remove('has');
    $('pcDist').innerHTML = distChips(pl);
    $('pcMaps').href = pl.uri || `https://www.google.com/maps/search/?api=1&query=${pl.lat},${pl.lon}&query_place_id=${pl.id}`;
    $('pcRoute').onclick = () => { ctx.route.to({ lat: pl.lat, lon: pl.lon, nome: pl.nome }); card.classList.remove('open'); };
    $('pcMeasure').onclick = () => { ctx.measure?.startFrom({ lat: pl.lat, lon: pl.lon, nome: pl.nome }); card.classList.remove('open'); };
    $('placeClose').onclick = () => card.classList.remove('open');
    card.classList.add('open'); card.scrollTop = 0;
    ctx.travel.flyTo({ lat: pl.lat, lon: pl.lon, dist: 380, pitch: -30, heading: null });
    this.details(pl.id).then(d => { if (d && $('pcName').textContent === (pl.nome || '')) fillDetails(d, pl); }).catch(e => console.warn('detalhes', e));
  }
  async details(id) {
    this.cache = this.cache || new Map();
    if (this.cache.has(id)) return this.cache.get(id);
    const r = await fetch(`https://places.googleapis.com/v1/places/${id}?languageCode=pt-BR`, {
      headers: { 'X-Goog-Api-Key': this.key(), 'X-Goog-FieldMask': 'displayName,primaryTypeDisplayName,rating,userRatingCount,priceLevel,currentOpeningHours.openNow,regularOpeningHours.weekdayDescriptions,nationalPhoneNumber,websiteUri,googleMapsUri,editorialSummary,photos' }
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || r.status);
    this.cache.set(id, j); return j;
  }
}

const PRICE = { PRICE_LEVEL_INEXPENSIVE: '$', PRICE_LEVEL_MODERATE: '$$', PRICE_LEVEL_EXPENSIVE: '$$$', PRICE_LEVEL_VERY_EXPENSIVE: '$$$$' };
function fillDetails(d, pl) {
  const key = ctx.config.googleMapsApiKey;
  if (d.primaryTypeDisplayName?.text) $('pcType').textContent = d.primaryTypeDisplayName.text;
  const fotos = (d.photos || []).slice(0, 5);
  if (fotos.length) {
    $('pcPhotos').innerHTML = fotos.map((f, i) => `<img loading="lazy" alt="" src="https://places.googleapis.com/v1/${f.name}/media?maxWidthPx=${i ? 320 : 640}&key=${key}">`).join('');
    $('pcPhotos').classList.add('has');
    const a = fotos[0].authorAttributions?.[0];
    if (a) $('pcCredit').innerHTML = `Foto: <a href="${a.uri}" target="_blank" rel="noopener">${a.displayName}</a> · dados do Google`;
  }
  const r = [];
  if (d.rating) r.push(`<b>${d.rating.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}</b><span class="stars">${'★'.repeat(Math.round(d.rating))}${'☆'.repeat(5 - Math.round(d.rating))}</span><span>(${(d.userRatingCount || 0).toLocaleString('pt-BR')})</span>`);
  if (PRICE[d.priceLevel]) r.push(`<span>· ${PRICE[d.priceLevel]}</span>`);
  if (d.currentOpeningHours?.openNow != null) r.push(`<span class="open ${d.currentOpeningHours.openNow ? 'on' : 'off'}">· ${d.currentOpeningHours.openNow ? 'Aberto agora' : 'Fechado agora'}</span>`);
  $('pcRating').innerHTML = r.join(' ');
  const info = [];
  if (d.nationalPhoneNumber) info.push(`<div>📞 <a href="tel:${d.nationalPhoneNumber.replace(/\D/g, '')}">${d.nationalPhoneNumber}</a></div>`);
  if (d.websiteUri) info.push(`<div>🌐 <a href="${d.websiteUri}" target="_blank" rel="noopener">${new URL(d.websiteUri).hostname.replace('www.', '')}</a></div>`);
  const hoje = (new Date().getDay() + 6) % 7; // weekdayDescriptions começa na segunda
  if (d.regularOpeningHours?.weekdayDescriptions) info.push(`<div class="hrs">🕒 ${d.regularOpeningHours.weekdayDescriptions[hoje]}</div>`);
  $('pcInfo').innerHTML = info.join('');
  $('pcSum').textContent = d.editorialSummary?.text || '';
  if (d.googleMapsUri) $('pcMaps').href = d.googleMapsUri;
}

/** Distâncias intuitivas: do imóvel aberto (se houver) e de você. */
export function distChips(p) {
  const chips = [], im = ctx.imoveis?.sel, me = ctx.state.userLL;
  const fmt = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' km';
  const tempo = m => { const pe = Math.round(m * 1.3 / 80), car = Math.max(1, Math.round(m * 1.4 / 420)); return pe <= 25 ? `~${pe} min a pé` : `~${car} min de carro`; };
  if (im && (im.real || im)) { const d = haversine(im.real || im, p); chips.push(`<span class="main">${fmt(d)} do imóvel</span><span>${tempo(d)}</span>`); }
  if (me) { const d = haversine(me, p); chips.push(`<span${im ? '' : ' class="main"'}>${fmt(d)} de você</span>${im ? '' : `<span>${tempo(d)}</span>`}`); }
  if (!chips.length) { const d = haversine(ctx.state.camLL, p); chips.push(`<span>${fmt(d)} daqui</span>`); }
  return chips.join('');
}

/** Busca de texto (endereço ou lugar) para o teletransporte. */
export async function searchText(q) {
  const s = ctx.state;
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': ctx.config.googleMapsApiKey, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.types' },
    body: JSON.stringify({ textQuery: q, languageCode: 'pt-BR', maxResultCount: 6, locationBias: { circle: { center: { latitude: s.camLL.lat, longitude: s.camLL.lon }, radius: 50000 } } })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.status);
  return (j.places || []).map(p => ({ nome: p.displayName?.text, end: p.formattedAddress, lat: p.location.latitude, lon: p.location.longitude, types: p.types || [] }));
}
/** Geocodifica um endereço (cache de 30 dias). */
export async function geocode(addr) {
  const k = 'we_geo1:' + addr.toLowerCase();
  const c = store(k); if (c && Date.now() - c.t < 30 * 864e5) return c;
  const res = await searchText(addr);
  if (!res.length) return null;
  const g = { lat: res[0].lat, lon: res[0].lon, t: Date.now() };
  store(k, g); return g;
}
