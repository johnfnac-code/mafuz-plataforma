// Som ambiente procedural (sem arquivos de áudio):
//  - vento proporcional à altitude e à velocidade; chuva pela intensidade; trovões com atraso;
//  - pássaros (5h30–10h30): INDIVÍDUOS de espécies brasileiras comuns (sabiá-laranjeira,
//    bem-te-vi, rolinha, tico-tico, cambacica, joão-de-barro), cada um num lugar (distância e
//    lado), com o seu canto repetido com pequenas variações, em sessões com pausas longas;
//    timbre com harmônicos, contorno de altura contínuo, vibrato lento e reverberação ao ar livre;
//  - mar (perto da costa): rumor grave contínuo + ondas quebrando em séries irregulares
//    (crescendo, estouro, espuma recuando), mais abafado com a distância e a altitude.
import { ctx, clamp, smooth, lerp, localHour } from './core.js';

const R = Math.random, rr = (a, b) => a + R() * (b - a);
const pick = w => { let s = 0; for (const k in w) s += w[k]; let r = R() * s; for (const k in w) if ((r -= w[k]) <= 0) return k; return Object.keys(w)[0]; };
const curve = (n, fn) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = fn(i / (n - 1)); return a; };
// envelope de nota: ataque curto, corpo e soltura suave (sem cliques)
const env = (atk = .12, rel = .35) => curve(48, x => x < atk ? Math.sin(x / atk * Math.PI / 2) : x > 1 - rel ? Math.cos((x - 1 + rel) / rel * Math.PI / 2) ** 1.5 : 1);

// pesos das espécies (o que se ouve numa manhã de bairro arborizado em BH/Rio)
const ESPECIES = { sabia: 24, bemtevi: 20, cambacica: 17, ticotico: 15, rolinha: 15, joao: 9 };
// [repetições por sessão], [intervalo entre cantos s]
const RITMO = {
  sabia: [[3, 7], [2.2, 4.5]], bemtevi: [[2, 4], [5, 11]], cambacica: [[3, 6], [1.4, 3.8]],
  ticotico: [[2, 5], [4, 8]], rolinha: [[4, 9], [1.7, 2.6]], joao: [[1, 2], [14, 28]]
};

export class Audio {
  constructor() { this.ac = null; this.bufs = {}; }
  start() {
    if (this.ac) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ac = this.ac = new AC();
    this.master = ac.createGain(); this.master.gain.value = ctx.state.sound ? .9 : 0; this.master.connect(ac.destination);
    // vento
    const wn = this.noise(4); this.windF = ac.createBiquadFilter(); this.windF.type = 'lowpass'; this.windF.frequency.value = 400;
    this.windG = ac.createGain(); this.windG.gain.value = 0; wn.connect(this.windF).connect(this.windG).connect(this.master); wn.start();
    // chuva
    const rn = this.noise(3); const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    this.rainG = ac.createGain(); this.rainG.gain.value = 0; rn.connect(hp).connect(lp).connect(this.rainG).connect(this.master); rn.start();
    // reverberação ao ar livre (resposta gerada: reflexões esparsas + cauda que escurece)
    this.verb = ac.createConvolver(); this.verb.buffer = this.makeIR(2.4);
    this.verbG = ac.createGain(); this.verbG.gain.value = .55; this.verb.connect(this.verbG).connect(this.master);
    this.setupBirds(); this.setupSea();
    // trânsito: ronco grave dos motores + chiado dos pneus, pela quantidade de carros perto da câmera
    const tn = this.noise(5, 'brown'), tf = ac.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = 160; tf.Q.value = .7;
    const pn = this.noise(4, 'white'), pf = ac.createBiquadFilter(); pf.type = 'bandpass'; pf.frequency.value = 1300; pf.Q.value = .5;
    this.trafG = ac.createGain(); this.trafG.gain.value = 0; const pg = ac.createGain(); pg.gain.value = .12;
    tn.connect(tf).connect(this.trafG); pn.connect(pf).connect(pg).connect(this.trafG); this.trafG.connect(this.master); tn.start(); pn.start();
  }

  /** Ruído em buffer compartilhado (branco + marrom). Retorna uma fonte nova em loop. */
  noise(sec = 4, cor = 'mix') {
    const ac = this.ac, k = sec + cor;
    if (!this.bufs[k]) {
      const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = R() * 2 - 1; last = (last + .02 * w) / 1.02;
        d[i] = cor === 'brown' ? last * 3.5 : cor === 'white' ? w * .5 : w * .5 + last * 3.5;
      }
      this.bufs[k] = b;
    }
    const s = ac.createBufferSource(); s.buffer = this.bufs[k]; s.loop = true; return s;
  }
  makeIR(sec) {
    const ac = this.ac, n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ac.sampleRate, k = Math.min(.92, .25 + t * .45); // a cauda perde agudos com o tempo
        lp = lp * k + (R() * 2 - 1) * (1 - k);
        d[i] = lp * Math.exp(-t * 3.1) * 2.2;
      }
      // reflexões em fachadas e árvores próximas
      for (let e = 0; e < 7; e++) { const i = Math.floor(ac.sampleRate * rr(.012, .16)); d[i] += (R() < .5 ? -1 : 1) * rr(.15, .45); }
    }
    return b;
  }
  setOn(v) { ctx.state.sound = v; if (this.master) this.master.gain.setTargetAtTime(v ? .9 : 0, this.ac.currentTime, .2); }
  thunder(delay, strong) {
    if (!this.ac || !ctx.state.sound) return;
    const ac = this.ac, t = ac.currentTime + delay, s = this.noise(5, 'brown');
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = strong ? 260 : 160;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(strong ? 1.4 : .7, t + .08);
    g.gain.exponentialRampToValueAtTime(.3, t + .9); g.gain.exponentialRampToValueAtTime(.001, t + 4.5);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 5);
  }

  // =====================================================================
  // PÁSSAROS
  // =====================================================================
  setupBirds() {
    const ac = this.ac;
    this.birdBus = ac.createGain(); this.birdBus.gain.value = 0; this.birdBus.connect(this.master);
    this.birdSend = ac.createGain(); this.birdSend.gain.value = 0; this.birdSend.connect(this.verb);
    // timbres: quase senoidal (assobio) e "rouco" (bem-te-vi)
    const pw = (h) => ac.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h]));
    this.waves = { limpo: pw([1, .06, .02]), flauta: pw([1, .12, .05, .02]), rouco: pw([1, .38, .22, .12, .06]), arrulho: pw([1, .18, .03]) };
    this.birds = []; for (let i = 0; i < 6; i++) this.birds.push(this.newBird(i));
  }
  newBird(i, especie) {
    const ac = this.ac, sp = especie || pick(ESPECIES);
    const b = { sp, i, motif: null, next: ac.currentTime + rr(1, 12) + i * 1.5, left: 0 };
    this.placeBird(b);
    return b;
  }
  /** Lugar do pássaro: lado (pan) e distância (volume, abafamento e quanto vai para a reverberação). */
  placeBird(b) {
    const ac = this.ac;
    if (!b.out) {
      b.lp = ac.createBiquadFilter(); b.lp.type = 'lowpass'; b.lp.Q.value = .5;
      b.out = ac.createGain(); b.pan = ac.createStereoPanner(); b.dry = ac.createGain(); b.wet = ac.createGain();
      b.out.connect(b.lp).connect(b.pan); b.pan.connect(b.dry).connect(this.birdBus); b.pan.connect(b.wet).connect(this.birdSend);
    }
    const d = b.sp === 'rolinha' ? rr(.25, .7) : rr(.12, 1); // 0 = no galho ao lado, 1 = do outro lado da rua
    b.dist = d;
    b.pan.pan.value = rr(-.85, .85);
    b.dry.gain.value = .85 * (1 - d) ** 1.4 + .05;
    b.wet.gain.value = .12 + d * .55;
    b.lp.frequency.value = 11000 - d * 7500;
  }
  /** Uma nota: altura contínua (curva), envelope suave, vibrato opcional e aspereza (AM). */
  note(b, t0, dur, fcurve, vol, onda = 'limpo', am = 0) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.setPeriodicWave(this.waves[onda]);
    o.frequency.setValueAtTime(fcurve[0], t0);
    o.frequency.setValueCurveAtTime(fcurve, t0, dur);
    g.gain.setValueAtTime(0, t0);
    const e = env(Math.min(.25, .012 / dur + .05), .3); for (let i = 0; i < e.length; i++) e[i] *= vol;
    g.gain.setValueCurveAtTime(e, t0, dur);
    let tail = g;
    if (am) { // aspereza: modulação de amplitude rápida (garganta)
      const m = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      m.gain.value = 1 - am; lfo.frequency.value = rr(70, 110); lg.gain.value = am;
      lfo.connect(lg).connect(m.gain); g.connect(m); tail = m; lfo.start(t0); lfo.stop(t0 + dur + .05);
    }
    o.connect(g); tail.connect(b.out);
    o.start(t0); o.stop(t0 + dur + .05);
  }
  /** Canta o "tema" do indivíduo (mesmo canto, com pequenas variações a cada vez). Retorna a duração. */
  sing(b) {
    const t = this.ac.currentTime + .03, V = rr(.85, 1.1);
    const vib = (f, d, rate = rr(5, 8), dep = .012) => x => f(x) * (1 + Math.sin(x * d * rate * 6.283) * dep);
    switch (b.sp) {
      case 'sabia': { // frases flautadas, cada vez um pouco diferentes
        if (!b.motif || R() < .35) {
          const base = rr(1700, 2600), n = 3 + Math.floor(R() * 4);
          b.motif = Array.from({ length: n }, () => ({ f: base * rr(.8, 1.3), s: rr(-.22, .18), d: rr(.11, .28), g: rr(.04, .13) }));
        } else { const m = b.motif[Math.floor(R() * b.motif.length)]; m.f *= rr(.93, 1.07); } // muda uma nota
        let tt = t;
        for (const m of b.motif) {
          const f = x => m.f * (1 + m.s * x + .06 * Math.sin(x * Math.PI));
          this.note(b, tt, m.d, curve(32, vib(f, m.d)), .2 * V, 'flauta'); tt += m.d + m.g;
        }
        return tt - t;
      }
      case 'bemtevi': { // "bem-te-VI" (rouco e alto)
        const f = b.motif || (b.motif = rr(2300, 2700));
        this.note(b, t, .09, curve(16, x => f * (1 + .18 * x)), .26 * V, 'rouco', .25);
        this.note(b, t + .16, .08, curve(16, x => f * (1.08 - .12 * x)), .22 * V, 'rouco', .25);
        this.note(b, t + .31, .3, curve(40, x => f * (1.12 + .28 * Math.sin(Math.min(1, x * 1.6) * Math.PI * .5) - .45 * Math.max(0, x - .55))), .3 * V, 'rouco', .3);
        return .62;
      }
      case 'rolinha': { // arrulho grave "fo-go"
        const f = b.motif || (b.motif = rr(540, 640));
        this.note(b, t, .2, curve(16, x => f * (1.02 - .05 * x)), .3 * V, 'arrulho');
        this.note(b, t + .32, .28, curve(16, x => f * (.98 - .06 * x)), .28 * V, 'arrulho');
        return .62;
      }
      case 'ticotico': { // dois assobios e um trinadinho
        const f = b.motif || (b.motif = rr(3600, 4300));
        this.note(b, t, .22, curve(24, x => f * (1.05 - .18 * x)), .16 * V, 'limpo');
        this.note(b, t + .32, .18, curve(24, x => f * (1.12 - .16 * x)), .15 * V, 'limpo');
        let tt = t + .58; const n = 4 + Math.floor(R() * 4);
        for (let i = 0; i < n; i++) { this.note(b, tt, .035, curve(8, x => f * .78 * (1 + .1 * x)), .11 * V, 'limpo'); tt += .055; }
        return tt - t;
      }
      case 'cambacica': { // piados agudos e rápidos, irregulares
        let tt = t; const n = 3 + Math.floor(R() * 7);
        for (let i = 0; i < n; i++) {
          const f = rr(4300, 6800), d = rr(.03, .065), sw = rr(-.3, .15);
          this.note(b, tt, d, curve(10, x => f * (1 + sw * x)), .09 * V, 'limpo'); tt += d + rr(.03, .14);
        }
        return tt - t;
      }
      case 'joao': { // trinado longo que acelera e desce (às vezes em dueto)
        let tt = t, iv = .11; const f0 = rr(2500, 2900), n = 16 + Math.floor(R() * 10);
        for (let i = 0; i < n; i++) {
          const f = f0 * (1 - .22 * i / n);
          this.note(b, tt, .045, curve(8, x => f * (.96 + .1 * x)), .2 * V * (1 - .3 * i / n), 'flauta'); tt += iv; iv = Math.max(.052, iv * .955);
        }
        return tt - t;
      }
    }
    return 1;
  }
  updateBirds(dt) {
    const s = ctx.state, h = localHour(), now = this.ac.currentTime;
    // coro do amanhecer: pico logo depois do nascer do sol, vai rareando até 10h30
    const window_ = smooth(5.3, 5.8, h) * (1 - smooth(10.1, 10.6, h));
    const chorus = window_ * lerp(.45, 1, 1 - smooth(6.6, 9.5, h));
    const level = chorus * (1 - clamp(s.rain / 6, 0, 1) * .85) * (1 - smooth(120, 700, s.agl)) * (s.storm ? 0 : 1);
    this.birdBus.gain.setTargetAtTime(level * .9, now, .8);
    this.birdSend.gain.setTargetAtTime(level * .9, now, .8);
    if (level < .03) return;
    const ativos = Math.max(1, Math.round(level * this.birds.length));
    for (const b of this.birds) {
      if (b.i >= ativos || now < b.next) continue;
      if (b.left > 0) {
        const dur = this.sing(b); b.left--;
        const [, [g0, g1]] = RITMO[b.sp];
        b.next = now + dur + rr(g0, g1) / (.55 + .45 * level);
      } else {
        // pausa entre sessões; às vezes o pássaro voa para outro galho ou chega outro
        const [[r0, r1]] = RITMO[b.sp];
        b.left = r0 + Math.floor(R() * (r1 - r0 + 1));
        b.next = now + rr(7, 26) / (.5 + .5 * level);
        if (R() < .3) { if (R() < .5) { b.sp = pick(ESPECIES); b.motif = null; } this.placeBird(b); }
      }
    }
    // bando passando (raro): batidas de asa atravessando o estéreo
    if (R() < dt * .012 * level) this.flock();
  }
  flock() {
    const ac = this.ac, t = ac.currentTime + .05, s = this.noise(2, 'white'), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
    f.type = 'bandpass'; f.frequency.value = rr(380, 620); f.Q.value = .9;
    const n = 10 + Math.floor(R() * 8), side = R() < .5 ? -1 : 1;
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < n; i++) { const k = t + i * rr(.07, .1), a = .16 * Math.sin(Math.PI * (i + .5) / n); g.gain.linearRampToValueAtTime(a, k + .02); g.gain.linearRampToValueAtTime(a * .15, k + .065); }
    g.gain.linearRampToValueAtTime(0, t + n * .1 + .1);
    p.pan.setValueAtTime(-.8 * side, t); p.pan.linearRampToValueAtTime(.8 * side, t + n * .09);
    s.connect(f).connect(g).connect(p).connect(this.birdBus); p.connect(this.birdSend);
    s.start(t); s.stop(t + n * .1 + .2);
  }

  // =====================================================================
  // MAR
  // =====================================================================
  setupSea() {
    const ac = this.ac;
    this.seaBus = ac.createGain(); this.seaBus.gain.value = 0; this.seaBus.connect(this.master);
    this.seaLP = ac.createBiquadFilter(); this.seaLP.type = 'lowpass'; this.seaLP.frequency.value = 3000; this.seaLP.connect(this.seaBus);
    // rumor contínuo (o mar ao fundo, longe e perto)
    const bed = this.noise(6, 'brown'), bf = ac.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 380;
    this.bedG = ac.createGain(); this.bedG.gain.value = .25; bed.connect(bf).connect(this.bedG).connect(this.seaLP); bed.start();
    // chiado suave da espuma sempre presente
    const hs = this.noise(5, 'white'), hf = ac.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 2200; hf.Q.value = .4;
    this.hissG = ac.createGain(); this.hissG.gain.value = .025; hs.connect(hf).connect(this.hissG).connect(this.seaLP); hs.start();
    this.nextWave = 0; this.waveN = 0;
  }
  /** Uma onda: cresce, estoura e a espuma recua. `forca` 0..1 (as séries trazem ondas maiores). */
  wave(forca) {
    const ac = this.ac, t = ac.currentTime + .05;
    const sobe = rr(1.4, 2.4), estoura = t + sobe, rola = rr(2.6, 4.5), pan = rr(-.45, .45);
    // corpo da onda (ruído marrom + branco), filtro abrindo no estouro
    const s = this.noise(6), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
    f.type = 'lowpass'; f.Q.value = .6; p.pan.value = pan;
    f.frequency.setValueAtTime(220, t); f.frequency.exponentialRampToValueAtTime(700 + 500 * forca, estoura - .2);
    f.frequency.exponentialRampToValueAtTime(2600 + 1800 * forca, estoura + .15); f.frequency.exponentialRampToValueAtTime(900, estoura + rola);
    const A = .45 + .55 * forca;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16 * A, estoura - .25);
    g.gain.linearRampToValueAtTime(.62 * A, estoura + .12); g.gain.setTargetAtTime(.0001, estoura + .3, rola / 3.2);
    s.connect(f).connect(g).connect(p).connect(this.seaLP);
    s.start(t); s.stop(estoura + rola + 1.5);
    // espuma recuando pela areia (chiado agudo que vai sumindo e "atravessa" um pouco)
    const w = this.noise(5, 'white'), hf = ac.createBiquadFilter(), hg = ac.createGain(), hp = ac.createStereoPanner();
    hf.type = 'highpass'; hf.frequency.value = 2400; hp.pan.setValueAtTime(pan * .6, estoura); hp.pan.linearRampToValueAtTime(-pan * .4, estoura + rola + 1);
    const tf = estoura + rola * .35;
    hg.gain.setValueAtTime(0, estoura); hg.gain.linearRampToValueAtTime(.09 * A, tf); hg.gain.setTargetAtTime(.0001, tf + .2, rola / 2.4);
    w.connect(hf).connect(hg).connect(hp).connect(this.seaLP);
    w.start(estoura); w.stop(estoura + rola + 2.5);
    // um pouco de ambiência (paredões dos prédios da orla)
    p.connect(this.verb);
  }
  updateSea(dt) {
    const s = ctx.state, now = this.ac.currentTime, near = clamp(s.sea || 0, 0, 1);
    this.seaBus.gain.setTargetAtTime(near * 1.1, now, 1.2);
    // longe/alto: só o rumor grave; perto da areia: estouros nítidos
    this.seaLP.frequency.setTargetAtTime(lerp(650, 5200, near ** 1.3), now, 1);
    this.bedG.gain.setTargetAtTime(.22 + (1 - near) * .25, now, 1);
    if (near < .02) { this.nextWave = 0; return; }
    if (!this.nextWave) this.nextWave = now + rr(.5, 3);
    if (now >= this.nextWave) {
      // séries: a cada 5–8 ondas vem uma sequência de 2–3 maiores
      this.waveN++;
      const serie = this.waveN % (5 + Math.floor(R() * 4)) < 2;
      const mar = 1 + Math.min(.6, (s.windSpeed || 0) * .02 + (s.rain || 0) * .02);
      this.wave(clamp((serie ? rr(.7, 1) : rr(.2, .65)) * mar, 0, 1));
      this.nextWave = now + rr(6.5, 12.5) * (serie ? .8 : 1);
    }
  }

  update(dt = .016) {
    if (!this.ac) return;
    this.updateBirds(dt);
    this.updateSea(dt);
    const s = ctx.state, t = this.ac.currentTime;
    // trilha do Spotify tocando: o ambiente abaixa (ducking) e volta quando pausa
    this.master.gain.setTargetAtTime(s.sound ? (s.musica ? .28 : .9) : 0, t, .8);
    const nCar = ctx.traffic?.on && ctx.traffic.perto ? ctx.traffic.perto : 0;
    this.trafG?.gain.setTargetAtTime(Math.min(.32, Math.sqrt(nCar) * .045) * (1 - smooth(40, 400, s.agl)), t, 1.2);
    const alt = smooth(50, 3000, s.agl), spd = clamp(s.speed / 400, 0, 1);
    this.windG.gain.setTargetAtTime(.025 + alt * .09 + spd * .12 + s.windSpeed * .004, t, .4);
    this.windF.frequency.setTargetAtTime(280 + spd * 900 + alt * 300, t, .4);
    const under = s.camLL.h < s.groundH + 1500 ? 1 - smooth(200, 1400, s.agl) : 0;
    this.rainG.gain.setTargetAtTime(clamp(s.rain / 15, 0, 1) * .55 * under, t, .6);
  }
}
