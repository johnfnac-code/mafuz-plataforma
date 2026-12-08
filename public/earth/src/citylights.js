// Luzes da cidade à noite.
// Os tiles do Google são fotos diurnas, então à noite os prédios ficariam apagados.
// Este módulo injeta no próprio material dos tiles uma camada de janelas acesas:
//  - só em superfícies verticais (fachadas), detectadas pela normal da malha;
//  - grade de andares (3,1 m) e colunas alinhada a cada fachada;
//  - onde a foto é escura (vidro de verdade) a janela brilha mais;
//  - vegetação (verde) e barrancos de terra (vermelho) não acendem;
//  - cada janela sorteia um interior do atlas renderizado no Blender
//    (blender/janelas_noite.py → assets/kit/janelas_noite.jpg);
//  - a fração de janelas acesas segue a hora local (apagam ao longo da madrugada).
// Funciona em qualquer prédio de qualquer cidade, sem base de dados de edifícios.
import * as THREE from 'three';
import { ctx, smooth, localHour } from './core.js';

const RES = [[0, .3], [1, .2], [2, .13], [3, .1], [4, .1], [5, .14], [6, .22], [8, .15], [17, .3], [18, .5], [19, .64], [20, .68], [21, .64], [22, .54], [23, .42], [24, .3]];
const curve = (t, h) => { for (let i = 1; i < t.length; i++) if (h <= t[i][0]) { const [a, va] = t[i - 1], [b, vb] = t[i]; return va + (vb - va) * (h - a) / (b - a); } return t[0][1]; };

const FRAG_HEAD = `
uniform sampler2D uWinAtlas; uniform float uWinNight, uWinTime, uWinLit, uWinBoost; uniform vec3 uWinUp;
uniform sampler2D uDemTex; uniform vec3 uDemCenter, uDemE, uDemN; uniform float uDemSize, uDemRef, uDemOn;
varying vec3 vWinPos;
float winH3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
`;
const FRAG_BODY = `
if (uWinNight > .001) {
  vec3 wn = normalize(cross(dFdx(vWinPos), dFdy(vWinPos)));
  float facade = smoothstep(.87, .97, 1. - abs(dot(wn, uWinUp)));
  vec3 ph = diffuseColor.rgb;
  float lum = dot(ph, vec3(.299, .587, .114));
  // vegetação: verde (mesmo escuro, na sombra) e tons oliva/marrons saturados
  float chroma = max(ph.r, max(ph.g, ph.b)) - min(ph.r, min(ph.g, ph.b));
  // (verde domina o vermelho: fachadas bege/creme têm vermelho > verde e não entram)
  float veg = max(smoothstep(.0, .035, ph.g - max(ph.r, ph.b) * .96), smoothstep(.06, .14, chroma) * step(ph.r, ph.g * 1.02) * step(ph.b, ph.g) * (1. - smoothstep(.3, .55, lum)));
  float soil = smoothstep(1.1, 1.3, ph.r / max(ph.g, .01)) * (1. - smoothstep(.3, .55, lum));
  // altura acima do relevo (DEM): encostas e mata rente ao chão não acendem
  float above = 99.;
  if (uDemOn > .5) {
    vec3 dp = vWinPos - uDemCenter;
    vec2 g = vec2(dot(dp, uDemE), dot(dp, uDemN)) / uDemSize + .5;
    vec2 duv = (clamp(g, 0., 1.) * 9. + .5) / 10.;
    above = (dot(vWinPos, uWinUp) - uDemRef) - texture2D(uDemTex, duv).r;
  }
  float mask = facade * (1. - veg) * (1. - soil) * smoothstep(3.5, 9., above);
  if (mask > .01) {
    vec3 wt = normalize(cross(uWinUp, wn));
    float wu = dot(vWinPos, wt), wv = dot(vWinPos, uWinUp);
    float colW = 2.3, floorH = 3.1;
    float ang = floor(atan(wn.z, wn.x) * 3.);
    vec2 cell = vec2(fract(wu / colW), fract(wv / floorH));
    float c = floor(wu / colW), f = floor(wv / floorH);
    float win = smoothstep(.12, .18, cell.x) * (1. - smoothstep(.82, .88, cell.x)) * smoothstep(.22, .30, cell.y) * (1. - smoothstep(.84, .92, cell.y));
    float rnd = winH3(vec3(c, f, ang));
    float on = step(rnd, uWinLit);
    float tile = floor(winH3(vec3(c + 5., f * 1.3, ang + 2.)) * 16.);
    vec2 inC = clamp((cell - vec2(.15, .26)) / vec2(.70, .62), 0., 1.);
    vec3 wc = pow(texture2D(uWinAtlas, (vec2(mod(tile, 4.), 3. - floor(tile / 4.)) + inC) / 4.).rgb, vec3(.85)) * 1.75 * vec3(1., .86, .66);
    if (tile > 14.5) wc *= .72 + .38 * sin(uWinTime * 9. + rnd * 40.) * sin(uWinTime * 3.1 + rnd * 9.);
    // vidro: escuro e neutro/azulado (sombra de árvore é escura mas esverdeada)
    float glass = (1. - smoothstep(.08, .42, lum)) * step(ph.g * .97, ph.b + .01);
    float px = fwidth(wu) / colW + fwidth(wv) / floorH;
    // perto da câmera não há "média": evita faixas de luz em muretas e viadutos vistos de raspão
    float far = smoothstep(.22, .65, px) * smoothstep(350., 900., length(cameraPosition - vWinPos));
    vec3 nearL = wc * win * on * (.3 + .65 * glass);
    float facing = smoothstep(.12, .5, abs(dot(wn, normalize(cameraPosition - vWinPos))));
    vec3 avgL = vec3(1., .74, .45) * uWinLit * .12 * (.4 + .5 * glass) * facing;
    gl_FragColor.rgb += mix(nearL, avgL, far) * mask * uWinNight * uWinBoost;
  }
}
`;

export class CityLights {
  constructor() {
    this.on = false; this.ready = false; // começa desligado (só a iluminação pública acesa); liga no painel
    this.U = { uWinAtlas: { value: null }, uWinNight: { value: 0 }, uWinTime: { value: 0 }, uWinLit: { value: .6 }, uWinBoost: { value: 2 }, uWinUp: { value: new THREE.Vector3(0, 1, 0) } };
    this.up = new THREE.Vector3();
  }
  async load() {
    const tex = await new THREE.TextureLoader().loadAsync('assets/kit/janelas_noite.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    this.U.uWinAtlas.value = tex;
    const tiles = ctx.world.tiles;
    tiles.group.traverse(o => o.isMesh && this.patch(o.material));
    tiles.addEventListener('load-model', ({ scene }) => scene.traverse(o => o.isMesh && this.patch(o.material)));
    this.ready = true;
  }
  /** Encadeia no onBeforeCompile existente (o plugin de fade dos tiles também usa). */
  patch(m) {
    if (!m || m.userData.winLights) return;
    m.userData.winLights = true;
    const prev = m.onBeforeCompile, U = this.U;
    m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r);
      Object.assign(sh.uniforms, U, ctx.terrain ? ctx.terrain.U : {});
      sh.vertexShader = 'varying vec3 vWinPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWinPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      // o oceano (ocean.js) também declara os uniformes do DEM: não repetir
      const head = sh.fragmentShader.includes('uniform sampler2D uDemTex') ? FRAG_HEAD.split('\n').filter(l => !l.startsWith('uniform sampler2D uDemTex')).join('\n') : FRAG_HEAD;
      sh.fragmentShader = head + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + FRAG_BODY);
    };
    m.needsUpdate = true;
  }
  update(dt) {
    if (!this.ready) return;
    const s = ctx.state, look = ctx.look, U = this.U;
    const night = smooth(.12, .65, look.night) * (this.on ? 1 : 0) * (1 - smooth(20000, 60000, s.camLL.h));
    U.uWinNight.value = night * (1 - Math.min(1, s.rain / 40) * .3);
    U.uWinTime.value += dt;
    U.uWinLit.value = curve(RES, localHour());
    U.uWinBoost.value = Math.min(2.6, 1.05 / Math.max(look.exposure, .3));
    ctx.world.upAt(ctx.camera.position, U.uWinUp.value);
  }
}
