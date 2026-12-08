// Tours de câmera.
//  - Cinematográficos: trajetórias animadas no Blender (blender/tours.py →
//    assets/tours/<id>.glb) sobre os pontos de data/tours.json, tocadas com
//    letterbox, legendas e a hora/clima atuais.
//  - "Imóveis da região": voo de imóvel em imóvel, com o card aberto alguns segundos.
// Qualquer toque, clique ou Esc encerra o tour e devolve o controle.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, $, toast, haversine } from './core.js';

const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _nN = new THREE.Vector3();

/**
 * Pré-carrega a vista completa de várias poses (câmeras virtuais) com a câmera real já na primeira,
 * atrás do véu "Preparando a vista…". Termina quando a fila de tiles zera por 1,2 s (máx. 20 s).
 * Usado pelos tours de cinema, prévias de bairro e pela apresentação.
 */
export async function prepararVista(poses, texto = 'Preparando a vista…', maxMs = 20000) {
  const w = ctx.world, veu = document.getElementById('preparo'), txt = document.getElementById('preparoTxt');
  const cams = poses.map(p => { const c = new THREE.PerspectiveCamera(ctx.camera.fov, ctx.camera.aspect, 1, 1e8); c.position.copy(p.pos); c.quaternion.copy(p.q); c.up.copy(p.up || ctx.camera.up); c.updateMatrixWorld(); w.usePreCam(c, true); return c; });
  const busy0 = ctx.state.busy; ctx.state.busy = true; ctx.travel?.cancel();
  ctx.camera.position.copy(poses[0].pos); ctx.camera.quaternion.copy(poses[0].q); if (poses[0].up) ctx.camera.up.copy(poses[0].up); ctx.camera.updateMatrixWorld();
  if (txt) txt.textContent = texto; veu?.classList.add('on');
  const t0 = performance.now(); let calmo = 0;
  while (performance.now() - t0 < maxMs) {
    await new Promise(r => setTimeout(r, 250));
    ctx.camera.position.copy(poses[0].pos); ctx.camera.quaternion.copy(poses[0].q); ctx.camera.updateMatrixWorld();
    const st = w.tiles.stats, fila = st.downloading + st.parsing;
    if (txt) txt.textContent = fila ? `${texto} ${fila} partes` : texto;
    if (fila === 0 && performance.now() - t0 > 1500) { if ((calmo += 250) >= 1200) break; } else calmo = 0;
  }
  cams.forEach(c => w.usePreCam(c, false));
  veu?.classList.remove('on');
  ctx.state.busy = busy0;
}
const ease = t => t * t * t * (t * (t * 6 - 15) + 10);

export class Tours {
  constructor() {
    this.cache = new Map(); this.active = null;
    this.sub = document.createElement('div'); this.sub.className = 'tour-sub'; document.body.appendChild(this.sub);
    const stop = e => { if (this.active && !(e.target?.closest?.('.tour-sub'))) this.stop(); };
    addEventListener('keydown', e => { if (this.active && (e.key === 'Escape' || !/INPUT/.test(e.target.tagName))) this.stop(); }, true);
    addEventListener('pointerdown', stop, true);
  }
  async init() { this.cfg = await fetch('data/tours.json').then(r => r.json()); }
  async play(id) {
    if (!this.cfg) await this.init();
    if (id === 'imoveis') return this.playImoveis();
    const tour = this.cfg.tours.find(t => t.id === id); if (!tour) return;
    let g = this.cache.get(id);
    if (!g) { toast('Preparando o tour…', 1500); g = await new GLTFLoader().loadAsync(`assets/tours/${id}.glb`); this.cache.set(id, g); }
    const node = g.scene.getObjectByName('TourCam');
    const mixer = new THREE.AnimationMixer(g.scene);
    const action = mixer.clipAction(g.animations[0]); action.setLoop(THREE.LoopOnce); action.clampWhenFinished = true; action.play();
    // momentos das legendas: o passo i é alcançado quando ease(t) = i/(n-1)
    const n = tour.passos.length, inv = s => { let a = 0, b = 1; for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (ease(m) < s) a = m; else b = m; } return a; };
    const cues = tour.passos.map((p, i) => ({ t: inv(i / (n - 1)) * g.animations[0].duration, txt: p.legenda })).filter(c => c.txt);
    // vista completa ANTES de começar: amostra 5 poses do trajeto, pré-carrega todas e só então roda
    const dur = g.animations[0].duration, poses = [];
    for (const f of [0, .25, .5, .75, 1]) { mixer.setTime(f * dur); g.scene.updateMatrixWorld(true); poses.push(this.pose(node)); }
    mixer.setTime(0);
    await prepararVista(poses, 'Preparando a vista do tour…');
    this.begin({ kind: 'cinema', mixer, node, dur, t: 0, cues, nome: tour.nome });
  }
  /** Pose da câmera do Blender (glTF: x = leste, y = altura, z = −norte) em coordenadas da cena. */
  pose(node) {
    const A = this.cfg.ancora, mLon = 111320 * Math.cos(A[0] * Math.PI / 180), w = ctx.world;
    const lat = A[0] - node.position.z / 110540, lon = A[1] + node.position.x / mLon;
    const pos = w.llToScene(lat, lon, node.position.y, new THREE.Vector3()), b = w.basisAt(lat, lon);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(b.E, b.U, b.N.clone().negate())).multiply(node.quaternion);
    return { pos, q, up: b.U.clone() };
  }
  begin(job) {
    this.stop(true);
    ctx.travel.cancel(); ctx.state.busy = true;
    document.body.classList.add('cinema', 'touring');
    this.active = job; this.showSub(job.nome ? `Tour · ${job.nome}` : '', true);
    setTimeout(() => this.ignoreUntil = 0, 0); this.ignoreUntil = performance.now() + 400;
  }
  stop(silent) {
    if (!this.active) return;
    if (performance.now() < (this.ignoreUntil || 0)) return;
    const j = this.active; this.active = null;
    clearTimeout(j.timer);
    ctx.state.busy = false; ctx.travel.cancel();
    document.body.classList.remove('cinema', 'touring'); ctx.state.cinema = false;
    this.sub.classList.remove('on');
    if (!silent) toast('Tour encerrado · você está no controle', 2200);
  }
  showSub(txt, kicker) { if (!txt) return; this.sub.innerHTML = kicker ? `<small>mafuz earth</small>${txt}` : txt; this.sub.classList.remove('on'); void this.sub.offsetWidth; this.sub.classList.add('on'); }

  update(dt) {
    const j = this.active; if (!j || j.kind !== 'cinema') return;
    j.t += dt; j.mixer.update(dt);
    for (const c of j.cues) if (!c.shown && j.t >= c.t) { c.shown = true; this.showSub(c.txt); }
    // posição: glTF (x = leste, y = altura, z = −norte) → lat/lon/h → cena
    const A = this.cfg.ancora, mLon = 111320 * Math.cos(A[0] * Math.PI / 180);
    const e = j.node.position.x, h = j.node.position.y, nn = -j.node.position.z;
    const lat = A[0] + nn / 110540, lon = A[1] + e / mLon, w = ctx.world;
    w.llToScene(lat, lon, h, ctx.camera.position);
    // orientação: eixos glTF → (leste, cima, −norte) da cena
    const b = w.basisAt(lat, lon);
    _m.makeBasis(b.E, b.U, _nN.copy(b.N).negate());
    _q.setFromRotationMatrix(_m);
    ctx.camera.quaternion.copy(_q).multiply(j.node.quaternion);
    ctx.camera.up.copy(b.U);
    if (j.t >= j.dur) { this.stop(true); toast('Fim do tour · você está no controle', 2600); }
  }

  /** Tour dos imóveis Windoor da região (perto da câmera), com o card de cada um. */
  playImoveis() {
    const s = ctx.state, lista = ctx.imoveis.list.filter(i => haversine(s.camLL, i) < 6000).sort((a, b) => b.wsi - a.wsi).slice(0, 6);
    if (!lista.length) return toast('Nenhum imóvel da MAFUZ por perto. Aproxime-se de BH/Nova Lima.');
    const job = { kind: 'imoveis', i: 0 };
    this.begin(job); document.body.classList.remove('cinema'); this.showSub(`Imóveis da região · ${lista.length} destaques`, true);
    const next = () => {
      if (this.active !== job) return;
      if (job.i >= lista.length) { this.stop(true); toast('Fim do tour de imóveis', 2400); ctx.imoveis.close(); return; }
      const im = lista[job.i++];
      ctx.state.busy = false;
      ctx.imoveis.open(im, { fly: false });
      ctx.imoveis.flyTo(im, { cancellable: false, orbit: true, onArrive: () => { if (this.active === job) job.timer = setTimeout(next, 5200); } });
      this.showSub(`${im.titulo} · ${im.bairro}`);
    };
    setTimeout(next, 500);
  }
}
