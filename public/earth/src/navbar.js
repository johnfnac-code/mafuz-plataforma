// Navbar lateral retrátil: um trilho de ícones à esquerda abre, numa gaveta, só a seção escolhida do
// painel (Buscar, Aqui agora, Hora e clima, Camadas, Minha rotina, Tours, Experiência). Clicar de novo
// (ou ✕, ou Esc) recolhe. O conteúdo das seções é o mesmo do painel (reaproveitado, nada duplicado).
import { $ } from './core.js';

const I = p => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ABAS = [
  { id: 'busca', nome: 'Buscar', ico: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>') },
  { id: 'aqui', nome: 'Aqui, agora', ico: I('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>') },
  { id: 'hora', nome: 'Hora e clima', ico: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') },
  { id: 'camadas', nome: 'Camadas', ico: I('<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>') },
  { id: 'rotina', nome: 'Minha rotina', ico: I('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>') },
  { id: 'tours', nome: 'Tours', ico: I('<circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z"/>') },
  { id: 'exp', nome: 'Experiência', ico: I('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>') }
];
const DE_TITULO = [[/Aqui/i, 'aqui'], [/Hor[áa]rio/i, 'hora'], [/Clima/i, 'hora'], [/Camadas|Lugares/i, 'camadas'], [/Tours/i, 'tours'], [/Experi/i, 'exp'], [/rotina/i, 'rotina']];

export class Navbar {
  constructor() {
    const panel = this.panel = $('panel'); if (!panel) return;
    // marca as seções do painel pela aba
    panel.querySelector('.search')?.setAttribute('data-aba', 'busca');
    panel.querySelectorAll('.sec, .rotina').forEach(s => {
      const t = s.querySelector('.sec-title')?.textContent || '';
      const m = DE_TITULO.find(([r]) => r.test(t)); s.dataset.aba = m ? m[1] : 'exp';
    });
    // trilho
    const rail = this.rail = document.createElement('nav');
    rail.id = 'rail'; rail.className = 'rail hidden'; rail.setAttribute('aria-label', 'Seções');
    rail.innerHTML = `<button class="rail-logo" title="MAFUZ" aria-label="Abrir painel">M</button>
      ${ABAS.map(a => `<button class="rail-btn" data-aba="${a.id}" title="${a.nome}" aria-label="${a.nome}">${a.ico}<span>${a.nome}</span></button>`).join('')}
      <div class="rail-hora"><b id="railHora">--:--</b><small id="railWx"></small></div>`;
    document.body.appendChild(rail);
    rail.querySelector('.rail-logo').onclick = () => this.abrir(this.aba || 'aqui');
    rail.querySelectorAll('.rail-btn').forEach(b => b.onclick = () => this.abrir(b.dataset.aba));
    // gaveta: título da seção + fechar
    const tit = document.createElement('div'); tit.className = 'gaveta-tit';
    tit.innerHTML = '<b id="gavetaNome"></b><button class="card-close sm" aria-label="Recolher">✕</button>';
    panel.querySelector('.panel-body')?.prepend(tit);
    tit.querySelector('button').onclick = () => this.fechar();
    addEventListener('keydown', e => { if (e.key === 'Escape' && this.aba) this.fechar(); });
    document.body.classList.add('com-rail');
    // relógio/clima do trilho espelham o cabeçalho do painel
    setInterval(() => { $('railHora').textContent = $('hdTime')?.textContent || ''; $('railWx').textContent = $('hdWx')?.textContent || ''; }, 1000);
  }
  abrir(id) {
    if (this.aba === id && this.panel.classList.contains('aberta')) return this.fechar();
    this.aba = id;
    const a = ABAS.find(x => x.id === id);
    this.panel.dataset.aba = id; this.panel.classList.add('aberta'); this.panel.classList.remove('collapsed', 'hidden');
    $('gavetaNome').textContent = a?.nome || '';
    this.rail.querySelectorAll('.rail-btn').forEach(b => b.classList.toggle('on', b.dataset.aba === id));
    if (id === 'busca') setTimeout(() => $('searchIn')?.focus(), 250);
  }
  fechar() {
    this.panel.classList.remove('aberta'); this.panel.classList.add('collapsed');
    this.rail.querySelectorAll('.rail-btn').forEach(b => b.classList.remove('on'));
  }
}
