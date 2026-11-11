/**
 * WorldEngine — núcleo do Mundo Real 3D da MAFUZ.
 *
 * Responsabilidades do núcleo: cena, câmera, renderer, os Photorealistic 3D
 * Tiles do Google, o céu com sol astronomicamente correto, o contato com o
 * terreno real e o loop de frame. Tudo que é "conteúdo" (pins de imóveis, POIs,
 * vida urbana, interior, obra) vive em camadas independentes — ver `types.ts`.
 *
 * O motor roda fora do React: a UI se inscreve em `subscribe()` e recebe um
 * `WorldSnapshot` imutável a cada mudança relevante.
 */

import {
  ACESFilmicToneMapping,
  Clock,
  FogExp2,
  MathUtils,
  Matrix4,
  PCFSoftShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
  Euler,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { Sky } from "three/addons/objects/Sky.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { TilesRenderer } from "3d-tiles-renderer";
import {
  GoogleCloudAuthPlugin,
  GLTFExtensionsPlugin,
  TileCompressionPlugin,
  TilesFadePlugin,
} from "3d-tiles-renderer/plugins";

import {
  DEFAULT_VIEW,
  DRACO_DECODER_PATH,
  MIN_FLIGHT_ALTITUDE_M,
  QUALITY_ERROR_TARGET,
  QUALITY_PIXEL_RATIO,
  QUALITY_LABEL,
  QUALITY_ORDER,
  getTilesApiKey,
  getTomTomKey,
  resolveMemoryBudgetBytes,
  WALK_EYE_CLEARANCE_M,
} from "../config";
import { computeSunPosition, dayOfYear, decimalHour, type SunPosition } from "../sun";
import { fetchWeather } from "../services/weather";
import type {
  LatLon,
  PoiCategory,
  QualityLevel,
  WorldProperty,
  WorldSnapshot,
} from "../types";
import { Emitter } from "./emitter";
import type { WorldContext, WorldLayer, WorldState } from "./types";
import { PinsLayer } from "./layers/PinsLayer";
import { PoiLayer } from "./layers/PoiLayer";
import { RouteLayer } from "./layers/RouteLayer";
import { CityLifeLayer } from "./layers/CityLifeLayer";
import { AtmosphereLayer } from "./layers/AtmosphereLayer";
import { TrafficLayer } from "./layers/TrafficLayer";
import { InteriorLayer } from "./layers/InteriorLayer";
import { ConstructionLayer } from "./layers/ConstructionLayer";
import { aplicarOlharPorToque, podeTravarPonteiro, usaOlharPorToque } from "@/lib/touchLook";

const D2R = Math.PI / 180;

/**
 * A câmera nasce ACIMA do terreno. Belo Horizonte fica a ~1150 m de altitude
 * elipsoidal: nascer em (0,0,0) colocaria a câmera embaixo do chão e o usuário
 * veria um void preto até o primeiro contato com o terreno.
 */
const INITIAL_ALTITUDE = 750;
const GROUND_GUESS = 1150;
const BASE_FOG_DENSITY = 0.9e-5;

/** Amostra do terreno mais velha que isto não é confiável para travar a câmera. */
const GROUND_SAMPLE_TTL_MS = 4000;

export interface WorldEngineEvents {
  snapshot: WorldSnapshot;
  toast: string;
}

export interface WorldEngineOptions {
  /** Vista inicial — normalmente vem do deep-link `?lat&lon`. */
  initialView?: { lat: number; lon: number; altitude?: number; placeName?: string };
  initialHour?: number;
}

export class WorldEngine {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, 0.35, 200000);
  readonly renderer: WebGLRenderer;
  readonly controls: OrbitControls;
  readonly pointerLock: PointerLockControls;
  readonly keys: Record<string, boolean> = {};

  /**
   * Item 88 — o joystick de toque está em uso.
   *
   * Existe porque `moveOnFoot` só move com `pointerLock.isLocked`, e pointer lock
   * NÃO existe em toque: no celular a pessoa girava a câmera e não saía do lugar.
   * Este sinalizador é a segunda condição aceita por aquele portão.
   *
   * Não substitui as teclas: o joystick alimenta `keys`, então os três modos de
   * movimento (voo, voo livre, a pé) herdam velocidade, turbo e colagem no
   * terreno de graça, em vez de ganharem uma via paralela que divergiria.
   */
  private touchMoveAtivo = false;

  readonly state: WorldState;

  private readonly container: HTMLElement;
  private readonly events = new Emitter<WorldEngineEvents>();
  private snapshot: WorldSnapshot;

  private tiles: TilesRenderer | null = null;
  private rootLoaded = false;
  private firstModelLoaded = false;
  private firstSnapDone = false;
  private snapAltitude = INITIAL_ALTITUDE;
  private groundY = GROUND_GUESS;
  private sampledGroundY: number | null = null;
  private sampledGroundAt = 0;
  /** Terreno suavizado — referência do piso de voo (ver `enforceGround`). */
  private smoothedGroundY: number | null = null;
  /** Última vez que avisamos sobre o piso, e o último gesto de "quero descer". */
  private floorNoticeAt = 0;
  private descendIntentAt = 0;

  private readonly sky = new Sky();
  private sun: SunPosition = {
    direction: new Vector3(0, 1, 0),
    elevation: 1,
    azimuth: 0,
  };

  private readonly clock = new Clock();
  private frameCount = 0;
  private frameTime = 0;
  private groundAccumulator = 0;
  private currentFps = 60;
  private lowFpsTime = 0;
  private highFpsTime = 0;
  /**
   * Segundos de folga exigidos para restaurar um nível. Dobra a cada queda: se a
   * máquina não aguenta o teto pedido, as tentativas de voltar vão rareando até
   * o mundo simplesmente assentar, em vez de oscilar entre dois níveis para sempre.
   */
  private restoreThreshold = 8;
  private maxAnisotropy = 1;

  private camTween: {
    from: Vector3;
    fromTarget: Vector3;
    to: Vector3;
    toTarget: Vector3;
    mid: Vector3;
    t: number;
    duration: number;
    onDone?: () => void;
  } | null = null;

  private readonly layers: WorldLayer[] = [];
  private readonly recenterHandlers: Array<() => void> = [];

  // Camadas com API pública (o React aciona através do motor).
  readonly pins: PinsLayer;
  readonly poi: PoiLayer;
  readonly route: RouteLayer;
  readonly cityLife: CityLifeLayer;
  readonly atmosphere: AtmosphereLayer;
  readonly traffic: TrafficLayer;
  readonly interior: InteriorLayer;
  readonly construction: ConstructionLayer;

  private properties: WorldProperty[] = [];
  private tourTimer: number | null = null;
  private tourIndex = 0;
  private weatherTimer: number | null = null;
  private weatherDebounce: number | null = null;
  private attributionTimer: number | null = null;
  private disposed = false;

  // Buffers reutilizados — alocar Vector3 por frame é a forma mais fácil de
  // transformar 60 fps em serrilhado de GC.
  private readonly _ecef = new Vector3();
  private readonly _forward = new Vector3();
  private readonly _right = new Vector3();
  private readonly _move = new Vector3();
  private readonly _tweenTmp = new Vector3();
  private readonly _pointer = new Vector2();
  private readonly _spherical = new Spherical();
  private readonly _lookDir = new Vector3();
  private readonly _euler = new Euler();
  /* Euler PRÓPRIO do olhar por toque, em ordem YXZ (giro horizontal primeiro,
     inclinação depois — a ordem do PointerLockControls). Não reaproveita
     `_euler`: aquele é usado em ordem XYZ para posicionar os tiles, e
     `setFromQuaternion(q, "YXZ")` troca a ordem do objeto — o próximo
     `_euler.set(...)` dos tiles sairia girado errado. */
  private readonly _eulerOlhar = new Euler(0, 0, 0, "YXZ");
  /* Dedo que está girando a câmera (item 88). `null` fora do gesto. */
  private olharToque: { id: number; x: number; y: number } | null = null;
  private readonly _matrix = new Matrix4();
  private readonly downRay = new Raycaster();
  private readonly DOWN = new Vector3(0, -1, 0);
  private pointerDownX = 0;
  private pointerDownY = 0;

  constructor(container: HTMLElement, options: WorldEngineOptions = {}) {
    this.container = container;

    const now = new Date();
    const view = options.initialView ?? DEFAULT_VIEW;
    this.state = {
      lat: view.lat,
      lon: view.lon,
      hour: options.initialHour ?? decimalHour(now),
      dayOfYear: dayOfYear(now),
      exposure: 1,
      speed: 160,
      quality: "alta",
      qualityCeiling: "alta",
      autoQuality: true,
      mode: "fly",
      freeFlight: false,
      cloudCover: 0,
      precipitation: 0,
    };
    this.snapAltitude = "altitude" in view && view.altitude ? view.altitude : INITIAL_ALTITUDE;

    this.snapshot = {
      status: "booting",
      errorMessage: null,
      mode: "fly",
      freeFlight: false,
      placeName: ("placeName" in view && view.placeName) || DEFAULT_VIEW.name,
      lat: view.lat,
      lon: view.lon,
      fps: 0,
      altitude: 0,
      heading: 0,
      attribution: "Dados do mapa: © Google",
      hour: this.state.hour,
      dayOfYear: this.state.dayOfYear,
      exposure: 1,
      speed: 160,
      quality: "alta",
      qualityCeiling: "alta",
      weather: null,
      selectedPropertyId: null,
      poiCounts: null,
      poiActive: false,
      poiLoading: false,
      hiddenPoiCategories: [],
      routeMode: false,
      routeSummary: null,
      cityLifeActive: true,
      trafficAvailable: Boolean(getTomTomKey()),
      trafficActive: false,
      tourActive: false,
      furnitureVisible: true,
      dollhouse: false,
      constructionPhase: null,
    };

    // ---- renderer ----
    this.renderer = new WebGLRenderer({
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.xr.enabled = true;
    container.appendChild(this.renderer.domElement);
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.scene.fog = new FogExp2(0xd7e4ee, BASE_FOG_DENSITY);

    // ---- câmera ----
    this.camera.position.set(
      INITIAL_ALTITUDE * 0.65,
      GROUND_GUESS + INITIAL_ALTITUDE,
      INITIAL_ALTITUDE * 0.65,
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.maxPolarAngle = 0.499 * Math.PI;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 60000;
    this.controls.target.set(0, GROUND_GUESS, 0);

    this.pointerLock = new PointerLockControls(this.camera, this.renderer.domElement);

    // ---- céu ----
    this.sky.scale.setScalar(150000);
    this.scene.add(this.sky);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms.turbidity.value = 5;
    skyUniforms.rayleigh.value = 1.6;
    skyUniforms.mieCoefficient.value = 0.004;
    skyUniforms.mieDirectionalG.value = 0.85;

    this.resize();

    // ---- camadas ----
    const ctx = this.createContext();
    this.pins = new PinsLayer(ctx, (property) => this.selectProperty(property));
    this.poi = new PoiLayer(ctx);
    this.route = new RouteLayer(ctx);
    this.cityLife = new CityLifeLayer(ctx);
    this.atmosphere = new AtmosphereLayer(ctx);
    this.traffic = new TrafficLayer(ctx);
    this.interior = new InteriorLayer(ctx);
    this.construction = new ConstructionLayer(ctx);
    this.layers.push(
      this.pins,
      this.poi,
      this.route,
      this.cityLife,
      this.atmosphere,
      this.traffic,
      this.interior,
      this.construction,
    );

    this.bindEvents();
    // "loading" antes de `initTiles`: a inicialização pode falhar de imediato
    // (chave ausente) e publicar "error" — sobrescrevê-lo depois esconderia a falha.
    this.patch({ status: "loading" });
    this.initTiles();
    this.applySky();
    void this.refreshWeather();

    this.weatherTimer = window.setInterval(() => this.refreshWeather(), 15 * 60 * 1000);
    this.attributionTimer = window.setInterval(() => this.refreshAttribution(), 3000);

    this.renderer.setAnimationLoop(() => this.tick());
  }

  // ==========================================================================
  // Contexto entregue às camadas
  // ==========================================================================

  private createContext(): WorldContext {
    return {
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      controls: this.controls,
      pointerLock: this.pointerLock,
      keys: this.keys,
      state: this.state,
      llToScene: (lat, lon, height, target) => this.llToScene(lat, lon, height, target),
      sceneToLatLon: (position) => this.sceneToLatLon(position),
      groundAt: (x, z, fromY) => this.groundAt(x, z, fromY),
      getTerrain: () => this.tiles?.group ?? null,
      getGroundY: () => this.groundY,
      getSun: () => this.sun,
      tweenCamera: (position, target, duration, onDone) =>
        this.tweenCamera(position, target, duration, onDone),
      flyTo: (lat, lon, altitude, placeName) => this.flyTo(lat, lon, altitude, placeName),
      toast: (message) => this.events.emit("toast", message),
      patch: (partial) => this.patch(partial),
    };
  }

  // ==========================================================================
  // Assinatura React
  // ==========================================================================

  subscribe(listener: (snapshot: WorldSnapshot) => void): () => void {
    listener(this.snapshot);
    return this.events.on("snapshot", listener);
  }

  onToast(listener: (message: string) => void): () => void {
    return this.events.on("toast", listener);
  }

  getSnapshot(): WorldSnapshot {
    return this.snapshot;
  }

  private patch(partial: Partial<WorldSnapshot>): void {
    if (this.disposed) return;
    let changed = false;
    for (const key of Object.keys(partial) as Array<keyof WorldSnapshot>) {
      if (this.snapshot[key] !== partial[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.snapshot = { ...this.snapshot, ...partial };
    this.events.emit("snapshot", this.snapshot);
  }

  private toast(message: string): void {
    this.events.emit("toast", message);
  }

  // ==========================================================================
  // Google Photorealistic 3D Tiles
  // ==========================================================================

  private initTiles(): void {
    const key = getTilesApiKey();
    if (!key) {
      this.patch({
        status: "error",
        errorMessage:
          "Configure VITE_GOOGLE_MAP_TILES_API_KEY no .env com uma chave que tenha a Map Tiles API ativa.",
      });
      return;
    }

    const tiles = new TilesRenderer();
    tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }));

    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_DECODER_PATH);
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));

    // Compacta índices e normais dos tiles na memória. `disableMipmaps: false` é
    // deliberado e importante: o padrão do plugin descarta mipmaps, e sem eles a
    // filtragem anisotrópica não funciona — justamente o que salva a nitidez do
    // chão nas vistas aéreas oblíquas, que é como este mundo é usado.
    tiles.registerPlugin(
      new TileCompressionPlugin({
        disableMipmaps: false,
        compressIndex: true,
        compressNormals: true,
        compressUvs: false,
        compressPosition: false,
      }),
    );

    // Crossfade entre níveis de LOD: sem isso o refinamento "pipoca" na tela a
    // cada tile que chega, o que lê como baixa qualidade mesmo com muito detalhe.
    tiles.registerPlugin(new TilesFadePlugin({ fadeDuration: 260, fadeRootTiles: true }));

    tiles.setCamera(this.camera);
    tiles.setResolutionFromRenderer(this.camera, this.renderer);

    // Mais downloads e parses em paralelo: o gargalo percebido em voo é o tempo
    // até o tile detalhado aparecer, não a GPU.
    tiles.downloadQueue.maxJobs = 30;
    tiles.parseQueue.maxJobs = 6;

    tiles.addEventListener("load-tile-set", () => {
      this.rootLoaded = true;
    });
    tiles.addEventListener("load-model", (event: { scene?: Object3D }) => {
      if (event.scene) this.applyTextureQuality(event.scene);
      if (this.firstModelLoaded) return;
      this.firstModelLoaded = true;
      this.patch({ status: "ready", errorMessage: null });
    });
    tiles.addEventListener("load-error", (event: { error?: Error }) => {
      const message = String(event.error?.message ?? event.error ?? "");
      if (this.firstModelLoaded) return;
      this.patch({ status: "error", errorMessage: this.describeTileError(message) });
    });

    this.tiles = tiles;
    this.applyQuality(this.state.quality);
    this.orientTiles(this.state.lat, this.state.lon);
    this.scene.add(tiles.group);

    // Primeira visão = a mesma do atalho de bairro, para o usuário nunca cair no vazio.
    this.flyTo(this.state.lat, this.state.lon, this.snapAltitude, this.snapshot.placeName);

    window.setTimeout(() => {
      if (this.firstModelLoaded || this.disposed) return;
      this.patch({
        status: "error",
        errorMessage:
          "Nenhum tile carregou em 20 s. Verifique a conexão e se a Map Tiles API está ativa para esta chave.",
      });
    }, 20000);
  }

  private describeTileError(message: string): string {
    if (/400/.test(message)) {
      return "O Google recusou a chave (400). Gere uma chave nova no Google Cloud com a Map Tiles API ativa e atualize VITE_GOOGLE_MAP_TILES_API_KEY.";
    }
    if (/401|403|permission|denied|api|key/i.test(message)) {
      return `O Google recusou o acesso (403). Confira: Map Tiles API ativada, billing ativo e o domínio deste site liberado nas restrições da chave. Detalhe: ${message.slice(0, 140)}`;
    }
    return `Não foi possível carregar os tiles: ${message.slice(0, 160)}`;
  }

  /**
   * Filtragem anisotrópica nas texturas de cada tile que chega.
   *
   * Este mundo é visto quase sempre em ângulo rasante — voo oblíquo sobre a
   * cidade. É exatamente a situação em que a filtragem trilinear borra o chão a
   * partir do meio da tela. Anisotropia custa banda de textura, não geometria, e
   * é o ganho de nitidez mais barato disponível aqui.
   */
  private applyTextureQuality(scene: Object3D): void {
    if (this.maxAnisotropy <= 1) return;
    scene.traverse((object) => {
      const material = (object as Mesh).material as Material | Material[] | undefined;
      if (!material) return;
      for (const entry of Array.isArray(material) ? material : [material]) {
        const map = (entry as { map?: Texture | null }).map;
        if (!map || map.anisotropy === this.maxAnisotropy) continue;
        map.anisotropy = this.maxAnisotropy;
        map.needsUpdate = true;
      }
    });
  }

  /**
   * Gira o globo para que Y seja altitude, X norte e Z leste no ponto atual.
   *
   * Reimplementa o antigo `setLatLonToYUp` do 3d-tiles-renderer (hoje marcado
   * como deprecated e barulhento no console) porque recentramos o globo a cada
   * voo — chamar o método original encheria o console de warnings.
   */
  private orientTiles(lat: number, lon: number): void {
    if (!this.tiles) return;
    const { ellipsoid, group } = this.tiles;
    this._euler.set(Math.PI / 2, Math.PI / 2, 0);
    this._matrix.makeRotationFromEuler(this._euler);
    ellipsoid
      .getEastNorthUpFrame(lat * D2R, lon * D2R, 0, group.matrix)
      .multiply(this._matrix)
      .invert()
      .decompose(group.position, group.quaternion, group.scale);
    group.updateMatrixWorld(true);
  }

  private refreshAttribution(): void {
    if (!this.tiles) return;
    try {
      const list = this.tiles.getAttributions?.() ?? [];
      const extra = list
        .map((a: { value?: string }) => a.value)
        .filter(Boolean)
        .join(" · ");
      this.patch({ attribution: `Dados do mapa: © Google${extra ? ` · ${extra}` : ""}` });
    } catch {
      /* atribuição é cosmética — nunca derruba o frame */
    }
  }

  /** Aplica um preset: alvo de erro, orçamento de memória e resolução de render. */
  private applyQuality(level: QualityLevel): void {
    this.state.quality = level;

    if (this.tiles) {
      this.tiles.errorTarget = QUALITY_ERROR_TARGET[level];
      // O padrão da biblioteca é 400 MB. Em voo, cache curto significa descartar
      // tiles que serão revisitados em segundos — o mundo "desrefina" sozinho.
      const budget = resolveMemoryBudgetBytes(level);
      this.tiles.lruCache.maxBytesSize = budget;
      this.tiles.lruCache.minBytesSize = Math.round(budget * 0.75);
    }

    // Resolução também escala com o preset: em tela HiDPI é o fragmento, não a
    // geometria, que domina o frame quando a câmera está baixa.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY_PIXEL_RATIO[level]));

    this.patch({ quality: level });
  }

  // ==========================================================================
  // Geometria: lat/lon ↔ cena, terreno
  // ==========================================================================

  llToScene(lat: number, lon: number, height: number, target = new Vector3()): Vector3 {
    const ellipsoid = this.tiles?.ellipsoid;
    if (ellipsoid && this.tiles) {
      ellipsoid.getCartographicToPosition(lat * D2R, lon * D2R, height, this._ecef);
      this.tiles.group.updateMatrixWorld();
      return target.copy(this._ecef).applyMatrix4(this.tiles.group.matrixWorld);
    }
    // Fallback plano local enquanto os tiles não existem.
    const east = (lon - this.state.lon) * 111320 * Math.cos(this.state.lat * D2R);
    const north = (lat - this.state.lat) * 110540;
    return target.set(east, height - 1000, -north);
  }

  sceneToLatLon(position: Vector3): LatLon {
    return {
      lat: this.state.lat - position.z / 110540,
      lon: this.state.lon + position.x / (111320 * Math.cos(this.state.lat * D2R)),
    };
  }

  groundAt(x: number, z: number, fromY?: number): number | null {
    if (!this.tiles) return null;
    this.downRay.set(new Vector3(x, fromY ?? 60000, z), this.DOWN);
    const hits = this.downRay.intersectObject(this.tiles.group, true);
    return hits.length ? hits[0].point.y : null;
  }

  /** Amostra periódica do piso sob a câmera (raycast é caro para rodar todo frame). */
  private sampleGround(): void {
    if (!this.tiles) return;
    const y = this.groundAt(this.camera.position.x, this.camera.position.z, this.camera.position.y + 2400);
    if (y != null) {
      this.sampledGroundY = y;
      this.sampledGroundAt = performance.now();
    }
  }

  /**
   * Piso rígido — roda TODO frame, inclusive durante o voo cinematográfico.
   * Sem isso a câmera termina embaixo da terra ao mergulhar num imóvel.
   */
  private enforceGround(dt: number): void {
    if (this.state.mode === "interior") return;
    const p = this.camera.position;

    // Rede de segurança: NaN em qualquer eixo devolve a câmera para o céu.
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
      p.set(INITIAL_ALTITUDE * 0.65, this.groundY + INITIAL_ALTITUDE, INITIAL_ALTITUDE * 0.65);
      this.controls.target.set(0, this.groundY, 0);
      return;
    }

    // Antes do primeiro contato o terreno ainda não respondeu: usa o palpite.
    if (!this.firstSnapDone && p.y < this.groundY + MIN_FLIGHT_ALTITUDE_M) {
      p.y = this.groundY + INITIAL_ALTITUDE * 0.5;
      if (this.controls.target.y < this.groundY) this.controls.target.y = this.groundY;
    }

    if (this.sampledGroundY == null) return;
    if (performance.now() - this.sampledGroundAt > GROUND_SAMPLE_TTL_MS) return;

    // O piso de voo acompanha um terreno SUAVIZADO, não a amostra crua. O
    // raycast acerta telhados, então contra a amostra direta cada torre
    // sobrevoada empurraria a câmera 100 m para cima e a deixaria despencar no
    // vão seguinte — o voo viraria um solavanco atrás do outro.
    if (this.smoothedGroundY == null) this.smoothedGroundY = this.sampledGroundY;
    else {
      this.smoothedGroundY +=
        (this.sampledGroundY - this.smoothedGroundY) * Math.min(1, dt * 0.9);
    }

    const walking = this.state.mode === "walk";
    // Colisão com a geometria: instantânea, sem suavização, sempre ativa.
    const collisionY = this.sampledGroundY + (walking ? WALK_EYE_CLEARANCE_M : 3);
    // Piso de voo: só no ar. O modo rua é uma escolha explícita e rotulada.
    const flightFloorY = walking
      ? Number.NEGATIVE_INFINITY
      : this.smoothedGroundY + MIN_FLIGHT_ALTITUDE_M;

    const minY = Math.max(collisionY, flightFloorY);
    if (p.y >= minY) return;

    const delta = minY - p.y;
    p.y = minY;
    if (this.controls.target.y < minY - 1) this.controls.target.y += delta * 0.6;
    if (this.camTween) this.camTween.to.y = Math.max(this.camTween.to.y, minY);

    if (!walking) this.noticeFlightFloor();
  }

  /**
   * Avisa que o voo bateu no piso — mas só quando o usuário estava de fato
   * tentando descer. Sem essa checagem, o aviso dispararia no assentamento de
   * cada voo cinematográfico e viraria ruído.
   */
  private noticeFlightFloor(): void {
    const now = performance.now();
    const tryingToDescend =
      this.keys.KeyQ || this.keys.KeyC || now - this.descendIntentAt < 400;
    if (!tryingToDescend) return;
    if (now - this.floorNoticeAt < 10000) return;

    this.floorNoticeAt = now;
    this.toast(
      `Altura mínima de voo: ${MIN_FLIGHT_ALTITUDE_M} m acima do terreno — mais perto que isso a malha 3D do Google perde definição.`,
    );
  }

  /** Primeiro contato com o terreno: reposiciona a câmera na altura pedida. */
  private trySnapToGround(): void {
    if (!this.tiles || !this.rootLoaded || this.firstSnapDone) return;
    const y = this.groundAt(0, 0, 60000);
    if (y == null) return;
    this.groundY = y;
    this.firstSnapDone = true;
    this.controls.target.set(0, y + 3, 0);
    this.camera.position.set(this.snapAltitude * 0.65, y + this.snapAltitude, this.snapAltitude * 0.65);
  }

  // ==========================================================================
  // Navegação
  // ==========================================================================

  flyTo(lat: number, lon: number, altitude = 850, placeName?: string): void {
    if (!this.tiles) return;
    // Vale inclusive para o deep-link `?alt=`: nenhuma entrada externa pode
    // colocar a câmera abaixo do piso de voo.
    altitude = Math.max(altitude, MIN_FLIGHT_ALTITUDE_M);
    this.state.lat = lat;
    this.state.lon = lon;
    this.orientTiles(lat, lon);

    this.groundY = 900;
    this.firstSnapDone = false;
    this.snapAltitude = altitude;
    this.sampledGroundY = null;
    this.smoothedGroundY = null;
    this.controls.target.set(0, this.groundY, 0);
    this.camera.position.set(altitude * 0.65, Math.max(3400, this.groundY + altitude), altitude * 0.65);

    this.patch({ lat, lon, ...(placeName ? { placeName } : {}) });

    for (const layer of this.layers) layer.onRecenter();
    for (const handler of this.recenterHandlers) handler();

    if (this.weatherDebounce) window.clearTimeout(this.weatherDebounce);
    this.weatherDebounce = window.setTimeout(() => this.refreshWeather(), 2500);
  }

  tweenCamera(position: Vector3, target: Vector3, duration = 3.2, onDone?: () => void): void {
    const from = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    const mid = from.clone().lerp(position, 0.5);
    // Arco: sobe no meio do caminho para não atravessar prédios em linha reta.
    mid.y += Math.min(1400, from.distanceTo(position) * 0.28);
    this.camTween = {
      from,
      fromTarget,
      to: position.clone(),
      toTarget: target.clone(),
      mid,
      t: 0,
      duration,
      onDone,
    };
    this.controls.enabled = false;
  }

  cancelTween(): void {
    if (!this.camTween) return;
    this.camTween = null;
    if (this.state.mode !== "interior") this.controls.enabled = true;
  }

  private stepTween(dt: number): void {
    const tween = this.camTween;
    if (!tween) return;
    tween.t += dt / tween.duration;
    const raw = Math.min(1, tween.t);
    const k = raw * raw * (3 - 2 * raw); // smoothstep

    // Bézier quadrática from → mid → to.
    const a = this._tweenTmp.copy(tween.from).lerp(tween.mid, k);
    const b = tween.mid.clone().lerp(tween.to, k);
    this.camera.position.copy(a.lerp(b, k));
    this.controls.target.copy(tween.fromTarget).lerp(tween.toTarget, k);

    if (tween.t < 1) return;
    const onDone = tween.onDone;
    this.camTween = null;
    if (this.state.mode !== "interior") this.controls.enabled = true;
    onDone?.();
  }

  /**
   * Comando de movimento vindo de um controle de toque (item 88).
   *
   * Recebe as quatro direções já resolvidas — a matemática do joystick (zona
   * morta, saturação, curva, diagonal) vive em `@/lib/joystick`, que é testável
   * sem WebGL. Aqui só se escreve em `keys`.
   *
   * Chamar com tudo `false` (a soltura do dedo) desliga o sinalizador. Sem isso a
   * câmera continuaria andando depois de a pessoa tirar o dedo da tela.
   */
  setTouchMove(dir: { KeyW: boolean; KeyA: boolean; KeyS: boolean; KeyD: boolean }): void {
    this.keys.KeyW = dir.KeyW;
    this.keys.KeyA = dir.KeyA;
    this.keys.KeyS = dir.KeyS;
    this.keys.KeyD = dir.KeyD;
    this.touchMoveAtivo = dir.KeyW || dir.KeyA || dir.KeyS || dir.KeyD;
  }

  private moveWithKeyboard(dt: number): void {
    if (this.state.mode !== "fly" || this.camTween || this.state.freeFlight) return;
    const turbo = this.keys.ShiftLeft || this.keys.ShiftRight ? 5 : 1;
    const speed = this.state.speed * turbo;

    this.camera.getWorldDirection(this._forward);
    this._right.crossVectors(this._forward, this.camera.up).normalize();
    this._move.set(0, 0, 0);

    if (this.keys.KeyW) this._move.add(this._forward);
    if (this.keys.KeyS) this._move.sub(this._forward);
    if (this.keys.KeyD) this._move.add(this._right);
    if (this.keys.KeyA) this._move.sub(this._right);
    if (this.keys.KeyE || this.keys.Space) this._move.y += 1;
    if (this.keys.KeyQ) this._move.y -= 1;

    if (this._move.lengthSq() === 0) return;
    this._move.normalize().multiplyScalar(speed * dt);
    this.camera.position.add(this._move);
    this.controls.target.add(this._move);
  }

  /** Voo livre com mouse travado: velocidade cresce com a altitude. */
  private moveFreeFlight(dt: number): void {
    /* Mesma história do modo a pé: sem pointer lock (toque) o voo livre não
       andava. O joystick é a segunda entrada aceita. */
    if (!this.state.freeFlight || this.state.mode !== "fly") return;
    if (!this.pointerLock.isLocked && !this.touchMoveAtivo) return;
    const altitude = Math.max(
      2,
      this.sampledGroundY != null ? this.camera.position.y - this.sampledGroundY : 120,
    );
    // A curva foi recalibrada junto com o piso de voo: antes a câmera podia
    // chegar a poucos metros do chão, onde 0,85·altitude dava passos pequenos.
    // Com o piso em 140 m, aquele fator entregaria ~120 m/s como velocidade
    // MÍNIMA — um quarteirão por piscada.
    const base = Math.min(900, Math.max(12, altitude * 0.4));
    const speed = base * (this.keys.ShiftLeft || this.keys.ShiftRight ? 3.2 : 1) * dt;

    this.camera.getWorldDirection(this._forward);
    this._right.crossVectors(this._forward, this.camera.up).normalize();
    if (this.keys.KeyW) this.camera.position.addScaledVector(this._forward, speed);
    if (this.keys.KeyS) this.camera.position.addScaledVector(this._forward, -speed);
    if (this.keys.KeyD) this.camera.position.addScaledVector(this._right, speed);
    if (this.keys.KeyA) this.camera.position.addScaledVector(this._right, -speed);
    if (this.keys.Space) this.camera.position.y += speed;
    if (this.keys.KeyC) this.camera.position.y -= speed;
  }

  /** Modo rua: WASD colado no terreno real, altura de olho de pedestre. */
  private moveOnFoot(dt: number): void {
    if (this.state.mode !== "walk") return;
    /* `|| this.touchMoveAtivo`: pointer lock é a única forma de free-look no
       desktop, e por isso era o portão do movimento. Em toque ele não existe — e
       o modo rua ficava sem nenhuma forma de andar no celular (item 88). */
    if (this.pointerLock.isLocked || this.touchMoveAtivo) {
      const speed = this.keys.ShiftLeft || this.keys.ShiftRight ? 9.5 : 5.4;
      this.camera.getWorldDirection(this._forward);
      this._forward.y = 0;
      this._forward.normalize();
      this._right.crossVectors(this._forward, this.camera.up).normalize();

      let vx = 0;
      let vz = 0;
      if (this.keys.KeyW) {
        vx += this._forward.x;
        vz += this._forward.z;
      }
      if (this.keys.KeyS) {
        vx -= this._forward.x;
        vz -= this._forward.z;
      }
      if (this.keys.KeyD) {
        vx += this._right.x;
        vz += this._right.z;
      }
      if (this.keys.KeyA) {
        vx -= this._right.x;
        vz -= this._right.z;
      }

      const len = Math.hypot(vx, vz);
      if (len > 0) {
        this.camera.position.x += (vx / len) * speed * dt;
        this.camera.position.z += (vz / len) * speed * dt;
      }
    }

    const y = this.groundAt(this.camera.position.x, this.camera.position.z, this.camera.position.y + 160);
    if (y == null) return;
    const targetY = y + 1.75;
    this.camera.position.y += (targetY - this.camera.position.y) * Math.min(1, dt * 7);
  }

  // ==========================================================================
  // Céu e sol
  // ==========================================================================

  private applySky(): void {
    this.sun = computeSunPosition(
      this.state.hour,
      this.state.dayOfYear,
      this.state.lat,
      this.state.lon,
      this.sun.direction,
    );

    const uniforms = this.sky.material.uniforms;
    uniforms.sunPosition.value.copy(this.sun.direction).multiplyScalar(10000);

    const daylight = MathUtils.smoothstep(this.sun.elevation, -0.09, 0.35);
    const cloud = this.state.cloudCover / 100;

    uniforms.turbidity.value = 5 + cloud * 11;
    uniforms.rayleigh.value = 1.6 + cloud * 1.2;

    this.renderer.toneMappingExposure = this.state.exposure * (0.22 + 0.85 * daylight) * (1 - cloud * 0.28);

    const fog = this.scene.fog as FogExp2;
    fog.density = BASE_FOG_DENSITY * (1 + cloud * 2.4) * (this.state.mode === "interior" ? 0.35 : 1);
    fog.color.setHSL(0.58, 0.28 * (1 - cloud * 0.5), 0.1 + 0.72 * daylight * (1 - cloud * 0.25));
  }

  private async refreshWeather(): Promise<void> {
    const weather = await fetchWeather(this.state.lat, this.state.lon);
    if (this.disposed || !weather) return;
    this.state.cloudCover = weather.cloudCover;
    this.state.precipitation = weather.precipitation;
    this.patch({ weather });
  }

  // ==========================================================================
  // Entrada do usuário
  // ==========================================================================

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (target?.isContentEditable) return;

    if (e.code === "Space") e.preventDefault();
    this.keys[e.code] = true;

    if (e.code === "KeyR") this.toggleWalkMode();
    if (e.code === "KeyF") this.toggleFreeFlight();
    if (e.code === "KeyE" && this.state.mode === "interior") this.interior.toggleNearestDoor();
    if (e.code === "KeyT" && this.state.mode === "interior") this.toggleDollhouse();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private onResize = (): void => this.resize();

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    if (this.snapshot.tourActive) this.stopTour();

    /* Item 88: no modo rua e no voo livre a câmera só girava com o mouse travado,
       que não existe em toque — no celular a pessoa andava sempre na mesma
       direção. Arrastar o dedo na tela passa a girar a vista, como no Street
       View. Só para toque: o mouse continua travando o ponteiro. */
    if (
      e.pointerType !== "mouse" &&
      !this.olharToque &&
      usaOlharPorToque({
        mode: this.state.mode,
        freeFlight: this.state.freeFlight,
        pointerLocked: this.pointerLock.isLocked,
      })
    ) {
      this.olharToque = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        /* Sem captura o gesto ainda funciona enquanto o dedo estiver no canvas. */
      }
    }
  };

  private onTouchLookMove = (e: PointerEvent): void => {
    const gesto = this.olharToque;
    if (!gesto || gesto.id !== e.pointerId) return;
    const dx = e.clientX - gesto.x;
    const dy = e.clientY - gesto.y;
    gesto.x = e.clientX;
    gesto.y = e.clientY;
    /* O modo pode mudar no meio do arrasto (botão "Voar" tocado com outro dedo). */
    if (
      !usaOlharPorToque({
        mode: this.state.mode,
        freeFlight: this.state.freeFlight,
        pointerLocked: this.pointerLock.isLocked,
      })
    ) {
      return;
    }
    this._eulerOlhar.setFromQuaternion(this.camera.quaternion, "YXZ");
    const olhar = aplicarOlharPorToque({ yaw: this._eulerOlhar.y, pitch: this._eulerOlhar.x }, dx, dy);
    this._eulerOlhar.set(olhar.pitch, olhar.yaw, 0, "YXZ");
    this.camera.quaternion.setFromEuler(this._eulerOlhar);
  };

  private onTouchLookEnd = (e: PointerEvent): void => {
    if (this.olharToque?.id === e.pointerId) this.olharToque = null;
  };

  /**
   * Pode pedir o ponteiro travado?
   *
   * `PointerLockControls.lock()` chama `requestPointerLock` sem checar se ele
   * existe. No iPhone não existe: o toque no modo rua lançava erro dentro do
   * handler de clique. Com dedo como ponteiro principal, o giro é pelo arrasto.
   */
  private podeTravar(): boolean {
    const ponteiroGrosso =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    return podeTravarPonteiro({
      ponteiroGrosso,
      suportaTravamento: typeof this.renderer.domElement.requestPointerLock === "function",
    });
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (this.state.mode !== "fly" || this.state.freeFlight) return;
    // Arrastar é órbita, não clique.
    if (Math.abs(e.clientX - this.pointerDownX) > 5 || Math.abs(e.clientY - this.pointerDownY) > 5) return;

    const raycaster = this.raycasterFromEvent(e);
    // Prioridade: modo rota consome o clique antes dos pins.
    for (const layer of [this.route, this.pins]) {
      if (layer.pick(raycaster)) return;
    }
  };

  private onDoubleClick = (e: MouseEvent): void => {
    if (!this.tiles || this.state.mode !== "fly") return;
    const raycaster = this.raycasterFromEvent(e);
    const hits = raycaster.intersectObject(this.tiles.group, true);
    if (hits.length) this.controls.target.copy(hits[0].point);
  };

  /** Free-look estilo jogo: mover o mouse sem botão gira a câmera. */
  private onPointerMove = (e: PointerEvent): void => {
    if (this.state.freeFlight || this.state.mode !== "fly") return;
    if (this.camTween || e.buttons !== 0) return;
    if (e.target !== this.renderer.domElement) return;

    const mx = e.movementX || 0;
    const my = e.movementY || 0;
    if (!mx && !my) return;

    const distance = Math.max(4, this.camera.position.distanceTo(this.controls.target));
    this._lookDir.subVectors(this.controls.target, this.camera.position);
    this._spherical.setFromVector3(this._lookDir);
    this._spherical.theta -= mx * 0.0021;
    this._spherical.phi = MathUtils.clamp(this._spherical.phi + my * 0.0021, 0.03, Math.PI - 0.03);
    this._spherical.radius = distance;
    this.controls.target.copy(this.camera.position).add(this._lookDir.setFromSpherical(this._spherical));
  };

  /** Roda para dentro = tentativa de aproximar; alimenta o aviso do piso. */
  private onWheel = (e: WheelEvent): void => {
    if (e.deltaY < 0) this.descendIntentAt = performance.now();
  };

  private onCanvasClick = (): void => {
    const needsLock =
      this.state.mode === "interior" || this.state.mode === "walk" || this.state.freeFlight;
    if (needsLock && !this.pointerLock.isLocked && this.podeTravar()) this.pointerLock.lock();
  };

  private onPointerLockExit = (): void => {
    // Esc no voo livre devolve a órbita; nos outros modos o clique religa o lock.
    if (this.state.freeFlight) this.setFreeFlight(false);
  };

  private raycasterFromEvent(e: MouseEvent): Raycaster {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new Raycaster();
    raycaster.setFromCamera(this._pointer, this.camera);
    return raycaster;
  }

  private bindEvents(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("resize", this.onResize);
    window.addEventListener("pointermove", this.onPointerMove);

    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("dblclick", this.onDoubleClick);
    canvas.addEventListener("click", this.onCanvasClick);
    canvas.addEventListener("wheel", this.onWheel, { passive: true });
    canvas.addEventListener("pointermove", this.onTouchLookMove);
    canvas.addEventListener("pointerup", this.onTouchLookEnd);
    canvas.addEventListener("pointercancel", this.onTouchLookEnd);
    /* Explícito, e não herdado do OrbitControls: sem `touch-action: none` o
       navegador trata o arrasto como rolagem/zoom da página e o olhar por toque
       recebe o gesto pela metade. */
    canvas.style.touchAction = "none";
    this.pointerLock.addEventListener("unlock", this.onPointerLockExit);
  }

  private unbindEvents(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointerMove);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("dblclick", this.onDoubleClick);
    canvas.removeEventListener("click", this.onCanvasClick);
    canvas.removeEventListener("wheel", this.onWheel);
    canvas.removeEventListener("pointermove", this.onTouchLookMove);
    canvas.removeEventListener("pointerup", this.onTouchLookEnd);
    canvas.removeEventListener("pointercancel", this.onTouchLookEnd);
    this.pointerLock.removeEventListener("unlock", this.onPointerLockExit);
  }

  resize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.tiles?.setResolutionFromRenderer(this.camera, this.renderer);
  }

  // ==========================================================================
  // Loop
  // ==========================================================================

  private tick(): void {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this.frameCount++;
    this.frameTime += dt;
    this.groundAccumulator += dt;

    this.moveWithKeyboard(dt);
    this.moveFreeFlight(dt);
    this.moveOnFoot(dt);
    this.stepTween(dt);

    // Só nos modos em que a órbita manda. Nos modos com pointer lock a câmera é
    // posicionada à mão e deixar o OrbitControls rodando disputa o controle.
    if (this.controls.enabled) this.controls.update();

    if (this.groundAccumulator > 0.22) {
      this.groundAccumulator = 0;
      this.trySnapToGround();
      if (this.state.mode !== "interior") this.sampleGround();
    }
    this.enforceGround(dt);

    this.camera.updateMatrixWorld();

    if (this.tiles) {
      this.tiles.setCamera(this.camera);
      this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
      this.tiles.update();
    }

    this.applySky();
    for (const layer of this.layers) layer.update(dt, elapsed);
    this.autoAdjustQuality(dt);

    if (this.frameTime >= 0.5) {
      this.currentFps = this.frameCount / this.frameTime;
      this.frameCount = 0;
      this.frameTime = 0;
      this.publishHudMetrics();
    }

    this.renderer.render(this.scene, this.camera);
  }

  private publishHudMetrics(): void {
    this.camera.getWorldDirection(this._lookDir);
    const heading = (Math.atan2(this._lookDir.x, -this._lookDir.z) * 180) / Math.PI;
    this.patch({
      fps: Math.round(this.currentFps),
      altitude: Math.max(
        0,
        Math.round(
          this.camera.position.y - (this.smoothedGroundY ?? this.sampledGroundY ?? this.groundY),
        ),
      ),
      heading: (heading + 360) % 360,
    });
  }

  /**
   * Ajuste automático de qualidade — nos dois sentidos.
   *
   * A versão anterior só sabia descer: uma queda de FPS durante a carga inicial
   * (quando ela é inevitável, com tiles chegando e sendo parseados) rebaixava o
   * mundo para "Básica" e ele ficava lá para sempre, mesmo rodando a 60 fps.
   * Agora a degradação espera o mundo assentar e é revertida quando sobra folga.
   */
  private autoAdjustQuality(dt: number): void {
    if (!this.state.autoQuality || !this.tiles) return;
    // FPS durante a carga inicial é ruído, não sinal.
    if (!this.firstModelLoaded || this.clock.elapsedTime < 8) return;

    if (this.currentFps < 38) {
      this.lowFpsTime += dt;
      this.highFpsTime = 0;
    } else if (this.currentFps > 55) {
      this.highFpsTime += dt;
      this.lowFpsTime = 0;
    } else {
      this.lowFpsTime = Math.max(0, this.lowFpsTime - dt);
      this.highFpsTime = Math.max(0, this.highFpsTime - dt);
    }

    const current = QUALITY_ORDER.indexOf(this.state.quality);
    const ceiling = QUALITY_ORDER.indexOf(this.state.qualityCeiling);

    if (this.lowFpsTime > 4 && current < QUALITY_ORDER.length - 1) {
      this.lowFpsTime = 0;
      this.restoreThreshold = Math.min(120, this.restoreThreshold * 2);
      const next = QUALITY_ORDER[current + 1];
      this.applyQuality(next);
      this.toast(`Qualidade reduzida para "${QUALITY_LABEL[next]}" para manter a fluidez`);
      return;
    }

    // A volta é silenciosa: o painel já mostra qual nível está em vigor e para
    // onde ele retorna. Avisar nas duas direções vira poluição durante o voo.
    if (this.highFpsTime > this.restoreThreshold && current > ceiling) {
      this.highFpsTime = 0;
      this.applyQuality(QUALITY_ORDER[current - 1]);
    }
  }

  // ==========================================================================
  // API pública consumida pelo React
  // ==========================================================================

  setProperties(properties: WorldProperty[]): void {
    this.properties = properties;
    this.pins.setProperties(properties);
  }

  getProperties(): WorldProperty[] {
    return this.properties;
  }

  getProperty(id: string): WorldProperty | undefined {
    return this.properties.find((p) => p.id === id);
  }

  private selectProperty(property: WorldProperty | null): void {
    // O pin selecionado ganha facho, anel pulsante e etiqueta com nome — por
    // isso a camada 3D precisa da seleção, não só o React.
    this.pins.setSelected(property?.id ?? null);
    this.patch({ selectedPropertyId: property?.id ?? null });
  }

  /** Abre a ficha e voa até o imóvel. */
  openProperty(id: string, { fly = true } = {}): void {
    const property = this.getProperty(id);
    if (!property) return;
    this.selectProperty(property);
    if (fly) this.flyToProperty(property);
  }

  closeProperty(): void {
    this.selectProperty(null);
  }

  flyToProperty(property: WorldProperty, attempt = 0): void {
    const near =
      Math.abs(property.lat - this.state.lat) < 0.05 && Math.abs(property.lon - this.state.lon) < 0.05;
    if (!near) {
      this.flyTo(property.lat, property.lon, 700, property.name);
      window.setTimeout(() => this.flyToProperty(property, 0), 1600);
      return;
    }

    const pin = this.pins.getPin(property.id);
    if (!pin) return;
    if (!pin.grounded) this.pins.placePin(pin);

    // O terreno daquele ponto pode não ter carregado ainda: esperar evita que a
    // câmera pare dentro do morro.
    if (!pin.grounded) {
      if (attempt < 24) {
        if (attempt === 0) this.toast("Posicionando sobre o terreno real…");
        window.setTimeout(() => this.flyToProperty(property, attempt + 1), 420);
        return;
      }
      // Sem cota medida a posição do pin não existe. Voar para ela levaria a
      // câmera para a origem da cena, embaixo do terreno.
      this.toast(`Não consegui posicionar ${property.name} sobre o terreno real`);
      return;
    }

    const base = pin.position.clone();
    const target = base.clone();
    target.y += 40;

    const azimuth = Math.random() * Math.PI * 2;
    const position = base
      .clone()
      .add(new Vector3(Math.sin(azimuth) * 150, MIN_FLIGHT_ALTITUDE_M, Math.cos(azimuth) * 150));

    // O terreno a 150 m do pin pode ser mais alto que o do pin: o piso vale
    // sobre o ponto onde a câmera realmente vai parar.
    const groundAtPos = this.groundAt(position.x, position.z, base.y + 900);
    position.y = Math.max(position.y, (groundAtPos ?? base.y) + MIN_FLIGHT_ALTITUDE_M);

    // Protege também o meio do arco, onde a câmera mergulhava no relevo.
    const mid = base.clone().lerp(position, 0.5);
    const groundAtMid = this.groundAt(mid.x, mid.z, base.y + 900);
    if (groundAtMid != null) position.y = Math.max(position.y, groundAtMid + 55);

    this.tweenCamera(position, target, 3.4, () => {
      this.pins.placePin(pin);
      const ground = this.groundAt(this.camera.position.x, this.camera.position.z, this.camera.position.y + 1500);
      if (ground != null && this.camera.position.y < ground + 6) {
        const delta = ground + 6 - this.camera.position.y;
        this.camera.position.y += delta;
        this.controls.target.y += Math.max(0, delta - 25);
      }
      if (pin.grounded && this.controls.target.y < pin.position.y + 8) {
        this.controls.target.y = pin.position.y + 8;
      }
      this.toast(`${property.name} — arraste para orbitar o empreendimento`);
    });

    this.patch({ placeName: property.name, lat: property.lat, lon: property.lon });
  }

  setHour(hour: number): void {
    this.state.hour = hour;
    this.patch({ hour });
  }

  setDayOfYear(day: number): void {
    this.state.dayOfYear = day;
    this.patch({ dayOfYear: day });
  }

  setExposure(exposure: number): void {
    this.state.exposure = exposure;
    this.patch({ exposure });
  }

  setSpeed(speed: number): void {
    this.state.speed = speed;
    this.patch({ speed });
  }

  /**
   * Escolha do usuário. Vira o TETO do ajuste automático em vez de desligá-lo:
   * sob carga o mundo ainda pode ceder um nível, mas volta sozinho para o que
   * foi pedido assim que houver folga.
   */
  setQuality(quality: QualityLevel): void {
    this.state.qualityCeiling = quality;
    this.lowFpsTime = 0;
    this.highFpsTime = 0;
    this.restoreThreshold = 8; // escolha nova, histórico zerado
    this.applyQuality(quality);
    this.patch({ qualityCeiling: quality });
  }

  // ---- modos ----

  toggleWalkMode(): void {
    if (this.state.mode === "interior") return;
    if (this.state.mode === "walk") {
      this.exitWalkMode();
      return;
    }

    const ground = this.groundAt(this.camera.position.x, this.camera.position.z, this.camera.position.y + 3000);
    if (ground == null) {
      this.toast("Aguarde o terreno carregar para andar na rua");
      return;
    }

    this.setFreeFlight(false);
    this.state.mode = "walk";
    this.controls.enabled = false;
    this.cancelTween();
    this.camera.position.y = ground + 1.75;
    this.cityLife.ensureRoadsLoaded();
    this.patch({ mode: "walk" });
    this.toast(
      this.podeTravar()
        ? "Modo rua — clique para travar o mouse · WASD anda · Shift corre · R volta a voar"
        : "Modo rua — arraste a tela para olhar · o joystick anda",
    );
  }

  exitWalkMode(): void {
    if (this.state.mode !== "walk") return;
    this.state.mode = "fly";
    if (this.pointerLock.isLocked) this.pointerLock.unlock();
    this.camera.getWorldDirection(this._lookDir);
    this.controls.target.copy(this.camera.position).addScaledVector(this._lookDir, 40);
    this.controls.enabled = true;
    this.patch({ mode: "fly" });
  }

  toggleFreeFlight(): void {
    this.setFreeFlight(!this.state.freeFlight);
  }

  setFreeFlight(active: boolean): void {
    if (this.state.mode !== "fly") return;
    if (this.state.freeFlight === active) return;

    this.state.freeFlight = active;
    if (active) {
      this.cancelTween();
      this.controls.enabled = false;
      if (this.podeTravar()) {
        this.pointerLock.lock();
        this.toast("Voo livre — WASD voa · Espaço sobe · C desce · Shift acelera · F ou Esc sai");
      } else {
        this.toast("Voo livre — arraste a tela para olhar · o joystick voa");
      }
    } else {
      if (this.pointerLock.isLocked) this.pointerLock.unlock();
      this.camera.getWorldDirection(this._lookDir);
      this.controls.target.copy(this.camera.position).addScaledVector(this._lookDir, 300);
      this.controls.enabled = true;
    }
    this.patch({ freeFlight: active });
  }

  // ---- interior ----

  enterInterior(id: string, attempt = 0): void {
    const property = this.getProperty(id);
    if (!property) return;

    const pin = this.pins.getPin(id);
    if (!pin) {
      this.toast("Aguarde o mapa carregar…");
      return;
    }
    if (!pin.grounded) this.pins.placePin(pin);
    if (!pin.grounded) {
      // Sem terreno real não dá para saber a cota da laje: o apartamento
      // apareceria enterrado ou flutuando.
      if (attempt === 0) this.toast("Aguardando o terreno real para posicionar o imóvel…");
      if (attempt < 12) {
        window.setTimeout(() => this.enterInterior(id, attempt + 1), 600);
        return;
      }
      this.toast(`Não consegui posicionar ${property.name} sobre o terreno real`);
      return;
    }

    this.setFreeFlight(false);
    this.stopTour();
    this.interior.enter(property, pin.position);
  }

  exitInterior(): void {
    this.interior.exit();
  }

  toggleFurniture(): void {
    this.interior.toggleFurniture();
  }

  toggleDollhouse(): void {
    this.interior.toggleDollhouse();
  }

  // ---- camadas de dados ----

  togglePoi(): void {
    this.poi.toggle();
  }

  togglePoiCategory(category: PoiCategory): void {
    this.poi.toggleCategory(category);
  }

  toggleRouteMode(): void {
    this.route.toggle();
  }

  clearRoute(): void {
    this.route.clear();
  }

  toggleCityLife(): void {
    this.cityLife.toggle();
  }

  toggleTraffic(): void {
    this.traffic.toggle();
  }

  showConstruction(id: string): void {
    const property = this.getProperty(id);
    if (!property) return;
    const pin = this.pins.getPin(id);
    if (!pin?.grounded) {
      this.toast("Aguarde o terreno carregar para simular a obra");
      return;
    }
    this.construction.toggle(property, pin.position);
  }

  setConstructionPhase(phase: number): void {
    this.construction.setPhase(phase);
  }

  // ---- tour ----

  startTour(): void {
    if (!this.properties.length) {
      this.toast("Nenhum imóvel com coordenada nesta seleção");
      return;
    }
    this.tourIndex = 0;
    this.patch({ tourActive: true });
    this.toast("Tour Mafuz — clique no mapa ou em Tour para parar");
    this.tourStep();
  }

  stopTour(): void {
    if (!this.snapshot.tourActive) return;
    if (this.tourTimer) window.clearTimeout(this.tourTimer);
    this.tourTimer = null;
    this.cancelTween();
    this.patch({ tourActive: false });
    this.toast("Tour encerrado");
  }

  private tourStep(): void {
    if (!this.snapshot.tourActive) return;
    const property = this.properties[this.tourIndex % this.properties.length];
    this.tourIndex++;
    this.selectProperty(property);
    this.flyToProperty(property);
    this.tourTimer = window.setTimeout(() => this.tourStep(), 9000);
  }

  // ---- utilidades ----

  /** PNG do frame atual — o corretor manda direto para o cliente. */
  takeScreenshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/png");
  }

  /** Link que reabre exatamente esta vista. */
  buildShareUrl(): string {
    const params = new URLSearchParams({
      lat: this.state.lat.toFixed(5),
      lon: this.state.lon.toFixed(5),
      hora: this.state.hour.toFixed(2),
      nome: this.snapshot.placeName,
    });
    if (this.snapshot.selectedPropertyId) params.set("imovel", this.snapshot.selectedPropertyId);
    return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
  }

  /** Posição atual em lat/lon — usada pelo Street View sincronizado. */
  getCameraLocation(): { lat: number; lon: number; heading: number } {
    const ll = this.sceneToLatLon(this.camera.position);
    this.camera.getWorldDirection(this._lookDir);
    const heading = (Math.atan2(this._lookDir.x, -this._lookDir.z) * 180) / Math.PI;
    return { ...ll, heading: (heading + 360) % 360 };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.renderer.setAnimationLoop(null);
    if (this.tourTimer) window.clearTimeout(this.tourTimer);
    if (this.weatherTimer) window.clearInterval(this.weatherTimer);
    if (this.weatherDebounce) window.clearTimeout(this.weatherDebounce);
    if (this.attributionTimer) window.clearInterval(this.attributionTimer);

    this.unbindEvents();
    for (const layer of this.layers) layer.dispose();
    this.controls.dispose();

    if (this.tiles) {
      this.scene.remove(this.tiles.group);
      this.tiles.dispose();
      this.tiles = null;
    }

    this.scene.environment?.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.events.clear();
  }
}
