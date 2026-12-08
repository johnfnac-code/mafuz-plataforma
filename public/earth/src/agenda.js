// Agendamento SEM login (4 passos, ~4 cliques), na estética da página do imóvel da plataforma Windoor
// (vitrine "Escolha com quem falar": avatares redondos, cartão do corretor, DM Sans + Playfair, dourado).
//  1) corretor (vitrine com os corretores do imóvel; "ver perfil")
//  2) quando: visita DIGITAL acompanhada (5–10 min, inclusive "agora") ou presencial · dia · horário
//  3) confirmar: resumo, nome e WhatsApp (lembrados no aparelho), canal, termos e consentimento LGPD
//  4) pronto: contato protegido pelo número da Windoor; o corretor confirma em minutos (simulado aqui)
// Demonstração: nada é enviado para fora; o evento "windoor:agendar" leva os dados para a plataforma.
import { ctx, toast, store, emit, fmtBRL } from './core.js';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const BIOS = {
  marina: 'Especialista em alto padrão no Vila da Serra. Conduz a visita digital e já leva a simulação de financiamento.',
  rafael: 'Foco em famílias que estão trocando de bairro. Conhece cada condomínio do Belvedere e do Sion.',
  juliana: 'Lançamentos e na planta em Nova Lima e BH. Acompanha da reserva às chaves.',
  lucas: 'Investimento e locação. Rentabilidade, vacância e liquidez explicadas em minutos.',
  eduardo: 'Coberturas e casas. Negociação objetiva, sem visita desnecessária.',
  camila: 'Primeiro imóvel e famílias com crianças: escolas, rotina e segurança do entorno.',
  fernanda: 'Atendimento bilíngue (PT/EN). Clientes de fora de BH: tudo resolvido à distância.'
};
const ESPEC = { marina: ['Alto padrão', 'Financiamento'], rafael: ['Famílias', 'Condomínios'], juliana: ['Lançamentos', 'Na planta'], lucas: ['Investimento', 'Locação'], eduardo: ['Coberturas', 'Casas'], camila: ['Primeiro imóvel', 'Escolas'], fernanda: ['Bilíngue', 'Remoto'] };
const sem = id => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export class Agenda {
  constructor() {
    this.lista = [];
    fetch('data/corretores.json').then(r => r.json()).then(j => { this.lista = j.corretores || []; }).catch(() => { });
    const el = this.el = document.createElement('div');
    el.className = 'ag'; el.innerHTML = '<div class="ag-fundo"></div><section class="ag-sheet" role="dialog" aria-modal="true" aria-label="Agendar visita"></section>';
    document.body.appendChild(el);
    el.querySelector('.ag-fundo').onclick = () => this.fechar();
    addEventListener('keydown', e => { if (e.key === 'Escape' && el.classList.contains('on')) this.fechar(); });
  }
  /** Corretores do imóvel (a vitrine): ordem estável por imóvel, os da região primeiro. */
  doImovel(im) {
    const s = sem(im.id), l = [...this.lista];
    l.sort((a, b) => ((sem(a.id) ^ s) % 97) - ((sem(b.id) ^ s) % 97));
    return l.slice(0, 6).map((c, i) => ({ ...c, online: i < 3 || (s >> i) % 3 === 0, resp: 1 + ((s >> (i + 3)) % 3) }));
  }
  abrir(im, corretorId) {
    this.im = im; this.cs = this.doImovel(im);
    const ult = store('we_contato') || {};
    this.d = { corretor: corretorId || this.cs[0]?.id, modo: 'digital', dia: 0, hora: null, nome: ult.nome || '', zap: ult.zap || '', canal: ult.canal || 'whatsapp', termos: false, lgpd: false, parecidos: true };
    this.passo = 1; this.render();
    this.el.classList.add('on');
  }
  fechar() { this.el.classList.remove('on'); }
  get c() { return this.cs.find(x => x.id === this.d.corretor) || this.cs[0]; }
  dias() {
    const out = [], h = new Date();
    for (let i = 0; i < 7; i++) { const d = new Date(h.getFullYear(), h.getMonth(), h.getDate() + i); out.push({ i, d, rot: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : DIAS[d.getDay()], num: d.getDate() }); }
    return out;
  }
  horas() {
    const s = sem(this.im.id + this.d.corretor + this.d.dia), agora = new Date(), out = [];
    for (let h = 9; h <= 19; h += .5) {
      const ocupado = ((s >> Math.round(h * 2)) & 7) === 0;
      const passado = this.d.dia === 0 && (h < agora.getHours() + agora.getMinutes() / 60 + .5);
      out.push({ h, txt: `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`, off: ocupado || passado });
    }
    return out;
  }
  render() {
    const sh = this.el.querySelector('.ag-sheet'), im = this.im, c = this.c, d = this.d;
    const passos = ['Corretor', 'Quando', 'Confirmar'];
    const topo = `<header class="ag-top"><div><span class="ag-eye">${im.lancamento ? 'LANÇAMENTO' : 'AGENDAR VISITA'}</span><h2>${im.titulo}</h2><small>${im.bairro}${im.cidade ? ', ' + im.cidade : ''} · ${im.lancamento ? 'a partir de ' + fmtBRL(im.preco) : fmtBRL(im.preco, im.finalidade === 'aluguel')}</small></div><button class="ag-x" aria-label="Fechar">✕</button></header>
      ${this.passo < 4 ? `<ol class="ag-steps">${passos.map((p, i) => `<li class="${i + 1 === this.passo ? 'on' : i + 1 < this.passo ? 'ok' : ''}">${p}</li>`).join('')}</ol>` : ''}`;
    let corpo = '', rodape = '';
    if (this.passo === 1) {
      // compacto: fila de avatares (todos visíveis, sem rolagem) + uma linha do escolhido; perfil abre no próprio cartão
      corpo = `<div class="ag-avs" role="radiogroup" aria-label="Escolha o corretor">${this.cs.map(x => `<button class="ag-av ${x.id === d.corretor ? 'sel' : ''}" data-c="${x.id}" title="${x.nome}" role="radio" aria-checked="${x.id === d.corretor}"><img src="${x.foto}" alt="${x.nome}">${x.online ? '<em></em>' : ''}<span>${x.nome.split(' ')[0]}</span></button>`).join('')}</div>
        <details class="ag-pop"><summary><img src="${c.foto}" alt=""><div><strong>${c.nome}</strong><small>★ ${c.nota} · ${c.visitas} visitas · responde em ~${c.resp} min${c.online ? ' · <b class="ag-on">online</b>' : ''}</small></div><i class="ag-mais">Perfil</i></summary>
          <p>${c.cargo} · ${c.area}. ${BIOS[c.id] || ''}</p><div class="ag-tags">${(ESPEC[c.id] || []).map(t => `<span>${t}</span>`).join('')}<span>CRECI demonstrativo</span></div></details>`;
      rodape = `<button class="ag-btn" data-ir="2">Continuar com ${c.nome.split(' ')[0]}</button>`;
    } else if (this.passo === 2) {
      const ds = this.dias(), hs = this.horas();
      corpo = `<div class="ag-modo"><button class="${d.modo === 'digital' ? 'sel' : ''}" data-m="digital"><b>Visita digital acompanhada</b><small>${c.nome.split(' ')[0]} conduz você pelo imóvel aqui no MAFUZ Earth · 5–10 min</small></button>
          <button class="${d.modo === 'presencial' ? 'sel' : ''}" data-m="presencial"><b>Visita presencial</b><small>no imóvel, com o corretor · ~40 min</small></button></div>
        ${d.modo === 'digital' && c.online ? `<button class="ag-agora ${d.hora === 'agora' ? 'sel' : ''}" data-h="agora"><span class="ag-dot"></span>Agora · ${c.nome.split(' ')[0]} entra em até ${c.resp} min</button>` : ''}
        <div class="ag-dias">${ds.map(x => `<button class="${x.i === d.dia ? 'sel' : ''}" data-d="${x.i}"><small>${x.rot}</small><b>${x.num}</b></button>`).join('')}</div>
        <div class="ag-horas">${hs.map(x => `<button ${x.off ? 'disabled' : ''} class="${d.hora === x.txt ? 'sel' : ''}" data-h="${x.txt}">${x.txt}</button>`).join('')}</div>`;
      rodape = `<button class="ag-sec" data-ir="1">Voltar</button><button class="ag-btn" data-ir="3" ${d.hora ? '' : 'disabled'}>Continuar</button>`;
    } else if (this.passo === 3) {
      const ok = d.termos && d.lgpd && d.nome.trim().length > 1 && d.zap.replace(/\D/g, '').length >= 10;
      corpo = `<div class="ag-resumo"><img src="${c.foto}" alt=""><div><b>${d.modo === 'digital' ? 'Visita digital acompanhada' : 'Visita presencial'}</b>
          <small>${c.nome} · ${d.hora === 'agora' ? 'agora (em até ' + c.resp + ' min)' : this.dias()[d.dia].rot + ', ' + this.dias()[d.dia].num + ' às ' + d.hora}</small></div></div>
        <label class="ag-f">Seu nome<input id="agNome" value="${d.nome.replace(/"/g, '&quot;')}" autocomplete="name" placeholder="Como o corretor deve te chamar"></label>
        <label class="ag-f">WhatsApp<input id="agZap" value="${d.zap}" inputmode="tel" autocomplete="tel" placeholder="(31) 9 9999-9999"></label>
        <div class="ag-canal"><button class="${d.canal === 'whatsapp' ? 'sel' : ''}" data-cn="whatsapp">WhatsApp</button><button class="${d.canal === 'ligacao' ? 'sel' : ''}" data-cn="ligacao">Ligação</button></div>
        <label class="ag-ck"><input type="checkbox" id="agT" ${d.termos ? 'checked' : ''}><span>Li e aceito os <a href="#" onclick="return false">Termos de Uso</a> e a <a href="#" onclick="return false">Política de Privacidade</a> da MAFUZ.</span></label>
        <label class="ag-ck"><input type="checkbox" id="agL" ${d.lgpd ? 'checked' : ''}><span>Autorizo a MAFUZ a compartilhar meu nome e minhas preferências com ${c.nome.split(' ')[0]} para esta visita e a me contatar pelo <b>número protegido da MAFUor</b> (ninguém vê meu número). LGPD.</span></label>
        <label class="ag-ck opc"><input type="checkbox" id="agP" ${d.parecidos ? 'checked' : ''}><span>Quero receber imóveis parecidos (opcional).</span></label>`;
      rodape = `<button class="ag-sec" data-ir="2">Voltar</button><button class="ag-btn" data-ok ${ok ? '' : 'disabled'}>Confirmar visita</button>`;
    } else {
      const eco = d.modo === 'digital';
      corpo = `<div class="ag-fim"><div class="ag-check">✓</div><h3>Visita solicitada</h3>
        <p>${c.nome.split(' ')[0]} recebeu seu pedido e confirma em até <b>${c.resp} min</b> pelo ${d.canal === 'whatsapp' ? 'WhatsApp' : 'telefone'}, pelo número protegido da MAFUor.</p>
        <div class="ag-status" id="agStatus"><span class="ag-dot"></span>Aguardando ${c.nome.split(' ')[0]}…</div>
        ${eco ? `<div class="ag-eco"><b>Você poupou</b><span>~2h30 de deslocamento e espera</span><span>~R$ 40 de combustível</span><span>visitas a imóveis que não eram para você</span></div>` : ''}</div>`;
      rodape = `<button class="ag-btn" data-x>Pronto</button>`;
    }
    sh.innerHTML = topo + `<div class="ag-body">${corpo}</div><footer class="ag-foot">${rodape}</footer>`;
    this.ligar(sh);
  }
  ligar(sh) {
    const d = this.d, q = s => sh.querySelector(s);
    q('.ag-x').onclick = () => this.fechar();
    sh.querySelectorAll('[data-x]').forEach(b => b.onclick = () => this.fechar());
    sh.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { d.corretor = b.dataset.c; d.hora = null; this.render(); });
    sh.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { this.passo = +b.dataset.ir; this.render(); });
    sh.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { d.modo = b.dataset.m; if (d.hora === 'agora' && d.modo !== 'digital') d.hora = null; this.render(); });
    sh.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { d.dia = +b.dataset.d; d.hora = null; this.render(); });
    sh.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { d.hora = b.dataset.h; this.render(); });
    sh.querySelectorAll('[data-cn]').forEach(b => b.onclick = () => { d.canal = b.dataset.cn; this.render(); });
    const sync = () => { d.nome = q('#agNome')?.value || d.nome; d.zap = q('#agZap')?.value || d.zap; d.termos = !!q('#agT')?.checked; d.lgpd = !!q('#agL')?.checked; d.parecidos = !!q('#agP')?.checked;
      const ok = d.termos && d.lgpd && d.nome.trim().length > 1 && d.zap.replace(/\D/g, '').length >= 10; const b = q('[data-ok]'); if (b) b.disabled = !ok; };
    ['#agNome', '#agZap', '#agT', '#agL', '#agP'].forEach(s => { const e = q(s); if (e) e.oninput = e.onchange = sync; });
    const ok = q('[data-ok]');
    if (ok) ok.onclick = () => {
      sync(); if (ok.disabled) return;
      store('we_contato', { nome: d.nome, zap: d.zap, canal: d.canal });
      const c = this.c, visita = { id: 'v' + Date.now(), imovelId: this.im.id, corretor: c.id, modo: d.modo, dia: this.dias()[d.dia].d.toISOString().slice(0, 10), hora: d.hora, canal: d.canal, consentimentos: { termos: true, lgpd: true, parecidos: d.parecidos }, criadoEm: new Date().toISOString() };
      store('we_visitas', [...(store('we_visitas') || []), visita]);
      emit('windoor:agendar', visita);
      this.passo = 4; this.render();
      // simulação da confirmação do corretor (em produção: evento do backend / WhatsApp Business)
      setTimeout(() => { const st = this.el.querySelector('#agStatus'); if (st) { st.classList.add('ok'); st.innerHTML = `✓ ${c.nome.split(' ')[0]} confirmou · mensagem enviada no seu ${d.canal === 'whatsapp' ? 'WhatsApp' : 'telefone'}`; } toast(`${c.nome.split(' ')[0]} confirmou a visita`, 3500); }, 4200);
    };
  }
}
