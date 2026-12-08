// Mundo 3D: Google Photorealistic 3D Tiles georreferenciados.
// A origem da cena é recentrada perto da câmera (precisão de float) e tudo que
// tem posição geográfica se recalcula pelos recenterHooks.
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin, GLTFExtensionsPlugin, TilesFadePlugin, TileFlatteningPlugin, UnloadTilesPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { ctx, D2R, R2D, fatal } from './core.js';

// raycast acelerado (BVH) — chão, pins, postes, carros e árvores fazem dezenas por quadro
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const A = 6378137, B = 6356752.314245;
export const FINE = 280; // raio (m) de tile de detalhe máximo (folhas do Google ficam entre ~60 e ~270 m; níveis intermediários ≥ 500 m)
const _v = new THREE.Vector3(), _e = new THREE.Vector3(), _m = new THREE.Matrix4();

export class World {
  constructor(key) {
    const { camera, renderer, scene } = ctx;
    const t = this.tiles = new TilesRenderer();
    t.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }));
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    try { t.registerPlugin(new TilesFadePlugin()); } catch (e) { }
    this.flatten = new TileFlatteningPlugin();
    t.registerPlugin(this.flatten);
    t.setCamera(camera);
    t.setResolutionFromRenderer(camera, renderer);
    t.errorTarget = 10;
    // cache proporcional à memória do aparelho; em aparelhos modestos libera a GPU de tiles fora de vista
    const mem = navigator.deviceMemory || 4;
    t.lruCache.minSize = mem >= 8 ? 1000 : mem >= 4 ? 750 : 450;
    t.lruCache.maxSize = mem >= 8 ? 3400 : mem >= 4 ? 2300 : 1300;
    // orçamento de memória dos tiles (MB) pelo aparelho; cheio = streaming pausa, por isso há alívio de pressão no update
    const MB = 1048576, orc = mem >= 16 ? 900 : mem >= 8 ? 620 : mem >= 4 ? 380 : 240;
    t.lruCache.maxBytesSize = orc * MB; t.lruCache.minBytesSize = orc * .72 * MB;
    if (mem <= 4) { try { t.registerPlugin(new UnloadTilesPlugin()); } catch (e) { } }
    // pré-carga por câmeras virtuais: o renderer carrega os tiles como se alguém já estivesse
    // lá (no destino das cinemáticas e ~2,5 s à frente do voo). Regiões esféricas não descem nos
    // tilesets aninhados do Google; câmeras sim.
    this.destCam = new THREE.PerspectiveCamera(55, 1.6, 1, 1e7); this.aheadCam = new THREE.PerspectiveCamera(55, 1.6, 1, 1e7);
    this.dest = null; this.preCams = new Set();
    this.baseError = 10; this.lodK = 1; this.stillT = 0; this.press = 1;
    // GroundService: cache de alturas (~5 m) invalidado por área quando tiles chegam/saem
    this.gCache = new Map(); this.gVer = new Map(); this.stats = { rays: 0, hits: 0, miss: 0 };
    scene.add(t.group);

    this.models = 0; this.rootLoaded = false; this.copyrights = new Map();
    t.addEventListener('load-tile-set', () => { this.rootLoaded = true; });
    this.bvhQueue = [];
    t.addEventListener('dispose-model', e => { this.bump(e.scene); e.scene?.traverse(o => { if (o.geometry?.boundsTree) o.geometry.disposeBoundsTree(); }); });
    t.addEventListener('load-model', e => {
      this.models++;
      e.scene.traverse(o => { if (o.isMesh) this.bvhQueue.push(o.geometry); });
      this.bump(e.scene);
      const c = e.scene?.userData?.asset?.copyright || e.scene?.userData?.copyright;
      if (c) c.split(';').forEach(s => { s = s.trim(); if (s) this.copyrights.set(s, (this.copyrights.get(s) || 0) + 1); });
    });
    t.addEventListener('load-error', e => {
      const msg = String(e.error?.message || e.error || '');
      if (/40[0-3]/.test(msg)) fatal('O Google recusou os tiles 3D (' + msg.slice(0, 90) + '). Confira se a Map Tiles API está ativa e se a chave aceita http://localhost:8080/*.');
    });

    this.ray = new THREE.Raycaster(); this.ray.firstHitOnly = true; // com BVH: 1º acerto por malha
    this.inv = new THREE.Matrix4();
    this.origin = { lat: -19.98, lon: -43.94 };
    this.basis = { E: new THREE.Vector3(1, 0, 0), N: new THREE.Vector3(0, 0, -1), U: new THREE.Vector3(0, 1, 0) };
  }

  get ellipsoid() { return this.tiles.ellipsoid; }

  /** Recentra a cena em lat/lon mantendo a câmera no mesmo lugar do mundo real. */
  setOrigin(lat, lon) {
    const cam = ctx.camera, g = this.tiles.group;
    g.updateMatrixWorld(true); cam.updateMatrixWorld(true);
    const camLocal = new THREE.Matrix4().copy(g.matrixWorld).invert().multiply(cam.matrixWorld);
    this.tiles.setLatLonToYUp(lat * D2R, lon * D2R);
    g.updateMatrixWorld(true);
    this.inv.copy(g.matrixWorld).invert();
    this.origin = { lat, lon };
    _m.multiplyMatrices(g.matrixWorld, camLocal);
    _m.decompose(cam.position, cam.quaternion, _v);
    cam.updateMatrixWorld(true);
    this.basisAt(lat, lon, this.basis);
    ctx.recenterHooks.forEach(f => { try { f(); } catch (e) { console.warn(e); } });
  }

  llToScene(lat, lon, h = 0, target = new THREE.Vector3()) {
    this.ellipsoid.getCartographicToPosition(lat * D2R, lon * D2R, h, target);
    return target.applyMatrix4(this.tiles.group.matrixWorld);
  }
  sceneToLL(v, out = {}) {
    _e.copy(v).applyMatrix4(this.inv);
    const r = {};
    this.ellipsoid.getPositionToCartographic(_e, r);
    out.lat = r.lat * R2D; out.lon = r.lon * R2D; out.h = r.height;
    return out;
  }
  /** Normal geodésica (para cima) no ponto da cena. */
  upAt(v, target = new THREE.Vector3()) {
    _e.copy(v).applyMatrix4(this.inv);
    target.set(_e.x / (A * A), _e.y / (A * A), _e.z / (B * B)).normalize();
    return target.transformDirection(this.tiles.group.matrixWorld);
  }
  /** Leste, norte e cima (na cena) em lat/lon. */
  basisAt(lat, lon, out = { E: new THREE.Vector3(), N: new THREE.Vector3(), U: new THREE.Vector3() }) {
    const p = this.llToScene(lat, lon, 0, new THREE.Vector3());
    out.N.copy(this.llToScene(lat + 0.0005, lon, 0, _v)).sub(p).normalize();
    out.E.copy(this.llToScene(lat, lon + 0.0005, 0, _v)).sub(p).normalize();
    this.upAt(p, out.U);
    out.N.addScaledVector(out.U, -out.N.dot(out.U)).normalize();
    out.E.crossVectors(out.N, out.U).normalize();
    return out;
  }
  /**
   * Raycast vertical nos tiles. Devolve o ponto do solo (com .tileR = raio do
   * tile atingido) ou null. Tiles grosseiros (de escala continental) ficam na
   * tela enquanto os finos carregam e podem estar quilômetros acima do relevo
   * real, por isso só contam os tiles com raio até maxR.
   */
  groundAt(v, from = 3000, maxR = 6000) {
    const up = this.upAt(v, new THREE.Vector3());
    this.stats.rays++;
    this.ray.set(_v.copy(v).addScaledVector(up, from), up.negate());
    this.ray.far = from + 12000;
    const hits = this.ray.intersectObject(this.tiles.group, true);
    for (const h of hits) {
      const g = h.object.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const r = g.boundingSphere.radius;
      if (r <= maxR) { const p = h.point.clone(); p.tileR = r; return p; }
    }
    return null;
  }
  /** Altura elipsoidal do solo em lat/lon, se os tiles finos daquele ponto já carregaram. */
  groundHeight(lat, lon, guess = 900) {
    const p = this.groundAt(this.llToScene(lat, lon, guess + 600), 3500, 4000);
    return p ? this.sceneToLL(p).h : null;
  }
  /**
   * Amostra de solo com a "qualidade" da medição: r = raio do tile atingido.
   * r ≤ FINE (≈180 m) = tile de detalhe máximo → definitiva; acima disso é
   * provisória e deve ser refeita quando a câmera chegar perto (o relevo do tile
   * grosseiro pode estar metros acima/abaixo do real → objetos flutuando).
   */
  groundSample(lat, lon, guess = 900) {
    // GroundService: mesma célula (~5 m) e mesma "versão" da área → reaproveita a medição
    const k = Math.round(lat * 20000) + ':' + Math.round(lon * 20000), ver = this.gVer.get(this.cellKey(lat, lon)) || 0;
    const c = this.gCache.get(k), now = performance.now();
    if (c && c.ver === ver && (c.s ? now - c.t < 30000 : now - c.t < 800)) { this.stats.hits++; return c.s; }
    this.stats.miss++;
    const p = this.groundAt(this.llToScene(lat, lon, guess + 600), 3500, 4000);
    const s = p ? { h: this.sceneToLL(p).h, r: p.tileR } : null;
    this.gCache.set(k, { s, ver, t: now });
    if (this.gCache.size > 60000) this.gCache.clear();
    return s;
  }
  cellKey(lat, lon) { return Math.floor(lat * 200) + ':' + Math.floor(lon * 200); } // ~550 m
  /** Um tile (fino) chegou ou saiu: invalida as medições de chão da área que ele cobre. */
  bump(scene) {
    if (!scene) return;
    let mesh = null; scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
    if (!mesh) return;
    const g = mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere.radius; if (r > 1500) return; // tiles grosseiros não definem o chão
    mesh.updateMatrixWorld(true);
    const c = this.sceneToLL(_v.copy(g.boundingSphere.center).applyMatrix4(mesh.matrixWorld));
    const n = Math.ceil(r / 550);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const key = (Math.floor(c.lat * 200) + i) + ':' + (Math.floor(c.lon * 200) + j);
      this.gVer.set(key, (this.gVer.get(key) || 0) + 1);
    }
  }
  /** Câmera virtual de destino: pose final da cinemática (end) olhando para o alvo (look). */
  setDestination(end, look) { this.dest = { end, look }; clearTimeout(this._destT); this.usePreCam(this.destCam, true); }
  clearDestination(delay = 4000) { clearTimeout(this._destT); this._destT = setTimeout(() => { this.dest = null; this.usePreCam(this.destCam, false); }, delay); }
  usePreCam(cam, on) {
    const t = this.tiles;
    if (on && !this.preCams.has(cam)) { this.preCams.add(cam); t.setCamera(cam); }
    if (!on && this.preCams.has(cam)) { this.preCams.delete(cam); t.deleteCamera(cam); }
    if (on) { cam.aspect = ctx.camera.aspect; cam.fov = ctx.camera.fov; cam.updateProjectionMatrix(); t.setResolutionFromRenderer(cam, ctx.renderer); }
  }
  raycastScreen(ndc) {
    this.ray.setFromCamera(ndc, ctx.camera); this.ray.far = 1e7;
    const h = this.ray.intersectObject(this.tiles.group, true);
    return h.length ? h[0].point.clone() : null;
  }
  attribution() {
    const list = [...this.copyrights.entries()].sort((a, b) => b[1] - a[1]).map(a => a[0]);
    return list.length ? list.slice(0, 4).join('; ') : 'Imagens e dados 3D ©Google';
  }
  update(dt = .016) {
    const s = ctx.state, cam = ctx.camera;
    // LOD dinâmico: em voo rápido (muito movimento na tela) menos detalhe = mais fluidez;
    // parado por ~1,5 s desce até o detalhe máximo do perfil.
    const motion = s.speed / Math.max(s.agl, 40);           // "velocidade angular" aproximada
    this.stillT = motion < .09 && !s.busy ? this.stillT + dt : 0;
    // no fim de um voo (últimos 25%) o LOD já vai para "parado": o destino chega com detalhe máximo, sob o véu
    const j = ctx.travel?.job, chegando = j && j.t / j.dur > .75;
    const alvo = chegando ? .8 : motion > .09 ? 1 + Math.min(1.1, motion * .7) : this.stillT > 1.5 ? .8 : 1;
    this.lodK += (alvo - this.lodK) * Math.min(1, dt * (alvo > this.lodK ? 6 : 1.2));
    // alívio de pressão: perto do teto de memória o detalhe recua sozinho (evita o streaming travar)
    const L = this.tiles.lruCache, ocup = (L.cachedBytes || 0) / (L.maxBytesSize || 1);
    if (ocup > .92) this.press = Math.min(3, this.press + dt * .8); else if (ocup < .8) this.press = Math.max(1, this.press - dt * .25);
    this.tiles.errorTarget = this.baseError * this.lodK * this.press;
    // pré-carga à frente: esfera projetada ~2,5 s adiante na direção do movimento
    if ((this._aT = (this._aT || 0) + dt) > .4) {
      this._aT = 0;
      const fly = ctx.flight?.vel;
      const voando = fly && s.speed > 12 && !s.busy && s.camLL.h < 60000;
      if (voando) { this.aheadCam.position.copy(cam.position).addScaledVector(fly, 2.5); this.aheadCam.quaternion.copy(cam.quaternion); this.aheadCam.updateMatrixWorld(true); }
      this.usePreCam(this.aheadCam, voando);
    }
    if (this.dest) { // câmera de destino segue a origem atual da cena
      this.llToScene(this.dest.end.lat, this.dest.end.lon, this.dest.end.h, this.destCam.position);
      this.destCam.up.copy(this.upAt(this.destCam.position)); this.destCam.lookAt(this.llToScene(this.dest.look.lat, this.dest.look.lon, this.dest.look.h, _e)); this.destCam.updateMatrixWorld(true);
    }
    this.tiles.update();
    // constrói BVHs aos poucos (até ~3 ms por quadro) para não engasgar
    const t0 = performance.now();
    while (this.bvhQueue.length && performance.now() - t0 < 3) {
      const g = this.bvhQueue.shift();
      if (g.attributes?.position && !g.boundsTree) { try { g.computeBoundsTree({ maxLeafTris: 8 }); } catch (e) { } }
    }
  }
}
