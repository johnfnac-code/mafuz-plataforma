// Clima real (Open-Meteo, gratuito) ou escolhido no painel: nuvens em camadas,
// chuva com gotas fixas no mundo, neblina, tempestade com raios e trovões.
import * as THREE from 'three';
import { ctx, clamp, lerp, smooth, damp, haversine, toast, store } from './core.js';

const PRESETS = {
  limpo: { cloud: .06, rain: 0, fog: 0, storm: false },
  nublado: { cloud: .88, rain: 0, fog: 0, storm: false },
  chuva: { cloud: .96, rain: 6, fog: .1, storm: false },
  tempestade: { cloud: 1, rain: 22, fog: .18, storm: true },
  neblina: { cloud: .55, rain: 0, fog: 1, storm: false }
};
export const WMO = {
  0: 'Céu limpo', 1: 'Poucas nuvens', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Neblina', 48: 'Neblina com geada',
  51: 'Garoa fraca', 53: 'Garoa', 55: 'Garoa forte', 56: 'Garoa congelante', 57: 'Garoa congelante', 61: 'Chuva fraca', 63: 'Chuva', 65: 'Chuva forte',
  66: 'Chuva congelante', 67: 'Chuva congelante', 71: 'Neve fraca', 73: 'Neve', 75: 'Neve forte', 77: 'Grãos de neve', 80: 'Pancadas fracas',
  81: 'Pancadas de chuva', 82: 'Pancadas fortes', 85: 'Neve', 86: 'Neve forte', 95: 'Tempestade', 96: 'Tempestade com granizo', 99: 'Tempestade com granizo'
};

const CLOUD_VS = `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vP; varying vec3 vW; uniform vec2 uOff;
void main(){ vP = position.xy + uOff; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w;
#include <logdepthbuf_vertex>
}`;
const CLOUD_FS = `#include <logdepthbuf_pars_fragment>
uniform float uCov, uTime, uBelow, uDay, uNight, uLayer, uOpacity, uRadius; uniform vec3 uSunCol, uCenter, uFogCol; uniform vec2 uWind;
varying vec2 vP; varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<6;i++){ s+=a*n(p); p=m*p; a*=.5; } return s; }
void main(){
  #include <logdepthbuf_fragment>
  vec2 p = (vP + uWind*uTime) / 2600. + uLayer*7.3;
  float base = fbm(p*.55 + fbm(p*.9)*.6);
  float det = fbm(p*3.1 - uTime*.00002);
  float c = base*.78 + det*.3;
  float th = 1. - uCov;
  float d = smoothstep(th - .02, th + .26, c);
  if(d < .01) discard;
  float r = length(vW - uCenter) / uRadius;
  float edge = 1. - smoothstep(.55, 1., r);
  vec3 top = mix(vec3(.82,.86,.92), vec3(1.), uDay) * uSunCol;
  vec3 bottom = mix(vec3(.32,.35,.41), vec3(.6,.63,.68), uDay*(1.-uCov*.55));
  float shade = mix(smoothstep(.0,.9,d)*.8, 1.-d*.25, 1.-uBelow);
  vec3 col = mix(top, bottom, uBelow*shade + (1.-uBelow)*(1.-shade)*.35);
  col *= mix(1., .06, uNight);
  // perspectiva aérea: ao longe a nuvem se funde com a cor do céu/névoa
  col = mix(col, uFogCol, smoothstep(.12, .85, r));
  gl_FragColor = vec4(col, d*edge*uOpacity);
}`;

const RAIN_VS = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 seed; attribute float tip; uniform float uTime, uBox, uLen, uSpeed; uniform vec3 uCamENU, uE, uU, uN, uCam; uniform vec2 uWind;
varying float vA;
void main(){
  vec3 q = seed*uBox; q.y -= uTime*uSpeed; q.xz += uWind*uTime*.6; q -= uCamENU;
  q = mod(q, uBox) - uBox*.5;
  vec3 dir = normalize(vec3(uWind.x*.08, -1., uWind.y*.08));
  q += dir * uLen * tip;
  vec3 w = uCam + uE*q.x + uU*q.y + uN*q.z;
  vA = (1. - tip*.85) * (1. - smoothstep(uBox*.25, uBox*.5, length(q)));
  gl_Position = projectionMatrix*viewMatrix*vec4(w,1.);
  #include <logdepthbuf_vertex>
}`;
const RAIN_FS = `#include <logdepthbuf_pars_fragment>
uniform float uOp; uniform vec3 uCol; varying float vA; void main(){
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(uCol, vA*uOp); }`;

export class Weather {
  constructor(sky) {
    this.sky = sky;
    const { scene } = ctx;
    // ---- nuvens: 3 fatias da camada baixa (volume) + camada média (~3,2 km) + cirros altos (~8 km) ----
    this.clouds = [];
    const geo = new THREE.PlaneGeometry(90000, 90000, 1, 1);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.ShaderMaterial({
        uniforms: { uCov: { value: .3 }, uTime: { value: 0 }, uBelow: { value: 1 }, uDay: { value: 1 }, uNight: { value: 0 }, uLayer: { value: i }, uOpacity: { value: 1 }, uRadius: { value: 45000 },
          uSunCol: { value: new THREE.Color(1, 1, 1) }, uFogCol: { value: new THREE.Color(.7, .74, .8) }, uCenter: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2(3, 1) }, uOff: { value: new THREE.Vector2() } },
        vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
      });
      const mesh = new THREE.Mesh(geo, m);
      mesh.frustumCulled = false; mesh.renderOrder = 2 + i;
      scene.add(mesh); this.clouds.push(mesh);
    }
    // ---- chuva ----
    const N = 9000, pos = new Float32Array(N * 2 * 3), seed = new Float32Array(N * 2 * 3), tip = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const s = [Math.random(), Math.random(), Math.random()];
      seed.set(s, i * 6); seed.set(s, i * 6 + 3); tip[i * 2] = 0; tip[i * 2 + 1] = 1;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rg.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    rg.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
    this.rainU = { uTime: { value: 0 }, uBox: { value: 64 }, uLen: { value: .9 }, uSpeed: { value: 11 }, uCamENU: { value: new THREE.Vector3() }, uE: { value: new THREE.Vector3() }, uU: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2() }, uOp: { value: .5 }, uCol: { value: new THREE.Color(.8, .84, .9) } };
    this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: this.rainU, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, fog: false }));
    this.rain.frustumCulled = false; this.rain.renderOrder = 6; this.maxDrops = N;
    scene.add(this.rain);

    this.basis = { E: new THREE.Vector3(), N: new THREE.Vector3(), U: new THREE.Vector3() };
    this.t = 0; this.lastFetch = null; this.fetching = false; this.nextBolt = 6; this.layers = 3;
    this.refOrigin = { lat: -20, lon: -44 };
  }

  setLayers(n) { this.layers = n; this.clouds.forEach((c, i) => c.visible = i < n || i === 3 || (i === 4 && n >= 3)); } // n = fatias da camada baixa; média sempre; cirros só fora do perfil leve

  setMode(mode) {
    const s = ctx.state;
    s.wxMode = mode; s.manualWx = mode !== 'real';
    if (mode === 'real') this.applyReal(); else Object.assign(s.target, PRESETS[mode]), s.storm = PRESETS[mode].storm;
  }
  setManual(cloud, rain) {
    const s = ctx.state; s.manualWx = true;
    if (cloud != null) { s.target.cloud = cloud; s.target.low = s.target.mid = s.target.high = null; s.cloudBase = null; }
    if (rain != null) { s.target.rain = rain; s.storm = rain > 15; }
  }
  applyReal() {
    const s = ctx.state, r = s.real; if (!r) return;
    s.target.cloud = clamp(r.cloud / 100, 0, 1);
    // camadas reais: cobertura baixa/média/alta e base da nuvem pelo nível de condensação
    // (≈ 125 m por grau entre temperatura e ponto de orvalho)
    s.target.low = r.low != null ? clamp(r.low / 100, 0, 1) : null;
    s.target.mid = r.mid != null ? clamp(r.mid / 100, 0, 1) : null;
    s.target.high = r.high != null ? clamp(r.high / 100, 0, 1) : null;
    s.cloudBase = r.dew != null && r.temp != null ? clamp(125 * (r.temp - r.dew), 250, 3200) : null;
    s.target.rain = Math.max(r.rain || 0, r.precip || 0) * (r.code >= 80 ? 2.2 : 1.6) + (r.code >= 51 && r.code <= 67 && !r.precip ? .6 : 0);
    s.target.fog = (r.code === 45 || r.code === 48) ? .85 : clamp(1 - (r.vis ?? 20000) / 8000, 0, .7);
    s.storm = r.code >= 95;
    s.windDir = r.windDir ?? 150; s.windSpeed = (r.wind ?? 8) / 3.6;
  }

  async fetchReal(force) {
    const s = ctx.state, ll = s.camLL;
    if (this.fetching) return;
    if (!force && this.lastFetch && haversine(this.lastFetch, ll) < 8000 && Date.now() - this.lastFetch.t < 10 * 60000) return;
    if (!force && s.busy) return; // espera o pouso (cinemáticas cruzam vários km)
    if (this.retryAt && Date.now() < this.retryAt) return; // recuo após falha (evita martelar a API)
    this.fetching = true;
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${ll.lat.toFixed(3)}&longitude=${ll.lon.toFixed(3)}&current=temperature_2m,dew_point_2m,cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,visibility&timezone=auto&forecast_days=1`;
      // cache de 10 min por célula de ~5 km (recarregar a página não refaz a chamada)
      const ck = 'we_wx1:' + ll.lat.toFixed(2) + ':' + ll.lon.toFixed(2), hit = store(ck);
      const j = hit && Date.now() - hit.t < 10 * 60000 ? hit.j : await (await fetch(u)).json();
      if (!hit || hit.j !== j) { if (!j.current) throw new Error(j.reason || 'resposta sem dados'); store(ck, { t: Date.now(), j }); }
      const c = j.current;
      s.real = { temp: c.temperature_2m, feel: c.apparent_temperature, hum: c.relative_humidity_2m, code: c.weather_code, cloud: c.cloud_cover, rain: (c.rain || 0) + (c.showers || 0), precip: c.precipitation, wind: c.wind_speed_10m, windDir: c.wind_direction_10m, vis: c.visibility, elev: j.elevation, time: c.time,
        dew: c.dew_point_2m, low: c.cloud_cover_low, mid: c.cloud_cover_mid, high: c.cloud_cover_high };
      s.utcOffset = j.utc_offset_seconds; s.tz = j.timezone; s.demH = j.elevation;
      if (!s.groundKnown) s.groundH = j.elevation;
      this.lastFetch = { lat: ll.lat, lon: ll.lon, t: Date.now() }; this.fails = 0;
      if (!s.manualWx) this.applyReal();
      ctx.onWeather?.();
    } catch (e) { console.warn('clima', e); this.fails = (this.fails || 0) + 1; this.retryAt = Date.now() + Math.min(600, 20 * 2 ** this.fails) * 1000; }
    this.fetching = false;
  }
  /** Busca rápida só da elevação/fuso de um destino (usada no spawn). */
  static async probe(lat, lon) {
    try {
      const ck = 'we_probe1:' + lat.toFixed(2) + ':' + lon.toFixed(2), hit = store(ck);
      if (hit && Date.now() - hit.t < 864e5) return hit.v;
      const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=is_day&timezone=auto&forecast_days=1`)).json();
      if (j.elevation == null) return null;
      store(ck, { t: Date.now(), v: { elev: j.elevation, utcOffset: j.utc_offset_seconds, tz: j.timezone } });
      return { elev: j.elevation, utcOffset: j.utc_offset_seconds, tz: j.timezone };
    } catch (e) { return null; }
  }

  update(dt) {
    this._dtN = dt;
    const { state: s, camera, world, look } = ctx;
    this.t += dt;
    // transição suave para o alvo
    const k = damp(dt, .9);
    s.cloud = lerp(s.cloud, s.target.cloud, k);
    s.rain = lerp(s.rain, s.target.rain, k);
    s.fog = lerp(s.fog, s.target.fog, k);
    if (this.t > 2) this.fetchReal();

    world.basisAt(s.camLL.lat, s.camLL.lon, this.basis);
    const { E, N, U } = this.basis;
    const sunAlt = this.sky.info.alt;
    const day = smooth(-.1, .3, sunAlt), night = 1 - smooth(-.16, .02, sunAlt), golden = day * (1 - smooth(.04, .38, sunAlt));

    // ---- nuvens ----
    // camadas: dados reais quando há; no modo manual tudo segue o controle "Nuvens"
    const kk = Math.min(1, (this._dtN || .016) * .5);
    // transição de nuvens das viagens longas: o banco baixo engrossa durante a descida e volta ao real depois do pouso
    const alvoT = ctx.travel?.job?.trans ? 1 : 0;
    s.trans = (s.trans || 0) + (alvoT - (s.trans || 0)) * Math.min(1, (this._dtN || .016) * (alvoT ? 2 : .45));
    for (const k of ['low', 'mid', 'high']) { const alvo = s.target[k] ?? s.cloud; s[k] = s[k] == null ? alvo : lerp(s[k], alvo, kk); }
    const baseH = s.groundH + (s.cloudBase ?? lerp(1900, 1100, Math.max(s.cloud - .5, 0) * 2));
    const esp = lerp(90, 230, s.low);
    // teto de voo abaixo da base quando a camada baixa está fechada (a câmera nunca fica dentro/acima dela)
    s.tetoNuvem = s.low > .3 && s.camLL.h < 30000 ? Math.max(60, baseH - s.groundH - 70) : null;                                   // camada baixa mais grossa quando carregada (cúmulos)
    const camH = s.camLL.h;
    const windRad = (s.windDir + 180) * Math.PI / 180; // para onde o vento sopra
    const wv = new THREE.Vector2(Math.sin(windRad), Math.cos(windRad)).multiplyScalar(Math.max(2, s.windSpeed));
    // deslocamento estável (metros desde uma referência fixa) para o ruído não "nadar" com a câmera
    const offE = (s.camLL.lon - this.refOrigin.lon) * 111320 * Math.cos(s.camLL.lat * Math.PI / 180);
    const offN = (s.camLL.lat - this.refOrigin.lat) * 110540;
    const sunCol = new THREE.Color(1, lerp(1, .8, golden), lerp(1, .62, golden));
    const space = smooth(30000, 120000, camH);
    this.clouds.forEach((m, i) => {
      if ((i < 3 && i >= this.layers) || (i === 4 && this.layers < 3)) { m.visible = false; return; }
      const h = i < 3 ? baseH + i * esp : i === 3 ? Math.max(baseH + 1300, s.groundH + 3200) : s.groundH + 8000;
      const cov = i < 3 ? Math.max(s.low, .9 * (s.trans || 0)) : i === 3 ? s.mid : s.high;
      const ground = world.llToScene(s.camLL.lat, s.camLL.lon, h, m.position);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(E, N, U));
      const u = m.material.uniforms;
      u.uOff.value.set(offE, offN);
      u.uCov.value = clamp(cov * 1.02 - (i < 3 ? i * .04 : 0), 0, 1);
      u.uTime.value = this.t;
      u.uWind.value.copy(wv);
      u.uBelow.value = camH < h ? 1 : 0;
      u.uDay.value = day; u.uNight.value = night * .9;
      u.uSunCol.value.copy(sunCol);
      u.uCenter.value.copy(ground);
      if (look.fogColor) u.uFogCol.value.copy(look.fogColor);
      u.uOpacity.value = (i === 0 ? .95 : i < 3 ? .55 : i === 3 ? .6 : .32) * (1 - space) * (cov < .03 ? 0 : 1);
      m.visible = u.uOpacity.value > .01;
    });
    // dentro da nuvem: névoa forte
    // névoa "dentro da nuvem": só quando a câmera está DENTRO do banco BAIXO e ele é denso (antes usava a
    // cobertura total — nuvens médias/altas — e escurecia a cena inteira ao passar perto da base)
    const cobBaixa = Math.max(s.low || 0, .9 * (s.trans || 0));
    const meio = baseH + esp, meia = esp + 40;                       // centro e meia-espessura do banco baixo
    const inCloud = cobBaixa > .35 ? (1 - smooth(meia * .6, meia + 60 + 240 * (s.trans || 0), Math.abs(camH - meio))) * smooth(.35, .8, cobBaixa) : 0;
    // atravessar o banco de nuvens numa viagem longa: o véu branco permanece ~1,5 s e abre devagar
    const topo = baseH + 140;
    if ((s.trans || 0) > .5 && this._camH0 != null && this._camH0 > topo && camH <= topo + 60) this.veuNuvem = 1;
    this._camH0 = camH;
    this.veuNuvem = Math.max(0, (this.veuNuvem || 0) - (this._dtN || .016) / 1.6);
    const veu = Math.pow(this.veuNuvem, .7);
    look.fogDensity *= 1 + Math.max(inCloud, veu) * 40;
    if (veu > .01) look.fogColor.lerp(new THREE.Color(.82, .84, .88).multiplyScalar(lerp(.12, 1, day)), veu);
    if (inCloud > .01) look.fogColor.lerp(new THREE.Color(.78, .8, .84).multiplyScalar(lerp(.1, 1, day)), inCloud);

    // ---- chuva (só abaixo da base das nuvens) ----
    const rain01 = clamp(s.rain / 20, 0, 1);
    const showRain = s.rain > .05 && camH < baseH && s.agl < 1500;
    this.rain.visible = showRain;
    if (showRain) {
      const U2 = this.rainU;
      U2.uTime.value = this.t; U2.uCam.value.copy(camera.position);
      U2.uE.value.copy(E); U2.uU.value.copy(U); U2.uN.value.copy(N);
      U2.uCamENU.value.set(offE % 6400, s.camLL.h % 6400, offN % 6400);
      U2.uWind.value.set(wv.x, wv.y);
      U2.uSpeed.value = 9 + rain01 * 5; U2.uLen.value = .7 + rain01 * .9;
      U2.uOp.value = (.3 + rain01 * .45) * lerp(.4, 1, day) * (1 - smooth(300, 1500, s.agl));
      U2.uCol.value.setRGB(.78, .82, .9).multiplyScalar(lerp(.4, 1, day));
      const drops = Math.floor(this.maxDrops * this.dropFactor * clamp(.12 + rain01, 0, 1));
      this.rain.geometry.setDrawRange(0, drops * 2);
    }
    // ---- tempestade ----
    look.flash = Math.max(0, look.flash - dt * 3.2);
    if (s.storm && camH < 20000) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = 5 + Math.random() * 13;
        const strong = Math.random() < .5;
        look.flash = strong ? 1 : .55;
        const fl = document.getElementById('flash');
        fl.animate([{ opacity: 0 }, { opacity: strong ? .55 : .3 }, { opacity: .05 }, { opacity: strong ? .4 : .15 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
        ctx.audio?.thunder(1.2 + Math.random() * 3.5, strong);
      }
    }
    this.inCloud = inCloud;
  }
  dropFactor = 1;
}
export { PRESETS };
export function wxLabel() {
  const s = ctx.state;
  if (s.manualWx) {
    if (s.storm) return 'Tempestade';
    if (s.fog > .6) return 'Neblina';
    if (s.rain > 8) return 'Chuva forte';
    if (s.rain > .3) return 'Chuva';
    if (s.cloud > .8) return 'Nublado';
    if (s.cloud > .35) return 'Parcialmente nublado';
    return 'Céu limpo';
  }
  return s.real ? (WMO[s.real.code] || '—') : 'Carregando…';
}
export function wxIcon() {
  const s = ctx.state, night = ctx.look.night > .5;
  if (s.storm) return '⛈';
  if (s.fog > .6) return '🌫';
  if (s.rain > .3) return '🌧';
  if (s.cloud > .8) return '☁';
  if (s.cloud > .35) return night ? '☁' : '⛅';
  return night ? '☾' : '☀';
}
