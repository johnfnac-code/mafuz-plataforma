// "Modo estúdio" (padrão da experiência): toda entrada é cinematográfica e previsível.
//  - céu limpo, sem nuvens, às 15h no horário local de onde você está (reaplicado a cada cidade/fuso);
//  - nada de pins nem nomes de bairro durante a entrada: eles aparecem suavemente depois do pouso;
//  - depois do pouso surge um botão discreto "Sincronizar dados reais da cidade" (hora, sol, clima e
//    nuvens reais); o mesmo botão volta ao modo estúdio.
import { ctx, $, toast } from './core.js';

export class Estudio {
  constructor(panel, weather) {
    this.panel = panel; this.weather = weather; this.sync = false; this.fuso = null;
    const b = this.btn = document.createElement('button');
    b.id = 'btnSync'; b.className = 'btn-sync'; b.type = 'button';
    b.innerHTML = '<i></i><span>Sincronizar dados reais da cidade</span>';
    b.onclick = () => this.alternar();
    document.body.appendChild(b);
  }
  /** Céu limpo às 15h locais (chamado no boot e a cada mudança de fuso enquanto não sincronizado). */
  aplicar() {
    const s = ctx.state;
    s.live = false; s.lapse = false;
    s.manualDate = this.panel.dateAtLocalHour(15);
    this.weather.setManual(0, 0); s.target.fog = 0; s.wxMode = 'limpo';
    $('wxSeg')?.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.wx === 'limpo'));
    this.fuso = s.utcOffset;
    this.panel.paintLive?.();
  }
  iniciar() { this.aplicar(); document.body.classList.add('entrando'); }
  /** Pousou: pins aparecem devagar e o botão de sincronizar surge depois. */
  pousou() {
    setTimeout(() => document.body.classList.remove('entrando'), 900);
    setTimeout(() => this.btn.classList.add('on'), 2600);
  }
  alternar() {
    const s = ctx.state;
    this.sync = !this.sync;
    if (this.sync) {
      s.live = true; s.lapse = false; this.weather.setMode('real'); this.weather.fetchReal(true);
      $('wxSeg')?.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.wx === 'real'));
      this.btn.querySelector('span').textContent = 'Dados reais · voltar ao modo estúdio';
      toast(`Hora, sol, clima e nuvens reais${s.placeName ? ' · ' + s.placeName : ''}`, 3200);
    } else {
      this.aplicar();
      this.btn.querySelector('span').textContent = 'Sincronizar dados reais da cidade';
      toast('Modo estúdio · 15h, céu limpo', 2400);
    }
    this.btn.classList.toggle('real', this.sync);
    this.panel.paintLive?.();
  }
  update() {
    // trocou de cidade/fuso sem sincronizar: mantém 15h locais
    const s = ctx.state;
    if (!this.sync && s.utcOffset !== this.fuso && !s.live) this.aplicar();
  }
}
