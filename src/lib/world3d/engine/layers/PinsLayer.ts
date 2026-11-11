/**
 * Pins dos imóveis MAFUZ ancorados no terreno real.
 *
 * Três decisões governam esta camada:
 *
 * 1. **Fidelidade acima de cobertura.** Um pin só aparece depois que o raycast
 *    encontra o terreno naquele ponto exato. Enquanto a cota real é desconhecida
 *    ele fica invisível — um marcador na altura errada é lido pelo usuário como
 *    "o imóvel é ali", e errar isso é pior do que não mostrar.
 *
 * 2. **Marcadores são objetos do mundo, não HUD.** `depthTest` ligado: o relevo
 *    e os prédios ocultam o que está atrás. É isso que faz o pin parecer cravado
 *    no lote em vez de colado na tela.
 *
 * 3. **A tela tem orçamento.** Com centenas de imóveis no enquadramento, o que
 *    resolve legibilidade não é encolher etiqueta, é decidir quais desenhar:
 *    marcador para todos os que couberem no alcance, etiqueta só para os mais
 *    próximos que não colidem em espaço de tela.
 *
 * Custo: dois `InstancedMesh` (2 draw calls para N imóveis) e um pool pequeno de
 * sprites reaproveitados. A versão anterior criava uma textura de 512×132 por
 * imóvel — com 800 imóveis isso é ~220 MB de VRAM só em etiquetas.
 */

import {
  AdditiveBlending,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  OctahedronGeometry,
  Quaternion,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";

import { WORLD_GOLD, WORLD_GOLD_HEX } from "../../config";
import type { WorldProperty } from "../../types";
import { WorldLayer, type WorldContext } from "../types";

export interface PropertyPin {
  property: WorldProperty;
  /** Posição na cena. Só é confiável quando `grounded` é `true`. */
  position: Vector3;
  grounded: boolean;
  /** Índice da instância nos `InstancedMesh` — estável durante a vida do pin. */
  index: number;
  /** Tentativas de aterrissagem já feitas (alimenta o backoff). */
  attempts: number;
  /** Momento (performance.now) a partir do qual vale tentar de novo. */
  nextTry: number;
  /** Quando a cota atual foi medida — dispara o refinamento de perto. */
  placedAt: number;
}

/** Além disto o pin some por completo. */
const MAX_DISTANCE = 6000;
/** Além disto sobra só o marcador, sem etiqueta. */
const LABEL_DISTANCE = 2200;
/** Teto de etiquetas simultâneas — acima disso a tela vira ruído. */
const MAX_LABELS = 22;
const LABEL_REFRESH_MS = 160;

// Tamanhos em PIXELS DE TELA: os marcadores mantêm o mesmo tamanho aparente a
// qualquer altitude, como num mapa. O tamanho em unidades de mundo é derivado da
// distância a cada frame.
const GEM_PX = 7;
const RING_PX = 15;
const LABEL_W_PX = 104;
const LABEL_H_PX = 26;
const SELECTED_W_PX = 208;
const SELECTED_H_PX = 34;
/** Folga entre etiquetas no teste de colisão em tela. */
const LABEL_PADDING_PX = 5;
/** Supersampling do canvas da etiqueta — sem isso o texto sai borrado. */
const LABEL_SS = 3;

/** Quantos pins tentam encostar no terreno por frame. */
const PLACEMENT_BUDGET = 8;
const PLACEMENT_MAX_BACKOFF_MS = 8000;
/**
 * De longe o Google só entrega tiles grosseiros, então a primeira cota medida é
 * aproximada. Pins que ficaram perto da câmera são remedidos periodicamente para
 * acompanhar o refinamento da malha — sem isso o pin fica enterrado ou boiando
 * quando o usuário desce até a rua.
 */
const REGROUND_DISTANCE = 1500;
const REGROUND_INTERVAL_MS = 4000;

interface LabelSlot {
  sprite: Sprite;
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
  /** Imóvel desenhado no canvas agora — evita redesenhar todo frame. */
  drawnFor: string | null;
  pin: PropertyPin | null;
}

interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "R$ 3,9 mi" · "R$ 630 mil" — o nome completo fica para o card. */
const shortPrice = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return "Sob consulta";
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `R$ ${millions.toFixed(millions >= 10 ? 0 : 1).replace(".", ",")} mi`;
  }
  if (value >= 1_000) return `R$ ${Math.round(value / 1_000)} mil`;
  return `R$ ${Math.round(value)}`;
};

const roundedRect = (
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

export class PinsLayer extends WorldLayer {
  private readonly root = new Group();
  private pins: PropertyPin[] = [];
  private readonly byId = new Map<string, PropertyPin>();

  private gems: InstancedMesh | null = null;
  private rings: InstancedMesh | null = null;
  /** Espelha a visibilidade de cada instância — instância oculta não é clicável. */
  private visible: boolean[] = [];

  private readonly labelSlots: LabelSlot[] = [];
  private selectedLabel: LabelSlot | null = null;
  private readonly highlight = new Group();
  private highlightRing: Mesh | null = null;
  private highlightBeam: Mesh | null = null;

  private selectedId: string | null = null;
  private placementCursor = 0;
  private lastLabelRefresh = 0;

  private readonly gemGeometry = new OctahedronGeometry(1);
  private readonly ringGeometry: RingGeometry;
  private readonly gemMaterial = new MeshPhysicalMaterial({
    color: WORLD_GOLD_HEX,
    metalness: 0.85,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    emissive: WORLD_GOLD_HEX,
    emissiveIntensity: 0.55,
  });
  private readonly ringMaterial = new MeshBasicMaterial({
    color: WORLD_GOLD_HEX,
    transparent: true,
    opacity: 0.42,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

  private readonly _matrix = new Matrix4();
  private readonly _quaternion = new Quaternion();
  private readonly _scale = new Vector3();
  private readonly _position = new Vector3();
  private readonly _projected = new Vector3();
  private readonly _hidden = new Matrix4().makeScale(0, 0, 0);

  constructor(
    ctx: WorldContext,
    private readonly onSelect: (property: WorldProperty) => void,
  ) {
    super(ctx);
    // O anel é achatado na própria geometria para que a matriz de instância
    // precise carregar só posição e escala.
    this.ringGeometry = new RingGeometry(0.78, 1, 32);
    this.ringGeometry.rotateX(-Math.PI / 2);

    this.root.add(this.highlight);
    this.ctx.scene.add(this.root);
    this.buildHighlight();
  }

  // ==========================================================================
  // Catálogo
  // ==========================================================================

  setProperties(properties: WorldProperty[]): void {
    this.disposeInstances();
    this.pins = [];
    this.byId.clear();

    properties.forEach((property, index) => {
      const pin: PropertyPin = {
        property,
        position: new Vector3(),
        grounded: false,
        index,
        attempts: 0,
        nextTry: 0,
        placedAt: 0,
      };
      this.pins.push(pin);
      this.byId.set(property.id, pin);
    });

    this.visible = new Array(this.pins.length).fill(false);
    if (!this.pins.length) return;

    this.gems = new InstancedMesh(this.gemGeometry, this.gemMaterial, this.pins.length);
    this.rings = new InstancedMesh(this.ringGeometry, this.ringMaterial, this.pins.length);
    for (const mesh of [this.gems, this.rings]) {
      // A nuvem de pins cobre a cidade inteira: o culling por bounding sphere do
      // conjunto não ajuda e ainda precisaria ser recalculado a cada realocação.
      mesh.frustumCulled = false;
      for (let i = 0; i < this.pins.length; i++) mesh.setMatrixAt(i, this._hidden);
      this.root.add(mesh);
    }
    this.rings.renderOrder = 1;
  }

  getPin(id: string): PropertyPin | undefined {
    return this.byId.get(id);
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
  }

  // ==========================================================================
  // Aterrissagem no terreno
  // ==========================================================================

  /**
   * Encosta o pin no terreno real. O raio parte da própria cota elipsoidal do
   * ponto (não de uma altura global) porque a região tem 600 m de desnível — um
   * raio que começa abaixo do morro simplesmente não acerta nada.
   */
  placePin(pin: PropertyPin): void {
    const { property } = pin;
    this.ctx.llToScene(property.lat, property.lon, 1500, this._position);
    const groundY = this.ctx.groundAt(this._position.x, this._position.z, this._position.y + 1500);

    if (groundY == null) {
      pin.attempts++;
      // Backoff: tiles chegam por streaming, então insistir a cada frame só
      // queima raycast. Continua tentando, cada vez mais espaçado.
      pin.nextTry =
        performance.now() + Math.min(PLACEMENT_MAX_BACKOFF_MS, 400 * pin.attempts);
      pin.grounded = false;
      return;
    }

    pin.position.set(this._position.x, groundY, this._position.z);
    pin.grounded = true;
    pin.attempts = 0;
    pin.placedAt = performance.now();
  }

  /** Processa uma fatia da fila de aterrissagem — custo por frame limitado. */
  private processPlacementQueue(): void {
    if (!this.pins.length) return;

    const now = performance.now();
    const camera = this.ctx.camera;
    let budget = PLACEMENT_BUDGET;
    let scanned = 0;

    while (budget > 0 && scanned < this.pins.length) {
      const pin = this.pins[this.placementCursor];
      this.placementCursor = (this.placementCursor + 1) % this.pins.length;
      scanned++;

      if (!pin.grounded && now < pin.nextTry) continue;

      // Pins fora do alcance visual não valem raycast: se nunca chegarem perto,
      // nunca serão desenhados de qualquer forma.
      this.ctx.llToScene(pin.property.lat, pin.property.lon, 1500, this._position);
      const distance = this._position.distanceTo(camera.position);
      if (distance > MAX_DISTANCE * 1.25) {
        pin.nextTry = now + 2000;
        continue;
      }

      if (pin.grounded) {
        const stale = now - pin.placedAt > REGROUND_INTERVAL_MS;
        if (!stale || distance > REGROUND_DISTANCE) continue;
      }

      this.placePin(pin);
      budget--;
    }
  }

  override onRecenter(): void {
    // O globo mudou de origem: toda posição em coordenadas de cena caducou.
    for (const pin of this.pins) {
      pin.grounded = false;
      pin.attempts = 0;
      pin.nextTry = 0;
      pin.placedAt = 0;
    }
    this.placementCursor = 0;
    this.releaseAllLabels();
  }

  // ==========================================================================
  // Frame
  // ==========================================================================

  override update(_dt: number, elapsed: number): void {
    const interior = this.ctx.state.mode === "interior";
    this.root.visible = !interior;
    if (interior || !this.gems || !this.rings) return;

    this.processPlacementQueue();

    const camera = this.ctx.camera;
    const viewportHeight = this.ctx.renderer.domElement.clientHeight || 1;
    // Metros por pixel de tela a 1 m da câmera — multiplicado pela distância,
    // dá o tamanho em mundo que resulta num tamanho fixo em tela.
    const metersPerPixelAt1m = (2 * Math.tan((camera.fov * Math.PI) / 360)) / viewportHeight;

    this._quaternion.identity();

    for (let i = 0; i < this.pins.length; i++) {
      const pin = this.pins[i];
      if (!pin.grounded) {
        this.hideInstance(i);
        continue;
      }

      const distance = camera.position.distanceTo(pin.position);
      if (distance > MAX_DISTANCE) {
        this.hideInstance(i);
        continue;
      }

      const metersPerPixel = distance * metersPerPixelAt1m;
      const gemSize = GEM_PX * metersPerPixel;

      // Gema flutuando logo acima do anel, ambos com tamanho constante em tela.
      this._position.copy(pin.position);
      this._position.y += gemSize * 2.2;
      this._scale.setScalar(gemSize);
      this._matrix.compose(this._position, this._quaternion, this._scale);
      this.gems.setMatrixAt(i, this._matrix);

      this._position.copy(pin.position);
      this._position.y += gemSize * 0.25; // evita z-fighting com o terreno
      this._scale.setScalar(RING_PX * metersPerPixel);
      this._matrix.compose(this._position, this._quaternion, this._scale);
      this.rings.setMatrixAt(i, this._matrix);

      this.visible[i] = true;
    }

    this.gems.instanceMatrix.needsUpdate = true;
    this.rings.instanceMatrix.needsUpdate = true;

    this.updateHighlight(metersPerPixelAt1m, elapsed);

    const now = performance.now();
    if (now - this.lastLabelRefresh >= LABEL_REFRESH_MS) {
      this.lastLabelRefresh = now;
      this.assignLabels();
    }
    this.positionLabels(metersPerPixelAt1m);
  }

  private hideInstance(index: number): void {
    // Já estava oculta: reescrever a matriz todo frame seria desperdício.
    if (!this.visible[index]) return;
    this.visible[index] = false;
    this.gems?.setMatrixAt(index, this._hidden);
    this.rings?.setMatrixAt(index, this._hidden);
  }

  // ==========================================================================
  // Etiquetas: seleção por espaço de tela
  // ==========================================================================

  /**
   * Escolhe quais imóveis merecem etiqueta neste instante.
   *
   * Algoritmo guloso: candidatos ordenados do mais próximo ao mais distante,
   * cada um aceito só se seu retângulo em tela não encostar em nenhum já aceito.
   * O mais próximo ganha a disputa — é o que o usuário está olhando.
   */
  private assignLabels(): void {
    const camera = this.ctx.camera;
    const canvas = this.ctx.renderer.domElement;
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;

    const candidates: Array<{ pin: PropertyPin; distance: number; rect: ScreenRect }> = [];

    for (const pin of this.pins) {
      if (!pin.grounded) continue;
      if (pin.property.id === this.selectedId) continue; // tem etiqueta própria

      const distance = camera.position.distanceTo(pin.position);
      if (distance > LABEL_DISTANCE) continue;

      this._projected.copy(pin.position).project(camera);
      if (this._projected.z > 1) continue; // atrás da câmera
      if (Math.abs(this._projected.x) > 1.1 || Math.abs(this._projected.y) > 1.1) continue;

      const screenX = (this._projected.x * 0.5 + 0.5) * width;
      const screenY = (-this._projected.y * 0.5 + 0.5) * height;
      const centerY = screenY - this.labelOffsetPx();

      candidates.push({
        pin,
        distance,
        rect: {
          x: screenX - LABEL_W_PX / 2 - LABEL_PADDING_PX,
          y: centerY - LABEL_H_PX / 2 - LABEL_PADDING_PX,
          w: LABEL_W_PX + LABEL_PADDING_PX * 2,
          h: LABEL_H_PX + LABEL_PADDING_PX * 2,
        },
      });
    }

    candidates.sort((a, b) => a.distance - b.distance);

    const accepted: ScreenRect[] = [];
    const winners: PropertyPin[] = [];
    for (const candidate of candidates) {
      if (winners.length >= MAX_LABELS) break;
      const collides = accepted.some(
        (rect) =>
          candidate.rect.x < rect.x + rect.w &&
          candidate.rect.x + candidate.rect.w > rect.x &&
          candidate.rect.y < rect.y + rect.h &&
          candidate.rect.y + candidate.rect.h > rect.y,
      );
      if (collides) continue;
      accepted.push(candidate.rect);
      winners.push(candidate.pin);
    }

    this.bindLabels(winners);
  }

  /** Distância vertical, em pixels, entre o pin e o centro da etiqueta. */
  private labelOffsetPx(): number {
    return GEM_PX * 3.4 + LABEL_H_PX / 2 + 6;
  }

  /**
   * Liga os vencedores aos slots do pool, preservando o slot de quem continua na
   * tela — trocar de slot forçaria redesenho do canvas e faria a etiqueta piscar.
   */
  private bindLabels(winners: PropertyPin[]): void {
    const wanted = new Set(winners.map((pin) => pin.property.id));

    for (const slot of this.labelSlots) {
      if (slot.pin && !wanted.has(slot.pin.property.id)) {
        slot.pin = null;
        slot.sprite.visible = false;
      }
    }

    const alreadyBound = new Set(
      this.labelSlots.filter((slot) => slot.pin).map((slot) => slot.pin!.property.id),
    );

    for (const pin of winners) {
      if (alreadyBound.has(pin.property.id)) continue;
      const slot =
        this.labelSlots.find((s) => !s.pin) ?? this.createLabelSlot(LABEL_W_PX, LABEL_H_PX, true);
      slot.pin = pin;
      slot.sprite.visible = true;
      if (slot.drawnFor !== pin.property.id) {
        this.drawPriceLabel(slot, pin.property);
        slot.drawnFor = pin.property.id;
      }
    }
  }

  /** Reposiciona e redimensiona as etiquetas ativas — roda todo frame. */
  private positionLabels(metersPerPixelAt1m: number): void {
    const camera = this.ctx.camera;
    const offsetPx = this.labelOffsetPx();

    for (const slot of this.labelSlots) {
      const pin = slot.pin;
      if (!pin || !pin.grounded) {
        slot.sprite.visible = false;
        continue;
      }
      const distance = camera.position.distanceTo(pin.position);
      if (distance > LABEL_DISTANCE * 1.2) {
        // A câmera se afastou depois da última seleção; some agora em vez de
        // esperar o próximo ciclo de declutter.
        slot.sprite.visible = false;
        continue;
      }
      const metersPerPixel = distance * metersPerPixelAt1m;
      slot.sprite.position.set(
        pin.position.x,
        pin.position.y + offsetPx * metersPerPixel,
        pin.position.z,
      );
      slot.sprite.scale.set(LABEL_W_PX * metersPerPixel, LABEL_H_PX * metersPerPixel, 1);
      slot.sprite.visible = true;
    }

    const selectedPin = this.selectedId ? this.byId.get(this.selectedId) : undefined;
    if (selectedPin?.grounded && !this.selectedLabel) {
      this.selectedLabel = this.createLabelSlot(SELECTED_W_PX, SELECTED_H_PX, false);
    }
    if (this.selectedLabel && selectedPin?.grounded) {
      const distance = camera.position.distanceTo(selectedPin.position);
      const metersPerPixel = distance * metersPerPixelAt1m;
      const slot = this.selectedLabel;
      if (slot.drawnFor !== selectedPin.property.id) {
        this.drawSelectedLabel(slot, selectedPin.property);
        slot.drawnFor = selectedPin.property.id;
      }
      slot.pin = selectedPin;
      slot.sprite.position.set(
        selectedPin.position.x,
        selectedPin.position.y + (offsetPx + 14) * metersPerPixel,
        selectedPin.position.z,
      );
      slot.sprite.scale.set(SELECTED_W_PX * metersPerPixel, SELECTED_H_PX * metersPerPixel, 1);
      slot.sprite.visible = distance <= MAX_DISTANCE;
    } else if (this.selectedLabel) {
      this.selectedLabel.sprite.visible = false;
      this.selectedLabel.pin = null;
    }
  }

  private createLabelSlot(width: number, height: number, pooled: boolean): LabelSlot {
    const canvas = document.createElement("canvas");
    canvas.width = width * LABEL_SS;
    canvas.height = height * LABEL_SS;

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;

    const sprite = new Sprite(
      new SpriteMaterial({
        map: texture,
        transparent: true,
        // depthTest ligado é o que crava a etiqueta no mundo: o morro na frente
        // do imóvel esconde o pin, como esconderia uma placa de verdade.
        depthTest: true,
        depthWrite: false,
      }),
    );
    sprite.renderOrder = 2;
    sprite.visible = false;
    this.root.add(sprite);

    const slot: LabelSlot = { sprite, canvas, texture, drawnFor: null, pin: null };
    if (pooled) this.labelSlots.push(slot);
    return slot;
  }

  private drawPriceLabel(slot: LabelSlot, property: WorldProperty): void {
    const g = slot.canvas.getContext("2d");
    if (!g) return;
    const w = slot.canvas.width;
    const h = slot.canvas.height;
    g.clearRect(0, 0, w, h);

    const border = 1.5 * LABEL_SS;
    roundedRect(g, border, border, w - border * 2, h - border * 2, h / 2 - border);
    g.fillStyle = "rgba(10,15,22,.92)";
    g.fill();
    g.strokeStyle = WORLD_GOLD;
    g.lineWidth = border;
    g.stroke();

    g.beginPath();
    g.arc(h * 0.42, h / 2, h * 0.13, 0, Math.PI * 2);
    g.fillStyle = WORLD_GOLD;
    g.fill();

    g.fillStyle = "#F3E4C6";
    g.font = `700 ${13 * LABEL_SS}px Inter, Segoe UI, sans-serif`;
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillText(shortPrice(property.price), h * 0.72, h / 2 + 1 * LABEL_SS);

    slot.texture.needsUpdate = true;
  }

  private drawSelectedLabel(slot: LabelSlot, property: WorldProperty): void {
    const g = slot.canvas.getContext("2d");
    if (!g) return;
    const w = slot.canvas.width;
    const h = slot.canvas.height;
    g.clearRect(0, 0, w, h);

    const border = 2 * LABEL_SS;
    roundedRect(g, border, border, w - border * 2, h - border * 2, 8 * LABEL_SS);
    g.fillStyle = WORLD_GOLD;
    g.fill();

    const price = shortPrice(property.price);
    g.font = `800 ${13 * LABEL_SS}px Inter, Segoe UI, sans-serif`;
    g.textBaseline = "middle";
    const priceWidth = g.measureText(price).width;

    g.fillStyle = "#1A1408";
    g.textAlign = "right";
    g.fillText(price, w - 10 * LABEL_SS, h / 2);

    // O nome ocupa o que sobrar; corta com reticências para nunca vazar do selo.
    const available = w - priceWidth - 30 * LABEL_SS;
    g.font = `600 ${12 * LABEL_SS}px Inter, Segoe UI, sans-serif`;
    g.textAlign = "left";
    let name = property.name;
    while (name.length > 4 && g.measureText(name).width > available) {
      name = name.slice(0, -2);
    }
    if (name !== property.name) name = `${name}…`;
    g.fillStyle = "rgba(26,20,8,.82)";
    g.fillText(name, 12 * LABEL_SS, h / 2);
    g.textAlign = "left";

    slot.texture.needsUpdate = true;
  }

  private releaseAllLabels(): void {
    for (const slot of this.labelSlots) {
      slot.pin = null;
      slot.sprite.visible = false;
    }
    if (this.selectedLabel) {
      this.selectedLabel.pin = null;
      this.selectedLabel.sprite.visible = false;
    }
  }

  // ==========================================================================
  // Destaque do selecionado
  // ==========================================================================

  private buildHighlight(): void {
    this.highlightBeam = new Mesh(
      new CylinderGeometry(0.16, 0.3, 1, 12, 1, true),
      new MeshBasicMaterial({
        color: WORLD_GOLD_HEX,
        transparent: true,
        opacity: 0.34,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    // Base na origem: escalar em Y faz o facho crescer para cima.
    this.highlightBeam.geometry.translate(0, 0.5, 0);

    const ringGeometry = new RingGeometry(0.85, 1, 40);
    ringGeometry.rotateX(-Math.PI / 2);
    this.highlightRing = new Mesh(
      ringGeometry,
      new MeshBasicMaterial({
        color: WORLD_GOLD_HEX,
        transparent: true,
        opacity: 0.75,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      }),
    );

    this.highlight.add(this.highlightBeam, this.highlightRing);
    this.highlight.visible = false;
  }

  private updateHighlight(metersPerPixelAt1m: number, elapsed: number): void {
    const pin = this.selectedId ? this.byId.get(this.selectedId) : undefined;
    if (!pin?.grounded || !this.highlightRing || !this.highlightBeam) {
      this.highlight.visible = false;
      return;
    }

    const distance = this.ctx.camera.position.distanceTo(pin.position);
    if (distance > MAX_DISTANCE) {
      this.highlight.visible = false;
      return;
    }

    const metersPerPixel = distance * metersPerPixelAt1m;
    this.highlight.visible = true;
    this.highlight.position.copy(pin.position);

    // Anel pulsando: só o selecionado pulsa. Centenas de anéis animados em
    // uníssono viram ruído e escondem justamente o que importa.
    const pulse = 1 + Math.sin(elapsed * 2.2) * 0.18;
    const ringSize = RING_PX * 1.7 * metersPerPixel * pulse;
    this.highlightRing.scale.set(ringSize, 1, ringSize);
    this.highlightRing.position.y = metersPerPixel * 0.4;

    const beamWidth = GEM_PX * metersPerPixel;
    this.highlightBeam.scale.set(beamWidth, GEM_PX * 2.2 * metersPerPixel, beamWidth);
  }

  // ==========================================================================
  // Clique
  // ==========================================================================

  override pick(raycaster: Raycaster): boolean {
    // Etiquetas primeiro: são o alvo grande e é nelas que o usuário mira.
    const sprites = this.labelSlots
      .filter((slot) => slot.pin && slot.sprite.visible)
      .map((slot) => slot.sprite);
    if (this.selectedLabel?.sprite.visible) sprites.push(this.selectedLabel.sprite);

    if (sprites.length) {
      const hits = raycaster.intersectObjects(sprites, false);
      if (hits.length) {
        const slot = this.labelSlots
          .concat(this.selectedLabel ? [this.selectedLabel] : [])
          .find((s) => s.sprite === hits[0].object);
        if (slot?.pin) {
          this.onSelect(slot.pin.property);
          return true;
        }
      }
    }

    if (!this.gems) return false;

    // `InstancedMesh.raycast` faz um teste rápido contra a bounding sphere e a
    // deixa em cache na primeira chamada. As nossas matrizes mudam todo frame
    // (e nascem colapsadas na origem), então a esfera cacheada rejeitaria todo
    // clique. Recalcular no clique é O(n) e acontece uma vez por interação.
    this.gems.computeBoundingSphere();
    const hits = raycaster.intersectObject(this.gems, false);
    for (const hit of hits) {
      const index = hit.instanceId;
      if (index == null || !this.visible[index]) continue;
      this.onSelect(this.pins[index].property);
      return true;
    }
    return false;
  }

  // ==========================================================================

  private disposeInstances(): void {
    for (const mesh of [this.gems, this.rings]) {
      if (!mesh) continue;
      this.root.remove(mesh);
      mesh.dispose();
    }
    this.gems = null;
    this.rings = null;
    this.releaseAllLabels();
  }

  override dispose(): void {
    this.disposeInstances();
    for (const slot of this.labelSlots.concat(this.selectedLabel ? [this.selectedLabel] : [])) {
      this.root.remove(slot.sprite);
      slot.texture.dispose();
      (slot.sprite.material as SpriteMaterial).dispose();
    }
    this.labelSlots.length = 0;
    this.selectedLabel = null;

    this.highlight.traverse((object) => {
      const mesh = object as Mesh;
      mesh.geometry?.dispose();
      (mesh.material as MeshBasicMaterial | undefined)?.dispose();
    });

    this.ctx.scene.remove(this.root);
    this.gemGeometry.dispose();
    this.ringGeometry.dispose();
    this.gemMaterial.dispose();
    this.ringMaterial.dispose();
  }
}
