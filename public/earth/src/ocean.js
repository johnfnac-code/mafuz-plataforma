// Mar e litoral (Rio de Janeiro, Niterói, qualquer costa do mundo).
// A água nos tiles do Google é uma foto parada sobre uma superfície plana no nível do mar.
// Este módulo injeta no material dos tiles, só onde é MAR:
//  - detecção: superfície plana a ±3 m do nível do mar (DEM 0 m + desvio geoide calibrado),
//    cor de água (azul/verde, não areia) e relevo DEM baixo (exclui várzeas e lagoas altas);
//  - superfície viva: normais de ondas em movimento, reflexo do céu (Fresnel) e brilho
//    do sol/lua cintilando nas cristas;
//  - arrebentação na areia: a lâmina d'água sobe e desce pela praia (pela altura da areia
//    acima do mar), com linha de espuma na frente e areia molhada atrás, em ondas que chegam
//    em momentos diferentes ao longo da praia, do lado de onde está o mar;
//  - proximidade do mar (state.sea) para o som das ondas (audio.js).
// Tudo procedural e global, sem base de dados de litoral.
import * as THREE from 'three';
import { ctx, smooth, D2R } from './core.js';

const R_EARTH = 6371000;
const N = 10; // grade do DEM (terrain.js)

const FRAG_HEAD = `
uniform sampler2D uSeaNrm; uniform float uSeaBeach; uniform float uSeaOn, uSeaT, uSeaNight, uSeaSwell, uSeaPix; uniform vec3 uSeaP0, uSeaUp, uSeaSun, uSeaSunCol, uSeaSky, uSeaMoon; uniform vec2 uSeaDir;
uniform sampler2D uDemTex; uniform vec3 uDemCenter, uDemE, uDemN; uniform float uDemSize, uDemRef, uDemOn;
varying vec3 vSeaPos;
// hash sem seno (Hoskins): estável com coordenadas grandes (o de seno vira blocos na GPU)
float seaH(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float seaN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(seaH(i), seaH(i + vec2(1, 0)), f.x), mix(seaH(i + vec2(0, 1)), seaH(i + vec2(1, 1)), f.x), f.y); }
// relevo DEM (m, relativo à referência) nas coordenadas locais (leste, norte)
float seaDem(vec2 en){ vec2 g = en / uDemSize + .5; return texture2D(uDemTex, (clamp(g, 0., 1.) * 9. + .5) / 10.).r; }
`;

const FRAG_BODY = `
if (uSeaOn > .01) {
  vec3 d = vSeaPos - uSeaP0;
  float du = dot(d, uSeaUp);
  float hs = du + (dot(d, d) - du * du) / ${(2 * R_EARTH).toFixed(1)}; // altura acima do nível do mar (com curvatura)
  if (hs > -7. && hs < 4.6) {
    vec3 E = normalize(uDemE - uSeaUp * dot(uDemE, uSeaUp)), Nn = cross(uSeaUp, E);
    vec3 dc = vSeaPos - uDemCenter;
    vec2 en = vec2(dot(dc, E), dot(dc, Nn));
    // relevo DEM ortométrico no ponto (uDemRef = referência do centro; a textura é relativa a ele)
    float demC = dot(uDemCenter, uSeaUp);
    float dem = seaDem(en) + (uDemRef - demC) - (dot(uSeaP0, uSeaUp) - demC);
    // direção "para a terra": gradiente do DEM (sobe do mar para a costa); sem gradiente, a do vento
    float st = uDemSize / 9.;
    vec2 grad = vec2(seaDem(en + vec2(st * .5, 0.)) - seaDem(en - vec2(st * .5, 0.)), seaDem(en + vec2(0., st * .5)) - seaDem(en - vec2(0., st * .5)));
    vec2 toLand = length(grad) > .05 ? normalize(grad) : uSeaDir;
    vec3 wn = normalize(cross(dFdx(vSeaPos), dFdy(vSeaPos)));
    float isFlat = smoothstep(.6, .85, abs(dot(wn, uSeaUp))); // tolerante: a malha da água tem ondulações (senão vira xadrez)
    vec3 ph = diffuseColor.rgb;
    float lum = dot(ph, vec3(.299, .587, .114));
    float chroma = max(ph.r, max(ph.g, ph.b)) - min(ph.r, min(ph.g, ph.b));
    // água: azul ou verde-azulada (b ou g acima de r) e não muito clara; areia: r > b e clara
    float waterCol = smoothstep(-.01, .05, max(ph.b, ph.g * .97) - ph.r) * (1. - smoothstep(.55, .75, lum));
    float sand = smoothstep(.0, .04, ph.r - ph.b) * step(ph.g, ph.r * 1.06) * smoothstep(.1, .26, lum); // (cor linear)
    float foamPh = smoothstep(.55, .75, lum) * (1. - smoothstep(.06, .14, chroma)); // espuma que já está na foto
    float coastal = 1. - smoothstep(3., 7., dem);   // DEM baixo: costa/praia (nunca morro, nunca cidade alta)
    vec3 V = normalize(cameraPosition - vSeaPos);
    float dist = length(cameraPosition - vSeaPos);

    // ---------- 1) MAR: ondas, reflexo e cintilar ----------
    // mar = superfície plana no nível do mar que NÃO é areia (não depende do tom da água na foto,
    // que tem blocos de compressão 8×8 e deixaria o brilho "quadriculado")
    float sandStrong = smoothstep(.0, .04, ph.r - ph.b) * smoothstep(.16, .3, lum) * step(ph.g, ph.r * 1.06);
    // faixa de altura larga (a malha da água oscila ±2,5 m); acima de +1 m só vale se a cor for de água
    // (assim calçadão, asfalto e quiosques da orla não "viram mar")
    float alto = smoothstep(2.2, 3.2, hs); // acima do ruído da malha da água (±2,5 m)
    float waterSoft = smoothstep(-.04, .1, max(ph.b, ph.g * .97) - ph.r);
    float sea = coastal * (1. - sandStrong) * (1. - smoothstep(3.2, 4.5, hs)) * smoothstep(-6.5, -5., hs) * mix(1., waterSoft, alto); // no nível do mar nada é vertical: não exige malha plana (a da água é cheia de espetos)
    if (sea > .01) {
      // a malha da água tem espetos de metros: as ondas são desenhadas no PLANO IDEAL do mar
      // (interseção do raio da câmera com o nível do mar), não na malha (senão ficam serrilhadas)
      vec2 enP = en; // coordenada no plano ideal do mar (não altera "en", usado na areia)
      vec3 rd = normalize(vSeaPos - cameraPosition);
      float rdu = dot(rd, uSeaUp);
      if (rdu < -.002) {
        vec3 P = cameraPosition + rd * (dot(uSeaP0 - cameraPosition, uSeaUp) / rdu);
        vec3 dp = P - uDemCenter;
        enP = vec2(dot(dp, E), dot(dp, Nn));
        V = -rd; dist = length(P - cameraPosition);
      }
      vec2 q = enP;
      vec2 sw = uSeaDir; // direção do swell: uma por costa (do mar para a terra), sem leque em volta de pontos do relevo
      vec2 dA = sw, dB = normalize(sw + vec2(-sw.y, sw.x) * .55), dC = normalize(sw - vec2(-sw.y, sw.x) * .7);
      float t = uSeaT;
      // ondulação (swell) vinda do mar + marola cruzada + ruído fino.
      // Cada oitava some quando fica menor que o pixel (evita moiré e listras ao longe);
      // a energia que some vira "rugosidade" e alarga o brilho do sol (como o mar visto do alto).
      // metros por pixel pela distância e pelo ângulo de visada (não pela malha: a da água é cheia de espetos)
      float fw = max(dist * uSeaPix / max(abs(dot(V, uSeaUp)), .06), 1e-3);
      float far = smoothstep(900., 3500., dist);                // ao longe o mar "assenta" (sem moiré)
      float a1 = (1. - smoothstep(60. / 16., 60. / 6., fw)) * (1. - far);     // swell ~60 m
      float a2 = (1. - smoothstep(30. / 16., 30. / 6., fw)) * (1. - far);     // marola ~30 m
      float a3 = (1. - smoothstep(17. / 16., 17. / 6., fw)) * (1. - far);     // ~17 m
      float a4 = 1. - smoothstep(.6, 2.5, fw);                 // detalhe ~13 m (normal map)
      float a5 = 1. - smoothstep(.2, .8, fw);                  // detalhe ~4 m (normal map)
      // ondas finas: normal map do oceano gerado no Blender (modificador Ocean, espectro real), em
      // três escalas que andam em direções diferentes; com mipmap + anisotropia não serrilha nem pixeliza
      vec2 m1 = texture2D(uSeaNrm, q / 47. + vec2(t * .011, t * .006)).xy * 2. - 1.;
      vec2 m2 = texture2D(uSeaNrm, q / 13.3 + vec2(-t * .019, t * .023)).xy * 2. - 1.;
      vec2 m3 = texture2D(uSeaNrm, q / 4.1 + vec2(t * .041, -t * .03)).xy * 2. - 1.;
      vec2 g = vec2(0.);
      g += dA * cos(dot(q, dA) * .105 - t * 1.05 + m1.x * 1.6) * .11 * uSeaSwell * a1; // fase quebrada pelo normal map: crista irregular
      g += dB * cos(dot(q, dB) * .21 - t * 1.6 + 1.3 + m2.y * 1.2) * .05 * a2;
      g += dC * cos(dot(q, dC) * .37 - t * 2.1 + 4.1) * .03 * a3;
      g += m1 * .55 + m2 * .42 + m3 * .28;
      float rough = clamp(.22 * (1. - a1) + .12 * (1. - a2) + .1 * (1. - a3) + .16 * (1. - a4) + .09 * (1. - a5), 0., .6);
      vec3 n = normalize(uSeaUp - (E * g.x + Nn * g.y));
      float cosV = max(dot(n, V), 0.);
      float fres = .02 + .98 * pow(1. - cosV, 5.);
      vec3 sky = uSeaSky;
      // cor da água: foto (tons reais, rasos turquesa) misturada a um azul de mar uniforme que segue o céu.
      // (não dá para borrar a foto: o Google empacota as fotos num atlas e o borrão vaza entre recortes)
      vec3 deep = mix(vec3(.012, .05, .07), vec3(.004, .008, .014), uSeaNight) * (1. + .6 * (1. - uSeaNight) * smoothstep(.0, .5, uSeaSky.b));
      float raso = smoothstep(.02, .09, ph.g - ph.b * .6);   // água rasa clara/turquesa: mantém mais a foto
      vec3 water = mix(deep, ph * vec3(.85, .97, 1.02), mix(.4, .8, raso));
      vec3 col = mix(water, sky * vec3(.85, .95, 1.05), clamp(fres * .55, 0., .4));
      // brilho do sol (e da lua à noite): agudo perto, largo e suave onde o detalhe virou rugosidade
      vec3 Rr = reflect(-V, n);
      float ex = mix(420., 18., rough / .6), en2 = mix(1., .08, rough / .6);
      float sp = pow(max(dot(Rr, uSeaSun), 0.), ex) * 4.5 * en2 + pow(max(dot(Rr, uSeaSun), 0.), 12.) * .12;
      float mp = pow(max(dot(Rr, uSeaMoon), 0.), ex * .7) * 1.6 * en2;
      col += uSeaSunCol * sp * (1. - uSeaNight) + vec3(.75, .8, .9) * mp * uSeaNight;
      // espuma da foto "respira" com a marola
      gl_FragColor.rgb = mix(gl_FragColor.rgb, col, sea * uSeaOn);
    }

    // ---------- 2) ARREBENTAÇÃO NA AREIA ----------
    // areia perto do mar: transições suaves (nada de testes "sim/não" por texel ou por triângulo, que pixelam)
    float beach = coastal * (1. - smoothstep(.25, .6, waterCol)) * smoothstep(.0, .5, max(sand, foamPh)) * smoothstep(-.9, -.5, hs) * (1. - smoothstep(2.2, 2.8, hs));
    if (beach > .01) {
      // tangente da praia: as séries de ondas chegam com atraso ao longo dela (não a praia inteira de uma vez)
      vec2 tg = vec2(-toLand.y, toLand.x);
      float along = dot(en, tg), across = dot(en, toLand);
      float per = 9.5;                                                       // período médio das ondas (s)
      float ph0 = uSeaT / per + along / 140. + seaN(vec2(along / 60., 3.)) * .7;
      float k = fract(ph0), set = seaN(vec2(floor(ph0) * 1.7, along / 300.)); // cada onda com força diferente
      // subida rápida (espraiamento) e descida lenta (refluxo)
      float run = k < .28 ? smoothstep(0., .28, k) : 1. - smoothstep(.28, 1., k);
      float A = mix(.25, .7, set) * uSeaSwell;                               // até onde sobe (m acima do mar): espraiamento sutil
      float front = A * run - .1;
      float wob = (seaN(vec2(along * .12, uSeaT * .2)) - .5) * .08;           // borda irregular da lâmina (suave)
      float h = hs + wob;
      float wet = 1. - smoothstep(front - .02, front + .06, h);              // coberto pela lâmina d'água
      // espessura da espuma casada com o tamanho do pixel (antisserrilhado) e some de longe (vira cintilação)
      float fwB = dist * uSeaPix / max(abs(dot(V, uSeaUp)), .1);
      float aa = 1. - smoothstep(.45, 1.4, fwB);
      float lw = .12 + fwidth(h) * 1.5;
      float foam = (1. - smoothstep(lw * .25, lw, abs(h - front))) * (.35 + .65 * run) * aa; // linha de espuma na frente
      float trail = wet * smoothstep(.0, .5, front - h) * (1. - smoothstep(.5, 1.1, front - h)) * (k > .28 ? 1. : .4);
      float bub = smoothstep(.5, .85, seaN(en * .9 + vec2(0., uSeaT * .5))) * trail * aa * .8;   // bolhas no refluxo (maiores e suaves)
      float damp = 1. - smoothstep(A * .55, A * 1.15, h);                    // areia molhada (escura) até onde a água chega
      vec3 c = gl_FragColor.rgb;
      c *= 1. - .28 * damp;                                                  // areia molhada
      vec3 sheet = mix(c * vec3(.78, .9, .95), uSeaSky * .6 + c * .3, .35);  // lâmina fina refletindo o céu
      c = mix(c, sheet, wet * .75);
      vec3 white = vec3(.9, .93, .95);
      c = mix(c, white, clamp(foam * .85 + bub * .5, 0., 1.));
      // brilho do sol na lâmina molhada
      vec3 Rr = reflect(-V, uSeaUp);
      c += uSeaSunCol * pow(max(dot(Rr, uSeaSun), 0.), 60.) * 1.2 * wet * (1. - uSeaNight);
      float fadeB = 1. - smoothstep(900., 2600., dist);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, c, beach * fadeB * uSeaOn * uSeaBeach);
    }
  }
}
`;

const _v = new THREE.Vector3();

export class Ocean {
  constructor() {
    this.on = true; this.near = 0; this.seaFrac = 0;
    this.U = {
      uSeaNrm: { value: null }, uSeaBeach: { value: 0 }, uSeaOn: { value: 0 }, uSeaT: { value: 0 }, uSeaPix: { value: .001 }, uSeaNight: { value: 0 }, uSeaSwell: { value: 1 },
      uSeaP0: { value: new THREE.Vector3() }, uSeaUp: { value: new THREE.Vector3(0, 1, 0) },
      uSeaSun: { value: new THREE.Vector3(0, 1, 0) }, uSeaSunCol: { value: new THREE.Color(1, .95, .85) },
      uSeaSky: { value: new THREE.Color(.6, .72, .85) }, uSeaMoon: { value: new THREE.Vector3(0, 1, 0) }, uSeaDir: { value: new THREE.Vector2(0, 1) }
    };
  }
  init() {
    const nt = new THREE.TextureLoader().load('assets/kit/mar_normal.png');
    nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.colorSpace = THREE.NoColorSpace;
    nt.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
    this.U.uSeaNrm.value = nt;
    const tiles = ctx.world.tiles;
    tiles.group.traverse(o => o.isMesh && this.patch(o.material));
    tiles.addEventListener('load-model', ({ scene }) => scene.traverse(o => o.isMesh && this.patch(o.material)));
  }
  patch(m) {
    if (!m || m.userData.ocean) return;
    m.userData.ocean = true;
    const prev = m.onBeforeCompile, U = this.U;
    m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r);
      Object.assign(sh.uniforms, U, ctx.terrain ? ctx.terrain.U : {});
      sh.vertexShader = 'varying vec3 vSeaPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vSeaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      // declarações do DEM podem já existir (luzes da cidade): declara só o que falta
      let head = FRAG_HEAD;
      if (sh.fragmentShader.includes('uniform sampler2D uDemTex')) head = head.replace(/uniform sampler2D uDemTex;[^\n]*\n/, '');
      // a injeção acontece antes das luzes da cidade (que somam luz depois)
      sh.fragmentShader = head + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + FRAG_BODY);
    };
    m.needsUpdate = true;
  }

  /** Fração de mar na grade DEM e distância (m) da câmera até o mar mais próximo. */
  scanDem() {
    const T = ctx.terrain;
    if (!T?.ready || !T.center) { this.seaFrac = 0; this.seaDist = Infinity; return; }
    const d = T.data, ll = ctx.state.camLL, span = 3600;
    const ce = (ll.lon - T.center.lon) * 111320 * Math.cos(T.center.lat * D2R), cn = (ll.lat - T.center.lat) * 110540;
    let n = 0, best = Infinity, sx = 0, sy = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (d[j * N + i] > .6) continue; // Copernicus: mar = 0 m
      n++;
      const e = (i / (N - 1) - .5) * span, nn = (j / (N - 1) - .5) * span;
      const dd = Math.hypot(e - ce, nn - cn); best = Math.min(best, dd);
      sx += e - ce; sy += nn - cn;
    }
    this.seaFrac = n / (N * N);
    // as células têm 400 m: o litoral está ~meia célula antes do centro da célula de mar
    this.seaDist = n ? Math.max(0, best - 200) : Infinity;
    // nível do mar medido na própria água dos tiles. A malha da água varia ±2,5 m (fotogrametria
    // erra em superfície que reflete e se mexe), então: só tiles finos, vários pontos de mar
    // perto da câmera, e a MEDIANA das últimas ~40 medições.
    if (n) {
      const cand = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (d[j * N + i] > .6) continue;
        const e = (i / (N - 1) - .5) * span, nn = (j / (N - 1) - .5) * span;
        if (Math.hypot(e - ce, nn - cn) < 2500) cand.push([e, nn]);
      }
      const amostras = this.seaS || (this.seaS = []);
      for (let k = 0; k < Math.min(4, cand.length); k++) {
        const [e0, n0] = cand[Math.floor(Math.random() * cand.length)], e = e0 + (Math.random() - .5) * 380, nn = n0 + (Math.random() - .5) * 380;
        const lat = T.center.lat + nn / 110540, lon = T.center.lon + e / (111320 * Math.cos(T.center.lat * D2R));
        if ((T.demAt(lat, lon) ?? 9) > .3) continue;
        const g = ctx.world.groundSample(lat, lon, this.seaH ?? T.offset);
        if (g && g.r <= 600 && Math.abs(g.h - T.offset) < 60) { amostras.push(g.h); if (amostras.length > 40) amostras.shift(); }
      }
      // alvo = mediana; o nível usado converge devagar (senão a lâmina na areia "pula" a cada medição)
      if (amostras.length >= 3) { const o = [...amostras].sort((a, b) => a - b); this.seaAlvo = o[Math.floor(o.length / 2)]; if (this.seaH == null) this.seaH = this.seaAlvo; }
    }
    if (n) { const L = Math.hypot(sx, sy) || 1; this.U.uSeaDir.value.set(-sx / L, -sy / L); } // do mar para a terra
  }

  update(dt) {
    const s = ctx.state, U = this.U, T = ctx.terrain, sky = ctx.sky;
    if ((this._k = (this._k || 0) + 1) % 30 === 1) this.scanDem();
    const coast = this.on && this.seaFrac > 0 && s.camLL.h < s.groundH + 6000 ? 1 : 0;
    U.uSeaOn.value += (coast - U.uSeaOn.value) * Math.min(1, dt * 2);
    // proximidade para o som: perto da areia = 1; some a ~1,2 km do mar e com altitude
    const near = coast * (1 - smooth(60, 1200, this.seaDist)) * (1 - smooth(150, 900, s.agl) * .85);
    this.near += (near - this.near) * Math.min(1, dt * 1.5);
    s.sea = this.near;
    if (U.uSeaOn.value < .005) return;
    U.uSeaT.value += dt;
    const cam = ctx.camera; U.uSeaPix.value = 2 * Math.tan(cam.fov * D2R / 2) / Math.max(1, ctx.renderer.domElement.height);
    // nível do mar (elipsoidal) sob a câmera: DEM 0 m + desvio calibrado (geoide)
    if (this.seaAlvo != null) this.seaH += (this.seaAlvo - this.seaH) * Math.min(1, dt / 15);
    const sea = this.seaH ?? T?.offset ?? 0;
    // a arrebentação na areia só aparece com o nível do mar já firme (≥ 12 amostras finas)
    const firme = Math.min(1, Math.max(0, ((this.seaS?.length || 0) - 6) / 6));
    U.uSeaBeach.value += (firme - U.uSeaBeach.value) * Math.min(1, dt);
    ctx.world.llToScene(s.camLL.lat, s.camLL.lon, sea, U.uSeaP0.value);
    ctx.world.upAt(U.uSeaP0.value, U.uSeaUp.value);
    U.uSeaSun.value.copy(sky.sunDir);
    if (sky.moonDir) U.uSeaMoon.value.copy(sky.moonDir);
    const night = ctx.look.night; U.uSeaNight.value = night;
    // cor do céu refletido: azul de dia, dourado no fim da tarde, quase preto à noite
    const fc = ctx.look.fogColor;
    if (fc) U.uSeaSky.value.copy(fc).multiplyScalar(1.05);
    const golden = (1 - smooth(.04, .38, sky.info.alt)) * smooth(-.1, .32, sky.info.alt);
    U.uSeaSunCol.value.setRGB(1, 1 - golden * .25, 1 - golden * .5).multiplyScalar(1 - s.cloud * .7);
    // mar mais agitado com vento e chuva
    U.uSeaSwell.value = 1 + Math.min(.6, (s.windSpeed || 0) * .02 + s.rain * .02);
  }
}
