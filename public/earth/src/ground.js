// SafeGround: a câmera nunca chega a menos de 30 m do chão (nem de telhados).
// 1) raycast vertical a partir de 4 km ACIMA da câmera (pega inclusive o caso de
//    já estar dentro do terreno), só em tiles finos (confiáveis), com BVH;
// 2) se a folga for menor que 30 m, sobe a câmera (suave; imediato se encostar);
// 3) sem tiles finos, usa o relevo real (DEM Open-Meteo, calibrado) como piso
//    e não deixa descer abaixo dele + 150 m.
import * as THREE from 'three';
import { ctx, haversine } from './core.js';

export const MIN_AGL = 30, MAX_AGL = 1000; // o usuário voa entre 30 m e 1 km do solo
const up = new THREE.Vector3();
let frame = 0, lastHit = null;

export function updateGround(flight, dt = .016) {
  const { world, camera, state } = ctx;
  const ll = world.sceneToLL(camera.position, state.camLL);
  world.upAt(camera.position, up);
  frame++;
  const near = ll.h - state.groundH < 3000;
  let hit = null;
  if (ll.h < 60000 && (near || frame % 4 === 0)) hit = world.groundAt(camera.position, 4000);

  if (hit) {
    const g = world.sceneToLL(hit);
    state.groundH = g.h; state.groundKnown = true; lastHit = g;
  } else if (!lastHit || haversine(lastHit, ll) > 1500) {
    state.groundKnown = false;
    const dem = ctx.terrain?.groundEll(ll.lat, ll.lon);
    if (dem != null) state.groundH = dem;
    else if (state.demH != null && (!lastHit || haversine(lastHit, ll) > 3000)) state.groundH = state.demH;
  }
  // sem acerto agora mas com chão conhecido por perto (área ainda carregando): usa a melhor estimativa,
  // a maior entre o último acerto e o relevo DEM, para o piso de 30 m valer também aqui
  if (!hit && state.groundKnown) {
    const dem = ctx.terrain?.groundEll(ll.lat, ll.lon);
    if (dem != null && dem > state.groundH) state.groundH = dem;
  }
  let agl = ll.h - state.groundH;
  if ((hit || state.groundKnown) && agl < MIN_AGL) {
    const need = MIN_AGL - agl;
    // encostou/entrou: corrige na hora; perto do limite: sobe suave (sem tranco)
    const k = agl < 3 ? 1 : Math.min(1, dt * 9);
    camera.position.addScaledVector(up, need * k);
    if (flight) flight.killDown(up);
    agl += need * k;
  } else if (!hit && !state.groundKnown && agl < 150 && ll.h < 60000) {
    camera.position.addScaledVector(up, (150 - agl) * Math.min(1, dt * 6));
    if (flight) flight.killDown(up);
  }
  // teto de 1 km no voo livre (cinemáticas podem passar no meio do caminho)
  // teto: 1 km, ou abaixo da base das nuvens quando a camada baixa está fechada (nunca "nascer no branco")
  // 1 km na cidade; em serra/montanha sobe com o relevo (Alpes: até 4 km) para dar para navegar
  const rel = ctx.terrain?.relevo || 0, alto = ctx.terrain?.altMedia || 0;
  const tetoBase = Math.min(4000, Math.max(MAX_AGL, rel * 1.6, alto > 1800 ? 2500 : 0));
  const TETO = Math.max(60, Math.min(tetoBase, state.tetoNuvem ?? Infinity));
  if (!state.busy && state.ready && agl > TETO && ll.h < 60000) {
    const k = Math.min(1, dt * (agl > TETO + 200 ? 3 : 6));
    camera.position.addScaledVector(up, -(agl - TETO) * k);
    if (flight) flight.killUp(up);
    agl -= (agl - TETO) * k;
  }
  state.agl = agl;
  return agl;
}
