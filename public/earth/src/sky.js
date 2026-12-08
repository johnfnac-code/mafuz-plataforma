// Céu real: posição do sol e da lua (algoritmo do SunCalc) para a lat/lon da
// câmera e a hora (ao vivo ou escolhida), atmosfera de Rayleigh/Mie, estrelas,
// borda atmosférica vista do espaço e luzes para os objetos próprios.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Astro } from './astro.js';
import { ctx, D2R, now, smooth, clamp, lerp } from './core.js';

const RAD = D2R, DAY = 864e5, J1970 = 2440588, J2000 = 2451545, OBL = RAD * 23.4397;
const toDays = d => d.valueOf() / DAY - 0.5 + J1970 - J2000;
const sidereal = (d, lw) => RAD * (280.16 + 360.9856235 * d) - lw;
function azAlt(H, phi, dec) {
  return {
    az: Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI, // a partir do norte
    alt: Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H))
  };
}
function sunCoords(d) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: Math.asin(Math.sin(L) * Math.sin(OBL)), ra: Math.atan2(Math.sin(L) * Math.cos(OBL), Math.cos(L)) };
}
function moonCoords(d) {
  const L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.229350 * d);
  const l = L + RAD * 6.289 * Math.sin(M), b = RAD * 5.128 * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
  return { ra: Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l)), dec: Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l)), dist };
}
export function sunPos(date, lat, lon) {
  const lw = RAD * -lon, phi = RAD * lat, d = toDays(date), c = sunCoords(d);
  return azAlt(sidereal(d, lw) - c.ra, phi, c.dec);
}
export function moonPos(date, lat, lon) {
  const lw = RAD * -lon, phi = RAD * lat, d = toDays(date), c = moonCoords(d);
  const p = azAlt(sidereal(d, lw) - c.ra, phi, c.dec);
  const s = sunCoords(d), sdist = 149598000;
  const ph = Math.acos(Math.sin(s.dec) * Math.sin(c.dec) + Math.cos(s.dec) * Math.cos(c.dec) * Math.cos(s.ra - c.ra));
  const inc = Math.atan2(sdist * Math.sin(ph), c.dist - sdist * Math.cos(ph));
  p.fraction = (1 + Math.cos(inc)) / 2;
  return p;
}
/** Fase real da Lua (SunCalc): 0 nova · .25 quarto crescente · .5 cheia · .75 quarto minguante. */
export function moonPhase(date) {
  const d = toDays(date), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return { fraction: (1 + Math.cos(inc)) / 2, phase: .5 + .5 * inc * (angle < 0 ? -1 : 1) / Math.PI };
}
/** Nascer e pôr do sol (UTC ms) do dia local que contém `date`. */
export function sunTimes(date, lat, lon, utcOffset) {
  const local0 = Math.floor((date.getTime() + utcOffset * 1000) / DAY) * DAY - utcOffset * 1000;
  let rise = null, set = null, prev = sunPos(new Date(local0), lat, lon).alt;
  for (let m = 5; m <= 1440; m += 5) {
    const t = local0 + m * 60000, a = sunPos(new Date(t), lat, lon).alt, ref = -0.833 * RAD;
    if (prev < ref && a >= ref && rise == null) rise = t - 5 * 60000 * (a - ref) / (a - prev);
    if (prev >= ref && a < ref && set == null) set = t - 5 * 60000 * (a - ref) / (a - prev);
    prev = a;
  }
  return { rise, set };
}

const _E = new THREE.Vector3(), _N = new THREE.Vector3(), _U = new THREE.Vector3();
const basis = { E: _E, N: _N, U: _U };
function dirFrom(az, alt, out) {
  return out.set(0, 0, 0).addScaledVector(_E, Math.sin(az) * Math.cos(alt)).addScaledVector(_N, Math.cos(az) * Math.cos(alt)).addScaledVector(_U, Math.sin(alt)).normalize();
}

export class SkySystem {
  constructor() {
    const { scene } = ctx;
    // céu atmosférico (three Sky) com fade para o espaço
    const sky = this.sky = new Sky();
    sky.scale.setScalar(4e5);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    const m = sky.material;
    // opaco + renderOrder baixo = desenhado antes de tudo; o fade para o espaço é feito na cor
    m.transparent = false; m.depthWrite = false; m.depthTest = false;
    m.uniforms.uFade = { value: 1 };
    m.fragmentShader = 'uniform float uFade;\n' + m.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uFade, 1.0 );');
    this.u = m.uniforms;
    this.u.turbidity.value = 4; this.u.rayleigh.value = 1.4; this.u.mieCoefficient.value = .004; this.u.mieDirectionalG.value = .82;
    scene.add(sky);
    scene.background = new THREE.Color(0x02030a);

    // estrelas, Via Láctea, Lua (fase real) e Sol (disco, corona, flare)
    this.astro = new Astro(this);

    // borda atmosférica (visível do espaço)
    this.atmo = new THREE.Mesh(new THREE.SphereGeometry(6378137 * 1.018, 96, 64), new THREE.ShaderMaterial({
      uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uOp: { value: 0 } },
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vN;varying vec3 vW;void main(){vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: '#include <logdepthbuf_pars_fragment>\nuniform vec3 uSun;uniform float uOp;varying vec3 vN;varying vec3 vW;void main(){\n#include <logdepthbuf_fragment>\nvec3 v=normalize(cameraPosition-vW);float f=pow(clamp(1.-abs(dot(v,vN)),0.,1.),2.6);float lit=smoothstep(-.35,.45,dot(vN,uSun));gl_FragColor=vec4(mix(vec3(.04,.08,.2),vec3(.35,.62,1.),lit)*f*1.6,clamp(f*uOp*(.25+.75*lit),0.,1.));}',
      transparent: true, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    }));
    this.atmo.frustumCulled = false;
    scene.add(this.atmo);

    // luzes para objetos próprios (os tiles do Google são unlit)
    this.sunLight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x6b6257, .7);
    scene.add(this.sunLight, this.sunLight.target, this.hemi);

    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.info = { alt: 0, az: 0, moon: null, times: null };
    this._basisT = 0; this._timesKey = '';
    ctx.recenterHooks.push(() => { this._basisT = 0; this.updateAtmoCenter(); });
  }

  updateAtmoCenter() {
    // centro da Terra (ECEF 0,0,0) na cena
    this.atmo.position.set(0, 0, 0).applyMatrix4(ctx.world.tiles.group.matrixWorld);
    this.atmo.quaternion.setFromRotationMatrix(ctx.world.tiles.group.matrixWorld);
  }

  update(dt) {
    const { camera, state, look, world } = ctx;
    const ll = state.camLL, date = now();
    if ((this._basisT -= dt) <= 0) { world.basisAt(ll.lat, ll.lon, basis); this._basisT = .5; }

    const s = sunPos(date, ll.lat, ll.lon), mo = moonPos(date, ll.lat, ll.lon);
    this.info.alt = s.alt; this.info.az = s.az; this.info.moon = mo;
    const key = Math.floor((date.getTime() + state.utcOffset * 1000) / DAY) + ':' + ll.lat.toFixed(1) + ':' + ll.lon.toFixed(1);
    if (key !== this._timesKey) { this._timesKey = key; this.info.times = sunTimes(date, ll.lat, ll.lon, state.utcOffset); }

    dirFrom(s.az, s.alt, this.sunDir);
    const moonDir = this.moonDir = dirFrom(mo.az, mo.alt, this.moonDir || new THREE.Vector3());

    // altitude da câmera: céu → espaço
    const h = ll.h, space = smooth(30000, 140000, h);
    const day = smooth(-0.1, 0.32, s.alt);                // 0 noite → 1 dia
    const golden = day * (1 - smooth(0.04, 0.38, s.alt)); // hora dourada
    const night = 1 - smooth(-0.16, 0.02, s.alt);
    const cc = state.cloud, rain = clamp(state.rain / 12, 0, 1);

    this.sky.position.copy(camera.position);
    this.u.sunPosition.value.copy(this.sunDir).multiplyScalar(1e4);
    this.u.up.value.copy(_U);
    this.u.turbidity.value = lerp(3.2, 12, cc) + golden * 2;
    this.u.rayleigh.value = lerp(1.25, 2.6, cc * .7) + night * .4;
    this.u.mieCoefficient.value = lerp(.0035, .02, Math.max(cc * .5, state.fog));
    // à noite o céu escurece de verdade (sem o cinza da exposição "noite americana")
    this.u.uFade.value = (1 - space) * lerp(1, .16, night);
    this.sky.visible = space < .999;

    this.astro.update(dt, basis, this.sunDir, moonDir, night, space, cc);

    this.atmo.material.uniforms.uSun.value.copy(this.sunDir);
    this.atmo.material.uniforms.uOp.value = smooth(15000, 200000, h);

    // luz para objetos próprios
    this.sunLight.position.copy(camera.position).addScaledVector(this.sunDir, 800);
    this.sunLight.target.position.copy(camera.position);
    this.sunLight.intensity = 2.6 * day * (1 - cc * .6) + .25 * night * (mo.fraction ?? 0);
    this.sunLight.color.setRGB(1, lerp(1, .78, golden), lerp(1, .58, golden));
    this.hemi.intensity = .25 + .65 * day;

    // look base (exposição, gradação, névoa)
    // "noite americana" (day-for-night): os tiles são fotos diurnas; à noite a
    // cena escurece até um piso legível e ganha tom azul frio na gradação
    const nightFloor = .33 + .08 * (mo.fraction ?? 0) * smooth(0, .3, mo.alt);
    look.night = night;
    // no chão segue o sol; visto do espaço o planeta fica legível (fotos diurnas dos tiles)
    const ground = lerp(nightFloor, 1.0, day) * (1 - cc * .2) * (1 - rain * .18);
    look.exposure = lerp(ground, lerp(.62, .95, day), smooth(8000, 60000, h));
    look.warm = golden * (1 - cc * .7);
    look.cool = night * .5;
    look.sat = 1.07 - cc * .14 - rain * .1 - night * .16;
    look.con = 1.05 + golden * .04 + rain * .03;
    look.vig = .24 + rain * .12 + night * .08;
    look.bloom = .16 + night * .2 + golden * .1;

    // névoa: densa perto do chão, rareia com a altitude, some no espaço
    const agl = Math.max(state.agl, 50);
    const base = 2.6e-5 * Math.pow(500 / Math.max(agl, 500), .42) * (1 - space);
    look.fogDensity = base * (1 + cc * 1.2 + rain * 1.8 + state.fog * 18);
    // véu de chegada: névoa extra enquanto o detalhe do destino carrega (ver travel.js)
    if (!ctx.travel?.job && state.veil) state.veil = Math.max(0, state.veil - dt * .8);
    look.fogDensity *= 1 + (state.veil || 0) * 5;
    const fc = look.fogColor || (look.fogColor = new THREE.Color());
    const dayCol = new THREE.Color().setRGB(.62, .72, .84).lerp(new THREE.Color(.56, .58, .62), Math.max(cc * .8, rain));
    const goldCol = new THREE.Color(.86, .62, .45);
    const nightCol = new THREE.Color(.03, .034, .045);
    fc.copy(dayCol).lerp(goldCol, golden * (1 - cc * .6)).lerp(nightCol, night);
    if (state.fog > 0) fc.lerp(new THREE.Color(.7, .72, .74).multiplyScalar(lerp(.08, 1, day)), state.fog * .8);
  }
}
