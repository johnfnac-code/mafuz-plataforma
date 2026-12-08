// Câmera cinematográfica: voo "zoom-and-pan" (sobe, cruza, desce) entre dois
// pontos geográficos, com trajetória que contorna o relevo e órbita lenta na
// chegada. Serve para a intro (espaço → sua rua), teletransporte e imóveis.
import * as THREE from 'three';
import { ctx, D2R, R2D, clamp, lerp, smooth, haversine, bearing, destination } from './core.js';
import { FINE } from './world.js';

const _p = new THREE.Vector3(), _g = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = new THREE.Vector3();
const slerpLL = (a, b, t) => {
  const v = ll => new THREE.Vector3(Math.cos(ll.lat * D2R) * Math.cos(ll.lon * D2R), Math.cos(ll.lat * D2R) * Math.sin(ll.lon * D2R), Math.sin(ll.lat * D2R));
  const va = v(a), vb = v(b), om = Math.acos(clamp(va.dot(vb), -1, 1));
  if (om < 1e-9) return { lat: a.lat, lon: a.lon };
  const r = va.multiplyScalar(Math.sin((1 - t) * om) / Math.sin(om)).add(vb.multiplyScalar(Math.sin(t * om) / Math.sin(om)));
  return { lat: Math.asin(clamp(r.z, -1, 1)) * R2D, lon: Math.atan2(r.y, r.x) * R2D };
};
const easeLongo = t => t < .5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2; // quíntica: mergulho do espaço / viagens longas
const easeSuave = t => .5 - .5 * Math.cos(Math.PI * t);                          // senoide: pico de velocidade baixo (sem tranco)
let ease = easeLongo;

/**
 * "Vista bonita" para pousar numa cidade: lê o relevo em volta do destino (12 rumos × 1,5/3/6 km, uma
 * chamada com cache no servidor) e escolhe o rumo com montanha ao fundo ou mar à vista, sem morro na frente
 * da câmera. Horizonte baixo (−8° a −12°), como uma foto de cartão-postal. Sem relevo: sol atrás da câmera.
 */
export async function vistaBonita(lat, lon) {
  const R = [1500, 3000, 6000], N = 12, pts = [{ lat, lon }];
  for (let i = 0; i < N; i++) for (const d of R) pts.push(destination({ lat, lon }, i * 30, d));
  for (let i = 0; i < N; i++) pts.push(destination({ lat, lon }, i * 30, 900));   // onde a câmera fica (lado oposto)
  try {
    const q = `latitude=${pts.map(p => p.lat.toFixed(4)).join(',')}&longitude=${pts.map(p => p.lon.toFixed(4)).join(',')}`;
    const r = await fetch('api/elevacao?' + q); if (!r.ok) throw 0;
    const e = (await r.json()).elevation; const e0 = e[0];
    let melhor = null, nota = -Infinity, relevoMax = 0;
    for (let i = 0; i < N; i++) {
      let n = 0;
      R.forEach((d, k) => { const v = e[1 + i * 3 + k]; const rel = Math.max(0, v - e0); relevoMax = Math.max(relevoMax, rel); n += rel * [1.2, 1, .7][k]; if (v <= .5 && e0 > -1) n += 90; });
      const atras = e[1 + N * 3 + ((i + 6) % N)];           // terreno onde a câmera ficaria
      if (atras > e0 + 140) n -= 400;
      if (n > nota) { nota = n; melhor = i * 30; }
    }
    if (nota > 40) {
      const montanha = relevoMax > 600;
      return { heading: melhor, pitch: montanha ? -7 : -11, dist: montanha ? 2400 : 1150 };
    }
  } catch (e) { }
  const sol = ctx.sky?.info?.az; // sem relevo: sol atrás da câmera (luz de frente na cena)
  return { heading: sol != null ? ((sol * R2D + 180) % 360 + 360) % 360 : 20, pitch: -12, dist: 1050 };
}

export class Travel {
  constructor() {
    this.job = null; this.orbit = null;
    ctx.inputHooks.push(() => this.cancel(true));
  }
  get active() { return !!this.job; }

  /**
   * @param o.lat,o.lon alvo · o.h altura elipsoidal do solo (null = estimar)
   * @param o.dist distância da câmera ao alvo na chegada · o.pitch graus (negativo olha para baixo)
   * @param o.heading rumo de chegada (graus) · o.dur s · o.orbit girar ao chegar
   */
  flyTo(o) {
    const { world, camera, state } = ctx;
    this.orbit = null;
    const start = world.sceneToLL(camera.position);
    const G = { lat: o.lat, lon: o.lon, h: o.h ?? world.groundHeight(o.lat, o.lon, state.groundH) ?? o.guessH ?? state.groundH };
    const pitch = (o.pitch ?? -28) * D2R;
    // pouso sempre abaixo das nuvens fechadas: encurta a distância se a altura final passaria do teto
    let dist = o.dist ?? 600;
    const teto = ctx.state.tetoNuvem; if (teto && dist * Math.sin(-pitch) > teto) dist = Math.max(60, teto / Math.max(.2, Math.sin(-pitch)));
    const d = haversine(start, G);
    const heading = o.heading ?? (d > 30 ? bearing(start, G) : state.heading);
    const back = destination(G, heading + 180, dist * Math.cos(pitch));
    const end = { lat: back.lat, lon: back.lon, h: G.h + dist * Math.sin(-pitch) };
    const dh = Math.abs(start.h - end.h);
    const dur = o.dur ?? clamp(3.2 + 1.25 * Math.log10(1 + d / 150) + .5 * Math.log10(1 + dh / 500), 3.2, 9);
    // arco: sobe proporcional à distância (para enxergar o destino), sem passar do necessário
    const fator = d < 3000 ? .07 : d < 30000 ? .2 : .38;
    let arc = Math.max(0, Math.min(d * fator, 5e6) - Math.max(start.h - G.h, end.h - G.h) * .55);
    // anticolisão: amostra o relevo no caminho (curtas distâncias, tiles já em memória)
    if (d < 60000) {
      for (let i = 1; i < 24; i++) {
        const s = i / 24, e = ease(s), ll = slerpLL(start, end, e);
        const hp = lerp(start.h, end.h, e) + arc * Math.sin(Math.PI * e);
        const g = world.groundHeight(ll.lat, ll.lon, state.groundH);
        if (g != null) { const need = g + 140 - hp; if (need > 0) arc += need / Math.max(.2, Math.sin(Math.PI * e)); }
      }
    }
    state.busy = true;
    // começa a carregar o detalhe do destino já na partida (pré-carga fora do campo de visão)
    if (G.h < 9000) world.setDestination(end, G);
    // viagens longas (ou descendo do espaço): transição cinematográfica atravessando um banco de nuvens antes do pouso
    const trans = d > 50000 || start.h > 30000 ? 1 : 0;
    const longo = d > 30000 || start.h > 20000;
    this.job = { longo, start, end, G, arc, dur, t: 0, q0: camera.quaternion.clone(), dist, pitch, heading, o, frame: 0, lift: 0, cancellable: o.cancellable !== false, trans };
  }

  cancel(byUser) {
    if (byUser && this.job && !this.job.cancellable) return;
    if (this.job) { this.job = null; ctx.state.busy = false; }
    this.orbit = null;
  }

  update(dt) {
    const { world, camera, state } = ctx;
    if (this.orbit) return this.updateOrbit(dt);
    const j = this.job; if (!j) return;
    j.t += dt; j.frame++;
    const s = clamp(j.t / j.dur, 0, 1);
    ease = j.longo ? easeLongo : easeSuave;
    const e = ease(s);
    // horizontal começa um pouco depois (sobe primeiro) e termina um pouco antes
    const eh = ease(clamp((s - .06) / .86, 0, 1));
    const ll = slerpLL(j.start, j.end, j.arc > 2000 ? eh : e);
    // refina a altura do solo no destino quando os tiles de lá chegam
    if (j.frame % 6 === 0 && s > .3) {
      const g = world.groundHeight(j.G.lat, j.G.lon, j.G.h);
      if (g != null && Math.abs(g - j.G.h) > 1.5) { const dlt = g - j.G.h; j.G.h += dlt; j.end.h += dlt; }
    }
    let h = lerp(j.start.h, j.end.h, e) + j.arc * Math.sin(Math.PI * e) + j.lift;
    world.llToScene(ll.lat, ll.lon, h, camera.position);
    // olhar: começa onde estava, depois mira o caminho à frente e por fim o alvo
    const ahead = slerpLL(j.start, j.end, Math.min(1, (j.arc > 2000 ? eh : e) + .18));
    const pAhead = world.llToScene(ahead.lat, ahead.lon, j.G.h, _p);
    const pG = world.llToScene(j.G.lat, j.G.lon, j.G.h, _g);
    const w = smooth(.12, .7, s);
    const look = pAhead.lerp(pG, j.arc > 2000 || j.start.h > 20000 ? Math.max(w, .55) : w);
    world.upAt(camera.position, _up);
    this.frame(look, j.o, smooth(.5, 1, s));
    _m.lookAt(camera.position, look, _up);
    _q.setFromRotationMatrix(_m);
    camera.quaternion.copy(j.q0).slerp(_q, smooth(0, j.longo ? .3 : .5, s)); // giro suave, sem "chicote"
    camera.up.copy(_up);
    // folga extra se o relevo real (tiles recém-chegados) pedir
    const gnd = state.groundKnown ? state.groundH : null;
    if (gnd != null && h - gnd < 40) j.lift += (40 - (h - gnd)) * .5;
    // chegada só com detalhe máximo: perto do fim, se o tile fino do destino ainda não
    // chegou, o tempo desacelera (até 6 s extras) sob uma névoa cinematográfica
    if (s > .78 && !j.fineOk && j.frame % 6 === 0) {
      const g = world.groundSample(j.G.lat, j.G.lon, j.G.h);
      const st = world.tiles.stats;
      // pronto: tile de detalhe máximo no alvo, ou nada mais carregando/processando (já é o máximo disponível ali)
      j.fineOk = !!(g && g.r <= FINE) || (s > .9 && st.downloading + st.parsing === 0);
    }
    if (s > .78 && !j.fineOk && (j.wait || 0) < 6) { j.t -= dt * .7; j.wait = (j.wait || 0) + dt; state.veil = Math.min(1, (state.veil || 0) + dt * 1.5); }
    else state.veil = Math.max(0, (state.veil || 0) - dt * .8);
    if (s >= 1) {
      world.clearDestination();
      this.job = null; state.busy = false;
      const done = j.o.onArrive;
      // recentra a cena no destino (precisão)
      if (haversine(world.origin, j.G) > 6000) world.setOrigin(j.G.lat, j.G.lon);
      // órbita (ou o "respiro" lento depois de pousar numa vista) começa parada e acelera devagar
      if (j.o.orbit || j.o.respiro) this.orbit = { G: j.G, dist: j.dist, pitch: j.pitch, ang: j.heading + 180, speed: 0, alvo: j.o.orbitSpeed ?? (j.o.respiro ? .55 : 1.6), o: j.o };
      done?.();
    }
  }

  updateOrbit(dt) {
    const { world, camera } = ctx; const o = this.orbit;
    if (o.alvo != null) o.speed += (o.alvo - o.speed) * Math.min(1, dt * .35);
    o.ang = (o.ang + o.speed * dt) % 360;
    const p = destination(o.G, o.ang, o.dist * Math.cos(o.pitch));
    world.llToScene(p.lat, p.lon, o.G.h + o.dist * Math.sin(-o.pitch), camera.position);
    const pG = world.llToScene(o.G.lat, o.G.lon, o.G.h, _g);
    world.upAt(camera.position, _up);
    if (o.o) this.frame(pG, o.o, 1);
    camera.up.copy(_up); camera.lookAt(pG);
  }
  /** Desloca o ponto de mira para o alvo ficar ao lado do card (direita no desktop, embaixo no celular). */
  frame(look, o, k) {
    if (!o || (!o.shift && !o.shiftDown) || k <= 0) return;
    const cam = ctx.camera.position;
    const dir = new THREE.Vector3().subVectors(look, cam);
    const dist = dir.length(); dir.normalize();
    const right = new THREE.Vector3().crossVectors(dir, _up).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, dir).normalize();
    look.addScaledVector(right, (o.shift || 0) * dist * k).addScaledVector(camUp, -(o.shiftDown || 0) * dist * k);
  }
}
