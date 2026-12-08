// Camada premium · Vila da Serra e Belvedere.
// Postes contemporâneos modelados no Blender (assets/kit/poste.glb) ao longo das
// ruas reais (OpenStreetMap), com luz à noite (LED + halo + poça de luz no chão),
// nomes dos bairros e o contorno do bairro. Também recebe "overrides": modelos
// próprios (ex.: um empreendimento) que substituem os tiles do Google dentro de
// um polígono (data/overrides.json + TileFlatteningPlugin).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, smooth, haversine } from './core.js';
import { FINE } from './world.js';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3();

export class Premium {
  constructor(pins) {
    this.pins = pins; this.on = true; this.ready = false;
    this.group = new THREE.Group(); ctx.scene.add(this.group);
    ctx.recenterHooks.push(() => this.ready && this.layout(true));
  }
  async load() {
    const [data, gltf] = await Promise.all([
      fetch('data/premium.json').then(r => r.json()),
      new GLTFLoader().loadAsync('assets/kit/poste.glb')
    ]);
    this.data = data;
    this.lamps = data.postes.map(([lat, lon, rumo, b]) => ({ lat, lon, rumo, b, h: null }));
    this.center = { lat: -19.977, lon: -43.942 };
    // instâncias por submalha do poste (corpo grafite + LED)
    const n = this.lamps.length;
    this.inst = [];
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      const mat = o.material.clone();
      if (/LED/i.test(mat.name)) { mat.emissive = new THREE.Color(1, .86, .66); mat.emissiveIntensity = 0; this.led = mat; }
      const im = new THREE.InstancedMesh(o.geometry, mat, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = n;
      for (let i = 0; i < n; i++) im.setMatrixAt(i, _m.makeScale(0, 0, 0));
      this.group.add(im); this.inst.push(im);
    });
    // halo no LED (pontos aditivos) e poça de luz no chão
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,236,205,1)'); gr.addColorStop(.25, 'rgba(255,214,160,.55)'); gr.addColorStop(1, 'rgba(255,200,140,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    this.haloPos = new Float32Array(n * 3);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(this.haloPos, 3));
    this.halo = new THREE.Points(hg, new THREE.PointsMaterial({ map: tex, size: 9, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }));
    this.halo.frustumCulled = false; this.halo.renderOrder = 9;
    this.pool = new THREE.InstancedMesh(new THREE.CircleGeometry(11, 24), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false }), n);
    this.pool.frustumCulled = false; this.pool.renderOrder = 5;
    for (let i = 0; i < n; i++) this.pool.setMatrixAt(i, _m.makeScale(0, 0, 0));
    this.group.add(this.halo, this.pool);
    // rótulos dos bairros
    for (const b of data.bairros) {
      const el = document.createElement('div'); el.className = 'pin-bairro';
      el.innerHTML = `<div class="bn">${b.nome}<small>${b.cidade} · camada premium</small></div>`;
      this.pins.add({ id: 'bairro:' + b.nome, kind: 'bairro', lat: b.rotulo[0], lon: b.rotulo[1], el, lift: 320, maxDist: 16000, minDist: 4500 }); // nome do bairro só visto bem do alto
    }
    // contorno do Belvedere (Vila da Serra não tem limite oficial no OSM)
    this.ready = true;
    this.layout(true);
    this.loadOverrides();
  }

  /** Posiciona os postes já resolvidos; os demais aparecem quando o solo deles carregar. */
  layout(all) {
    const { world } = ctx;
    for (let i = 0; i < this.lamps.length; i++) if (all || this.lamps[i].dirty) this.placeLamp(i);
    this.inst.forEach(im => im.instanceMatrix.needsUpdate = true);
    this.pool.instanceMatrix.needsUpdate = true;
    this.halo.geometry.attributes.position.needsUpdate = true;
  }
  placeLamp(i) {
    const L = this.lamps[i]; L.dirty = false;
    if (L.h == null) return;
    const { world } = ctx;
    const b = world.basisAt(L.lat, L.lon);
    const r = L.rumo * Math.PI / 180;
    X.copy(b.E).multiplyScalar(Math.sin(r)).addScaledVector(b.N, Math.cos(r)).normalize(); // braço → rua
    Z.crossVectors(X, b.U).normalize();
    world.llToScene(L.lat, L.lon, L.h - .3, _p);
    _m.makeBasis(X, b.U, Z).setPosition(_p);
    this.inst.forEach(im => im.setMatrixAt(i, _m));
    // halo na cabeça do poste e poça de luz no chão sob a luminária
    const head = _p.clone().addScaledVector(b.U, 7.05).addScaledVector(X, 1.42);
    this.haloPos.set([head.x, head.y, head.z], i * 3);
    const foot = _p.clone().addScaledVector(X, 2.4).addScaledVector(b.U, .5);
    _m.makeBasis(X, Z.clone().negate(), b.U).setPosition(foot);
    this.pool.setMatrixAt(i, _m);
  }

  update(dt) {
    if (!this.ready) return;
    const { state, camera } = ctx;
    const far = haversine(state.camLL, this.center) > 9000 || state.camLL.h > 30000;
    const vis = this.on && !far;
    this.group.visible = vis;
    if (!vis) return;
    // resolve o solo dos postes perto da câmera (orçamento por quadro)
    let budget = state.level === 'leve' ? 6 : 14, changed = false;
    const now = performance.now();
    for (let k = 0; k < this.lamps.length && budget > 0; k++) {
      const i = (this._cur = ((this._cur || 0) + 1) % this.lamps.length);
      const L = this.lamps[i];
      // já medido: só mede de novo se um tile mais detalhado chegou na área (versão do chão mudou)
      const w = ctx.world, ver = w.gVer.get(w.cellKey(L.lat, L.lon)) || 0;
      if ((L.h != null && L.ok && L.ver === ver) || (L.next && L.next > now)) continue;
      if (haversine(state.camLL, L) > Math.max(2500, state.agl * 2.2)) continue;
      budget--;
      const g = w.groundSample(L.lat, L.lon, L.h ?? state.groundH);
      if (g && g.r <= FINE && (!L.ok || g.r <= (L.r ?? 1e9) + 1)) { // só troca por medição igual ou mais fina
        if (L.h == null || Math.abs(g.h - L.h) > .15) { L.h = g.h; L.dirty = true; changed = true; }
        L.ok = true; L.r = g.r; L.ver = ver;
      } else if (L.ok) L.ver = ver; else L.next = now + (g ? 2500 : 1200);
    }
    if (changed) this.layout(false);
    // luz à noite
    const night = ctx.look.night, rain = Math.min(1, state.rain / 10);
    const lit = smooth(.25, .75, night) + (1 - smooth(.1, .5, ctx.look.exposure)) * .4;
    if (this.led) this.led.emissiveIntensity = lit * 9;
    this.halo.material.opacity = lit * (.85 + rain * .3);
    this.halo.material.size = 7 + state.agl * .006;
    this.pool.material.opacity = lit * (.55 + rain * .35);
  }

  /** Modelos próprios (Blender) que substituem os tiles numa área. Lista vazia por enquanto. */
  async loadOverrides() {
    let list = [];
    try { list = await (await fetch('data/overrides.json', { cache: 'no-store' })).json(); } catch (e) { return; }
    const { world } = ctx, loader = new GLTFLoader();
    for (const o of list) {
      try {
        const gltf = await loader.loadAsync(o.glb);
        const b = world.basisAt(o.lat, o.lon), r = (o.rumo || 0) * Math.PI / 180;
        const g = world.groundHeight(o.lat, o.lon) ?? o.h ?? ctx.state.groundH;
        X.copy(b.E).multiplyScalar(Math.cos(r)).addScaledVector(b.N, -Math.sin(r));
        Z.crossVectors(X, b.U);
        gltf.scene.matrixAutoUpdate = false;
        gltf.scene.matrix.makeBasis(X, b.U, Z).setPosition(world.llToScene(o.lat, o.lon, g));
        this.group.add(gltf.scene);
        // achata os tiles dentro do polígono para o modelo próprio aparecer limpo
        if (o.poligono?.length > 2) {
          const shape = new THREE.Shape(o.poligono.map(([la, lo]) => { const v = world.llToScene(la, lo, g).applyMatrix4(world.inv); return new THREE.Vector2(v.x, v.y); }));
          const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape));
          world.flatten.addShape(mesh);
        }
      } catch (e) { console.warn('override', o.nome, e); }
    }
  }
}
