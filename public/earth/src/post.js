// Pós-processamento cinematográfico + qualidade adaptativa.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { ctx, isTouch, toast } from './core.js';

const Grade = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1 }, con: { value: 1 }, warm: { value: 0 }, cool: { value: 0 }, vig: { value: .25 }, flash: { value: 0 }, grain: { value: .018 }, time: { value: 0 },
    sunUV: { value: new THREE.Vector2(-9, -9) }, sunVis: { value: 0 }, aspect: { value: 1.6 }, sunWarm: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float sat,con,warm,cool,vig,flash,grain,time,sunVis,aspect,sunWarm;uniform vec2 sunUV;varying vec2 vUv;
vec3 lensFlare(){
  if (sunVis < .01) return vec3(0.);
  vec2 sd = (vUv - sunUV) * vec2(aspect, 1.);
  float r = length(sd);
  vec3 tint = mix(vec3(1., .93, .8), vec3(1., .7, .42), sunWarm);
  vec3 f = tint * (exp(-r * 6.5) * .38 + exp(-abs(sd.y) * 110.) * exp(-abs(sd.x) * 1.8) * .2);   // brilho + risco anamórfico
  vec2 axis = vec2(.5) - sunUV;
  for (int i = 0; i < 4; i++) {                                                                     // fantasmas da lente
    float k = float(i) * .55 + .45;
    vec2 gp = sunUV + axis * k * 2.;
    float gr = length((vUv - gp) * vec2(aspect, 1.));
    float sz = .03 + float(i) * .028;
    vec3 gc = i == 0 ? vec3(.5, .8, 1.) : i == 1 ? vec3(1., .75, .45) : i == 2 ? vec3(.55, 1., .7) : vec3(.9, .6, 1.);
    f += gc * (smoothstep(sz, sz * .55, gr) * .045 + smoothstep(sz * 1.02, sz, gr) * smoothstep(sz * .9, sz, gr) * .05);
  }
  return f * sunVis;
}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec3 c=texture2D(tDiffuse,vUv).rgb;
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,sat);
  c=(c-.5)*con+.5;
  c+=mix(vec3(-.012,.004,.022),vec3(.022,.009,-.018),smoothstep(.15,.85,l));  // split-tone cinematográfico
  c+=vec3(.055,.022,-.042)*warm;
  // noite: tons frios na cena, mas luzes fortes (janelas, postes) mantêm a cor quente
  float keep=smoothstep(.5,.85,max(c.r,max(c.g,c.b)));
  c=mix(c,vec3(dot(c,vec3(.3,.55,.15)))*vec3(.76,.83,.98)+vec3(0.,.004,.012),cool*.7*(1.-keep));
  float d=distance(vUv,vec2(.5));
  c*=1.-smoothstep(.42,.95,d)*vig;
  c+=flash*vec3(.7,.78,1.);
  c+=lensFlare();
  c+=(hs(vUv*vec2(1733.,977.)+fract(time))-.5)*grain;
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`
};

export const LEVELS = {
  ultra: { dpr: Math.min(devicePixelRatio, 2), post: true, msaa: 4, error: 8, drops: 1, clouds: 3, lamps: true },
  alta: { dpr: Math.min(devicePixelRatio, 1.5), post: true, msaa: 4, error: 10, drops: .75, clouds: 3, lamps: true },
  leve: { dpr: Math.min(devicePixelRatio, isTouch ? 1.25 : 1), post: false, msaa: 0, error: 20, drops: .35, clouds: 2, lamps: true }
};
const ORDER = ['leve', 'alta', 'ultra'];

const CAS = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) }, uSharp: { value: .55 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uSharp; varying vec2 vUv;
    void main(){
      vec3 b = texture2D(tDiffuse, vUv + vec2(0., -uTexel.y)).rgb, d = texture2D(tDiffuse, vUv + vec2(-uTexel.x, 0.)).rgb;
      vec4 e4 = texture2D(tDiffuse, vUv); vec3 e = e4.rgb;
      vec3 f = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.)).rgb, h = texture2D(tDiffuse, vUv + vec2(0., uTexel.y)).rgb;
      vec3 mn = min(min(min(d, e), min(f, b)), h), mx = max(max(max(d, e), max(f, b)), h);
      vec3 amp = sqrt(clamp(min(mn, 2. - mx) / max(mx, vec3(1e-4)), 0., 1.));
      vec3 w = amp * (-1. / mix(8., 5., uSharp));
      gl_FragColor = vec4(clamp((b * w + d * w + f * w + h * w + e) / (1. + 4. * w), 0., 1.), e4.a);
    }`
};

export class Post {
  constructor() {
    const { renderer, scene, camera } = ctx;
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), .2, .5, .86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    // nitidez adaptativa (AMD FidelityFX CAS, licença MIT): devolve o detalhe que as texturas do Google
    // e a resolução reduzida suavizam. É o equivalente possível ao DLSS num navegador (DLSS exige app
    // nativo DirectX/Vulkan + GPU RTX; não roda em WebGL).
    this.cas = new ShaderPass(CAS);
    this.composer.addPass(this.cas);
    this.frames = []; this.lastChange = 0; this.t = 0;
    // no modo Leve (sem pós) a "noite americana" vem de uma camada CSS barata
    this.tint = document.createElement('div');
    this.tint.style.cssText = 'position:fixed;inset:0;z-index:2;pointer-events:none;background:rgb(104,114,138);mix-blend-mode:multiply;opacity:0;transition:opacity .6s';
    document.body.appendChild(this.tint);
  }
  setLevel(name, silent) {
    const L = LEVELS[name]; if (!L) return;
    const { renderer, state, world, weather } = ctx;
    state.level = name;
    renderer.setPixelRatio(L.dpr);
    this.resize();
    this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = L.msaa;
    if (world) { world.baseError = L.error; world.tiles.errorTarget = L.error; }
    if (weather) { weather.dropFactor = L.drops; weather.setLayers(L.clouds); }
    this.level = L;
    if (!silent) toast('Qualidade: ' + name);
  }
  resize() {
    const { renderer, camera, world } = ctx;
    renderer.setSize(innerWidth, innerHeight);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);
    if (this.cas) this.cas.uniforms.uTexel.value.set(1 / (innerWidth * renderer.getPixelRatio()), 1 / (innerHeight * renderer.getPixelRatio()));
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (world) world.tiles.setResolutionFromRenderer(camera, renderer);
  }
  /** Qualidade automática: mede o tempo de quadro e sobe/desce um nível. */
  adapt(dt) {
    const s = ctx.state;
    if (s.quality !== 'auto' || !s.ready || document.hidden) return;
    this.frames.push(dt); if (this.frames.length < 90) return;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length; this.frames.length = 0;
    this.t += avg * 90;
    if (this.t - this.lastChange < 6) return;
    const i = ORDER.indexOf(s.level);
    if (avg > 1 / 38 && i > 0) { this.setLevel(ORDER[i - 1], true); this.lastChange = this.t; }
    else if (avg < 1 / 58 && i < ORDER.length - 1 && !isTouch) { this.setLevel(ORDER[i + 1], true); this.lastChange = this.t + 20; }
  }
  render(dt) {
    const { renderer, scene, camera, look } = ctx;
    renderer.toneMappingExposure = look.exposure;
    scene.fog.density = look.fogDensity;
    if (look.fogColor) scene.fog.color.copy(look.fogColor);
    if (this.level?.post) {
      const u = this.grade.uniforms;
      u.sat.value = look.sat; u.con.value = look.con; u.warm.value = look.warm; u.cool.value = look.cool;
      u.vig.value = look.vig; u.flash.value = look.flash; u.grain.value = look.grain; u.time.value += dt;
      const a = ctx.sky?.astro;
      if (a) { u.sunVis.value = a.sunVis; u.sunUV.value.copy(a.sunUV); u.aspect.value = innerWidth / innerHeight; u.sunWarm.value = 1 - Math.min(1, Math.max(0, ctx.sky.info.alt / .35)); }
      this.bloom.strength = look.bloom; this.bloom.threshold = look.night > .5 ? .84 : .88;
      this.composer.render(dt);
      this.tint.style.opacity = '0';
    } else {
      this.tint.style.opacity = (look.cool * .5).toFixed(2); // cool já vem reduzido (máx. .5)
      renderer.toneMappingExposure = look.exposure * (1 + look.flash * .8);
      renderer.render(scene, camera);
    }
    ctx.capsula?.desenharCockpit(); // cockpit da nave (1ª pessoa) por cima do mundo
  }
}
