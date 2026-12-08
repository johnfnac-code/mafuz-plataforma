// Árvores de calçada (camada premium · Vila da Serra e Belvedere), modeladas no
// Blender (assets/kit/arvores.glb): folhosa, ipê e palmeira imperial.
// - Só planta onde a calçada está livre no 3D do Google (compara a altura do ponto
//   com a do meio da rua): não duplica árvore fotografada nem nasce dentro de prédio.
// - Vento no shader (intensidade e rajadas pelo vento real/tempestade).
// - Ipês florescem amarelos em jul–set (época real em BH); no resto do ano, verdes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, haversine, now } from './core.js';
import { FINE } from './world.js';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const VERDES = [0x3a5228, 0x44592d, 0x334a24, 0x4d5f33, 0x3f552a]; // oliva escuro, como as copas fotografadas

export class Trees {
  constructor() { this.on = false; this.ready = false; this.cur = 0; this.U = { uTreeTime: { value: 0 }, uTreeWind: { value: .4 }, uTreeAmb: { value: .15 } }; }
  async load() {
    const [data, gltf] = await Promise.all([fetch('data/arvores.json').then(r => r.json()), new GLTFLoader().loadAsync('assets/kit/arvores.glb')]);
    this.list = data.a.map(([lat, lon, rlat, rlon, sp, sc, rot]) => ({ lat, lon, rlat, rlon, sp, sc: sc / 100, rot: rot * Math.PI / 180, h: null, st: 0 }));
    const counts = [0, 0, 0]; this.list.forEach(t => { t.idx = counts[t.sp]++; });
    const mes = now().getMonth() + 1, florido = mes >= 7 && mes <= 9;
    this.meshes = [];
    ['Folhosa', 'Ipe', 'Palmeira'].forEach((nome, sp) => {
      const root = gltf.scene.getObjectByName(nome), parts = [];
      root.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone(); this.wind(mat);
        mat.roughness = 1; mat.metalness = 0; if (/Copa/.test(mat.name)) mat.envMapIntensity = .4;
        const im = new THREE.InstancedMesh(o.geometry, mat, Math.max(1, counts[sp]));
        im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        for (let i = 0; i < counts[sp]; i++) im.setMatrixAt(i, _m.makeScale(0, 0, 0));
        if (/Copa/.test(mat.name)) {
          for (let i = 0; i < counts[sp]; i++) im.setColorAt(i, _c.setHex(sp === 1 && florido ? (i % 5 ? 0xe9b824 : 0xd6a21c) : sp === 2 ? 0x4f6a30 : VERDES[i % VERDES.length]));
        }
        ctx.scene.add(im); parts.push(im);
      });
      this.meshes.push(parts);
    });
    this.center = { lat: -19.977, lon: -43.942 };
    ctx.recenterHooks.push(() => { this.list.forEach(t => t.st === 1 && this.place(t)); this.flush(); });
    this.ready = true;
  }
  /** Balanço do vento no vértice (antes da instância): mais forte no alto da copa. */
  wind(mat) {
    const U = this.U, prev = mat.onBeforeCompile;
    mat.onBeforeCompile = sh => {
      prev?.(sh); Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform float uTreeTime, uTreeWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float hh = max(position.y, 0.) / 14.;
        vec3 ip = vec3(instanceMatrix[3]);
        float ph = dot(ip, vec3(.071, .053, .061));
        float sw = (sin(uTreeTime * 1.25 + ph) * .62 + sin(uTreeTime * 2.9 + ph * 1.7) * .22 + sin(uTreeTime * 6.3 + ph * 3.1) * .08 * hh) * uTreeWind * hh * hh;
        transformed.x += sw; transformed.z += sw * .45 * cos(ph);`);
      // ambiente que acompanha a exposição dos tiles (fotos): à noite não viram bolas pretas
      sh.fragmentShader = 'uniform float uTreeAmb;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uTreeAmb;');
    };
  }
  place(t) {
    const w = ctx.world, b = w.basisAt(t.lat, t.lon);
    X.copy(b.E).multiplyScalar(Math.cos(t.rot)).addScaledVector(b.N, Math.sin(t.rot));
    Z.crossVectors(X, b.U).normalize();
    w.llToScene(t.lat, t.lon, t.h - .2, _p);
    _m.makeBasis(X, b.U, Z).scale(_s.setScalar(t.sc)).setPosition(_p);
    for (const im of this.meshes[t.sp]) im.setMatrixAt(t.idx, _m);
    this.dirty = true;
  }
  flush() { if (!this.dirty) return; this.meshes.flat().forEach(im => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }); this.dirty = false; }
  update(dt) {
    if (!this.ready) return;
    const s = ctx.state;
    const near = this.on && haversine(s.camLL, this.center) < 6000;
    this.meshes.flat().forEach(im => im.visible = near);
    if (!near) return;
    this.U.uTreeTime.value += dt;
    this.U.uTreeAmb.value = .12 + ctx.look.night * .55;
    const alvo = Math.min(2.2, .25 + s.windSpeed * .12 + (s.storm ? 1.3 : 0) + Math.min(1, s.rain / 15) * .4);
    this.U.uTreeWind.value += (alvo - this.U.uTreeWind.value) * Math.min(1, dt);
    // planta aos poucos perto da câmera, só onde a calçada está livre
    const w = ctx.world, nowMs = performance.now(), maxD = Math.max(1600, s.agl * 2.2);
    let budget = s.level === 'leve' ? 4 : 10;
    for (let k = 0; k < 200 && budget > 0; k++) {
      const t = this.list[this.cur = (this.cur + 1) % this.list.length];
      if (t.st || (t.next && t.next > nowMs)) continue;
      if (haversine(s.camLL, t) > maxD) continue;
      budget--;
      const a = w.groundSample(t.lat, t.lon, s.groundH), b = w.groundSample(t.rlat, t.rlon, s.groundH);
      if (!a || !b) { t.next = nowMs + 1500; continue; }
      // só decide com o tile de detalhe máximo nos dois pontos (tile grosseiro → árvore flutuando)
      if (a.r > FINE || b.r > FINE) { t.next = nowMs + 2500; continue; }
      if (a.h - b.h > 2.2 || a.h - b.h < -5) { t.st = 2; continue; } // ocupado (prédio, árvore real, muro) ou barranco
      t.h = a.h; t.st = 1; this.place(t);
    }
    this.flush();
  }
}
