// Céu astronômico: estrelas e Via Láctea em coordenadas equatoriais reais,
// girando com o tempo sideral local (o céu de verdade daquela hora e lugar);
// estrelas brilhantes reais (Cruzeiro do Sul, Três Marias, Sírius, Canopus…);
// Lua com a fase real (esfera iluminada pelo Sol, mares, luz cinérea, halo);
// Sol com disco, corona e flare (o flare é feito no pós). Clicar no Sol ou na
// Lua mostra informações (elevação, fase, nascer/pôr).
import * as THREE from 'three';
import { ctx, D2R, smooth, clamp, now, fmtHour, toast } from './core.js';
import { moonPos, moonPhase } from './sky.js';

const R = 3.2e5;
// [nome, AR (h), Dec (°), magnitude, índice de cor B−V]
const BRILHANTES = [
  ['Sírius', 6.7525, -16.716, -1.46, 0], ['Canopus', 6.3992, -52.696, -.74, .15], ['Rigil Kentaurus', 14.660, -60.834, -.27, .71],
  ['Arcturus', 14.261, 19.182, -.05, 1.23], ['Vega', 18.616, 38.784, .03, 0], ['Capella', 5.278, 45.998, .08, .8], ['Rigel', 5.2423, -8.2016, .13, -.03],
  ['Prócion', 7.655, 5.225, .34, .42], ['Achernar', 1.6286, -57.237, .46, -.16], ['Betelgeuse', 5.9195, 7.407, .5, 1.85], ['Hadar', 14.064, -60.373, .61, -.23],
  ['Altair', 19.846, 8.868, .77, .22], ['Acrux', 12.443, -63.099, .77, -.24], ['Aldebaran', 4.5987, 16.509, .85, 1.54], ['Antares', 16.490, -26.432, .96, 1.83],
  ['Spica', 13.420, -11.161, .97, -.23], ['Pólux', 7.755, 28.026, 1.14, 1], ['Fomalhaut', 22.961, -29.622, 1.16, .09], ['Deneb', 20.690, 45.280, 1.25, .09],
  ['Mimosa', 12.795, -59.689, 1.25, -.23], ['Régulo', 10.140, 11.967, 1.35, -.11], ['Castor', 7.577, 31.888, 1.58, .03], ['Shaula', 17.560, -37.104, 1.62, -.22],
  ['Gacrux', 12.519, -57.113, 1.63, 1.6], ['Bellatrix', 5.419, 6.350, 1.64, -.22], ['Alnilam', 5.6036, -1.2019, 1.69, -.18], ['Alnitak', 5.6793, -1.9426, 1.77, -.21],
  ['Mintaka', 5.5334, -.2991, 2.23, -.22], ['Saiph', 5.7959, -9.6696, 2.09, -.17], ['Peacock', 20.427, -56.735, 1.94, -.2], ['Alphard', 9.460, -8.659, 1.98, 1.44],
  ['Delta Crucis', 12.252, -58.749, 2.79, -.23], ['Epsilon Crucis', 12.356, -60.401, 3.59, 1.42]
];
// galáctico → equatorial (J2000): linhas da matriz T (eq→gal); v_eq = Tᵀ·v_gal
const T = [[-.0548755604, -.8734370902, -.4838350155], [.4941094279, -.4448296300, .7469822445], [-.8676661490, -.1980763734, .4559837762]];
const galToEq = (l, b) => { const g = [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]; return [T[0][0] * g[0] + T[1][0] * g[1] + T[2][0] * g[2], T[0][1] * g[0] + T[1][1] * g[1] + T[2][1] * g[2], T[0][2] * g[0] + T[1][2] * g[1] + T[2][2] * g[2]]; };
const eqVec = (raH, decD) => { const a = raH * 15 * D2R, d = decD * D2R; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

const STAR_VS = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aMag; attribute float aBV; attribute float aSeed; uniform float uOp, uTime, uPx, uBase, uGain;
varying vec3 vC; varying float vA;
vec3 bv2rgb(float bv){ return bv < .0 ? mix(vec3(.66,.76,1.), vec3(.92,.94,1.), bv + 1.) : bv < .5 ? mix(vec3(.92,.94,1.), vec3(1.,.98,.92), bv*2.) : bv < 1.2 ? mix(vec3(1.,.98,.92), vec3(1.,.82,.6), (bv-.5)/.7) : mix(vec3(1.,.82,.6), vec3(1.,.62,.42), clamp((bv-1.2)/.8,0.,1.)); }
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * mv;
  float b = pow(10., -.4 * (aMag - uBase));
  float tw = 1. + .22 * sin(uTime * (2.3 + aSeed * 5.) + aSeed * 40.) * step(aMag, 3.);
  gl_PointSize = clamp((1.4 + 2.6 * sqrt(b)) * uPx, 1., 9. * uPx);
  vA = clamp(b, .07, 1.8) * uOp * tw * uGain;
  vC = bv2rgb(aBV);
  #include <logdepthbuf_vertex>
}`;
const STAR_FS = `#include <logdepthbuf_pars_fragment>
varying vec3 vC; varying float vA;
void main(){
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - .5);
  float a = smoothstep(.5, .0, d); a = a * a;
  gl_FragColor = vec4(vC * vA * a, 1.);
}`;
const MOON_VS = `#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uSize; varying vec2 vUv;
void main(){
  vUv = position.xy;
  vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.);
  gl_Position = projectionMatrix * (c + vec4(position.xy * uSize, 0., 0.));
  #include <logdepthbuf_vertex>
}`;
const MOON_FS = `#include <logdepthbuf_pars_fragment>
uniform vec3 uSun; uniform float uOp, uDay; uniform vec3 uTint; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n(p); p *= 2.1; a *= .5; } return s; }
void main(){
  #include <logdepthbuf_fragment>
  float r = length(vUv); if (r > 1.) discard;
  vec3 nv = vec3(vUv, sqrt(1. - r * r));                 // normal no espaço da câmera
  vec3 nw = normalize(transpose(mat3(viewMatrix)) * nv);  // → mundo
  float lit = smoothstep(-.04, .12, dot(nw, uSun));
  // mares (manchas escuras) e crateras procedurais
  vec2 q = vUv * 1.6 + vec2(.3, .1);
  float maria = smoothstep(.46, .66, fbm(q * 1.4 + 3.1));
  float crat = smoothstep(.62, .8, n(vUv * 14.)) * .12;
  float albedo = .78 - .34 * maria - crat + .06 * fbm(vUv * 9.);
  float limb = .55 + .45 * nv.z;                          // escurecimento da borda
  vec3 col = uTint * albedo * limb * (lit * 1.25 + .035);   // .035 = luz cinérea (reflexo da Terra)
  float edge = 1. - smoothstep(.97, 1., r);
  gl_FragColor = vec4(col * uOp, edge * uOp * mix(1., .55 + .45 * lit, uDay));
}`;

function radial(stops, size = 128) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const PHASE = p => p < .03 || p > .97 ? 'Lua nova' : p < .22 ? 'Lua crescente' : p < .28 ? 'Quarto crescente' : p < .47 ? 'Crescente gibosa' : p < .53 ? 'Lua cheia' : p < .72 ? 'Minguante gibosa' : p < .78 ? 'Quarto minguante' : 'Lua minguante';

export class Astro {
  constructor(sky) {
    this.sky = sky;
    const { scene } = ctx;
    // ---- estrelas (catálogo real das brilhantes + campo aleatório concentrado na Via Láctea) ----
    const P = [], M = [], BV = [], S = [];
    for (const [, ra, dec, mag, bv] of BRILHANTES) { P.push(...eqVec(ra, dec).map(v => v * R)); M.push(mag); BV.push(bv); S.push(Math.random()); }
    for (let i = 0; i < 6000; i++) {
      let v;
      if (Math.random() < .45) v = galToEq(Math.random() * 2 * Math.PI, gauss() * 14 * D2R);
      else { const w = new THREE.Vector3().randomDirection(); v = [w.x, w.y, w.z]; }
      P.push(...v.map(x => x * R)); M.push(6.4 - 3.6 * Math.pow(Math.random(), 2.4)); BV.push(Math.random() * 1.6 - .2); S.push(Math.random());
    }
    this.stars = this.points(P, M, BV, S, 1);
    // ---- Via Láctea: milhares de pontos muito fracos ao longo do plano galáctico (mais densa no bojo) ----
    const P2 = [], M2 = [], BV2 = [], S2 = [];
    for (let i = 0; i < 26000; i++) {
      const bulge = Math.random() < .3;
      const l = bulge ? gauss() * 18 * D2R : Math.random() * 2 * Math.PI, b = gauss() * (bulge ? 7 : 4.5) * D2R;
      P2.push(...galToEq(l, b).map(x => x * R * .99)); M2.push(7.2 + Math.random() * 1.4); BV2.push(.4 + Math.random() * .7); S2.push(Math.random());
    }
    this.milky = this.points(P2, M2, BV2, S2, .8);
    // ---- Lua ----
    this.moonU = { uSun: { value: new THREE.Vector3() }, uOp: { value: 0 }, uDay: { value: 0 }, uSize: { value: 2000 }, uTint: { value: new THREE.Color(1, .97, .9) } };
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.moonU, vertexShader: MOON_VS, fragmentShader: MOON_FS, transparent: true, depthWrite: false, fog: false }));
    this.moon.frustumCulled = false; this.moon.renderOrder = -7; scene.add(this.moon);
    this.moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial([[0, 'rgba(255,250,235,.55)'], [.2, 'rgba(220,228,255,.18)'], [1, 'rgba(180,200,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.moonHalo.renderOrder = -8; scene.add(this.moonHalo);
    // ---- Sol: disco + corona (o flare é no pós) ----
    this.sunCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial([[0, '#ffffff'], [.42, '#fffaf0'], [.5, 'rgba(255,240,210,.6)'], [.62, 'rgba(255,220,170,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial([[0, 'rgba(255,244,220,.9)'], [.08, 'rgba(255,226,180,.45)'], [.3, 'rgba(255,190,130,.12)'], [1, 'rgba(255,170,110,0)']], 256), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sunCore.renderOrder = this.sunGlow.renderOrder = -7;
    scene.add(this.sunGlow, this.sunCore);
    this.sunVis = 0; this.sunUV = new THREE.Vector2(-9, -9); this.moonInfo = {};
    this.m1 = new THREE.Matrix4(); this.m2 = new THREE.Matrix4();
    this.bindClicks();
  }
  points(P, M, BV, S, px) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aMag', new THREE.Float32BufferAttribute(M, 1));
    g.setAttribute('aBV', new THREE.Float32BufferAttribute(BV, 1)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(S, 1));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uOp: { value: 0 }, uTime: { value: 0 }, uPx: { value: px * Math.min(devicePixelRatio, 2) }, uBase: { value: 1.5 }, uGain: { value: 1 } }, vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    p.frustumCulled = false; p.renderOrder = -9; p.matrixAutoUpdate = false; ctx.scene.add(p); return p;
  }
  /** Clique no Sol ou na Lua → informações. */
  bindClicks() {
    const el = ctx.renderer.domElement; let d = null;
    el.addEventListener('pointerdown', e => { d = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', e => {
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || ctx.measure?.active) return;
      const hit = (obj, r) => { if (!obj.visible) return false; const v = obj.position.clone().project(ctx.camera); if (v.z > 1) return false; return Math.hypot((v.x * .5 + .5) * innerWidth - e.clientX, (-v.y * .5 + .5) * innerHeight - e.clientY) < r; };
      const off = ctx.state.utcOffset * 1000, fh = ms => ms ? fmtHour(((ms + off) % 864e5) / 3600e3) : '—';
      if (hit(this.moon, 46)) { const m = this.moonInfo; toast(`🌙 ${m.name} · ${Math.round(m.frac * 100)}% iluminada · ${m.alt.toFixed(0)}° de elevação${m.rise ? ' · nasce ' + fh(m.rise) : ''}${m.set ? ' · põe ' + fh(m.set) : ''}`, 6000); }
      else if (hit(this.sunCore, 56)) { const t = this.sky.info.times || {}; toast(`☀ Sol a ${(this.sky.info.alt / D2R).toFixed(0)}° de elevação · nasceu ${fh(t.rise)} · põe-se ${fh(t.set)}`, 6000); }
    });
  }
  moonTimes(date, lat, lon) {
    const off = ctx.state.utcOffset * 1000, d0 = Math.floor((date.getTime() + off) / 864e5) * 864e5 - off;
    let rise = null, set = null, prev = moonPos(new Date(d0), lat, lon).alt;
    for (let m = 10; m <= 1440; m += 10) { const a = moonPos(new Date(d0 + m * 6e4), lat, lon).alt; if (prev < 0 && a >= 0 && !rise) rise = d0 + m * 6e4; if (prev >= 0 && a < 0 && !set) set = d0 + m * 6e4; prev = a; }
    return { rise, set };
  }

  update(dt, { E, N, U }, sunDir, moonDirFn, night, space, cc) {
    const { camera, state } = ctx, ll = state.camLL, date = now();
    // ---- orientação do céu: equatorial → local (tempo sideral) → cena ----
    const d = date.valueOf() / 864e5 - .5 + 2440588 - 2451545;
    const th = D2R * (280.16 + 360.9856235 * d) + ll.lon * D2R, ph = ll.lat * D2R;
    const e = [-Math.sin(th), Math.cos(th), 0], n = [-Math.sin(ph) * Math.cos(th), -Math.sin(ph) * Math.sin(th), Math.cos(ph)], z = [Math.cos(ph) * Math.cos(th), Math.cos(ph) * Math.sin(th), Math.sin(ph)];
    this.m1.makeBasis(E, N, U);
    this.m2.set(e[0], e[1], e[2], 0, n[0], n[1], n[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1);
    for (const p of [this.stars, this.milky]) { p.matrix.multiplyMatrices(this.m1, this.m2).setPosition(camera.position); p.matrixWorldNeedsUpdate = true; }
    const starOp = Math.max(space, night * (1 - cc * .95) * (1 - state.fog));
    const t = (this.stars.material.uniforms.uTime.value += dt);
    const gain = 1.5 / Math.max(ctx.look.exposure, .3); // compensa a exposição noturna (estrelas nítidas)
    this.stars.material.uniforms.uGain.value = gain; this.milky.material.uniforms.uGain.value = gain;
    this.stars.material.uniforms.uOp.value = starOp; this.milky.material.uniforms.uOp.value = starOp * .55 * (1 - smooth(.3, .9, this.moonInfo.frac || 0) * .5);
    this.milky.material.uniforms.uTime.value = t;
    this.stars.visible = this.milky.visible = starOp > .01;
    // ---- Lua (fase real: a esfera é iluminada pela direção real do Sol) ----
    const mo = this.sky.info.moon, moonDir = moonDirFn;
    const key = Math.floor(date.getTime() / 6e5);
    if (key !== this._mk) {
      this._mk = key;
      const { fraction: frac, phase } = moonPhase(date);
      this.moonInfo = { frac, phase, name: PHASE(phase), alt: mo.alt / D2R, ...this.moonTimes(date, ll.lat, ll.lon) };
    }
    this.moonInfo.alt = mo.alt / D2R;
    const day = 1 - night;
    const mVis = smooth(-.03, .05, mo.alt) * (1 - cc * .9) * (1 - state.fog) * (1 - space * .3);
    this.moon.position.copy(camera.position).addScaledVector(moonDir, 2.8e5);
    this.moonU.uSize.value = 2.8e5 * Math.tan(1.05 * D2R);          // ~4× o tamanho real: escala de cinema
    this.moonU.uSun.value.copy(sunDir);
    this.moonU.uOp.value = mVis * (night > .5 ? 1 : .5);              // de dia a Lua aparece pálida, como na vida real
    this.moonU.uDay.value = day;
    const low = 1 - smooth(.02, .3, mo.alt);                          // perto do horizonte: mais alaranjada
    this.moonU.uTint.value.setRGB(1, .97 - low * .2, .9 - low * .42);
    this.moon.visible = mVis > .01;
    this.moonHalo.position.copy(this.moon.position);
    this.moonHalo.scale.setScalar(this.moonU.uSize.value * 9);
    this.moonHalo.material.opacity = mVis * night * (.2 + .8 * (this.moonInfo.frac || 0)) * (1 - cc * .5);
    this.moonHalo.visible = this.moonHalo.material.opacity > .01;
    // ---- Sol ----
    const alt = this.sky.info.alt, sv = smooth(-.03, .02, alt) * (1 - space * .2);
    const clouded = smooth(.55, .95, cc);
    this.sunCore.position.copy(camera.position).addScaledVector(sunDir, 3.1e5);
    this.sunGlow.position.copy(this.sunCore.position);
    const core = 3.1e5 * Math.tan(.36 * D2R) * 2.6;
    this.sunCore.scale.setScalar(core); this.sunGlow.scale.setScalar(core * 16);
    const warm = 1 - smooth(.02, .35, alt);
    this.sunCore.material.color.setRGB(1, 1 - warm * .25, 1 - warm * .55);
    this.sunGlow.material.color.setRGB(1, .92 - warm * .3, .8 - warm * .5);
    this.sunCore.material.opacity = sv * (1 - clouded * .92);
    this.sunGlow.material.opacity = sv * (.65 - clouded * .35);
    this.sunCore.visible = this.sunGlow.visible = sv > .01;
    // visibilidade para o flare: o Sol está na tela e não está atrás de prédio/montanha?
    const v = this.sunCore.position.clone().project(camera);
    let vis = 0;
    if (sv > .01 && v.z < 1 && Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3 && (this._f = (this._f || 0) + 1) % 3 === 0) {
      const w = ctx.world; w.ray.set(camera.position, sunDir); w.ray.far = 25000;
      this._occ = w.ray.intersectObject(w.tiles.group, true).length > 0;
    }
    if (sv > .01 && v.z < 1) vis = (this._occ ? 0 : 1) * sv * (1 - clouded) * (1 - smooth(.9, 1.3, Math.max(Math.abs(v.x), Math.abs(v.y))));
    this.sunVis += (vis - this.sunVis) * Math.min(1, dt * 8);
    this.sunUV.set(v.x * .5 + .5, v.y * .5 + .5);
  }
}
