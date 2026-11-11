/**
 * Traçar rota entre dois pontos do mundo.
 *
 * O usuário liga o modo, clica na partida e no destino; a camada amostra o
 * terreno ao longo do caminho e desenha um tubo dourado que acompanha o relevo.
 * A distância resultante é a distância real na superfície (não a linha reta),
 * o que muda bastante em Nova Lima — daí a estimativa de tempo fazer sentido.
 */

import {
  AdditiveBlending,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TubeGeometry,
  Vector3,
} from "three";

import { WORLD_GOLD_HEX } from "../../config";
import { WorldLayer, type WorldContext } from "../types";

const SAMPLES = 48;
/** Velocidades médias para a estimativa: 1,35 m/s a pé, 8,3 m/s (30 km/h) de carro. */
const WALK_SPEED = 1.35;
const DRIVE_SPEED = 8.3;

const formatDistance = (meters: number): string =>
  meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toFixed(2).replace(".", ",")} km`;

export class RouteLayer extends WorldLayer {
  private readonly root = new Group();
  private active = false;
  private start: Vector3 | null = null;

  constructor(ctx: WorldContext) {
    super(ctx);
    this.ctx.scene.add(this.root);
  }

  toggle(): void {
    this.active = !this.active;
    this.start = null;
    this.clear();
    this.ctx.patch({ routeMode: this.active, routeSummary: null });
    if (this.active) this.ctx.toast("Clique no ponto de partida e depois no destino");
  }

  clear(): void {
    while (this.root.children.length) {
      const child = this.root.children[0];
      this.root.remove(child);
      // Os filhos são heterogêneos (Group de marco, Mesh do tubo, Sprite da
      // etiqueta): percorrer é a única forma segura de liberar todos os recursos.
      child.traverse((object) => {
        const mesh = object as Mesh | Sprite;
        (mesh as Mesh).geometry?.dispose();
        const material = mesh.material as
          | { map?: { dispose(): void }; dispose(): void }
          | undefined;
        if (!material) return;
        material.map?.dispose();
        material.dispose();
      });
    }
    this.ctx.patch({ routeSummary: null });
  }

  override pick(raycaster: Raycaster): boolean {
    if (!this.active || this.ctx.state.mode !== "fly") return false;

    // O clique precisa acertar o terreno; pins e céu não servem de âncora.
    const terrain = this.ctx.getTerrain();
    if (!terrain) return false;
    const hits = raycaster.intersectObject(terrain, true);
    if (!hits.length) return false;

    const point = hits[0].point.clone();
    if (!this.start) {
      this.start = point;
      this.addMarker(point, 0x35c96b);
      this.ctx.toast("Partida marcada — agora clique no destino");
      return true;
    }

    this.addMarker(point, 0xe04b3c);
    this.drawRoute(this.start, point);
    this.start = null;
    this.active = false;
    this.ctx.patch({ routeMode: false });
    return true;
  }

  private addMarker(position: Vector3, color: number): void {
    const group = new Group();

    const cone = new Mesh(new ConeGeometry(9, 26, 12), new MeshBasicMaterial({ color }));
    cone.rotation.x = Math.PI;
    cone.position.y = 13;

    const ring = new Mesh(
      new RingGeometry(11, 16, 32),
      new MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.8;

    group.add(cone, ring);
    group.position.copy(position);
    this.root.add(group);
  }

  private drawRoute(from: Vector3, to: Vector3): void {
    const points: Vector3[] = [];
    const rayHeight = Math.max(from.y, to.y) + 2500;

    for (let i = 0; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      const groundY = this.ctx.groundAt(x, z, rayHeight);
      points.push(new Vector3(x, (groundY ?? Math.min(from.y, to.y)) + 4.5, z));
    }

    const tube = new Mesh(
      new TubeGeometry(new CatmullRomCurve3(points), 140, 3.2, 8, false),
      new MeshBasicMaterial({
        color: WORLD_GOLD_HEX,
        transparent: true,
        opacity: 0.9,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.root.add(tube);

    let distance = 0;
    for (let i = 1; i < points.length; i++) distance += points[i].distanceTo(points[i - 1]);

    const onFoot = Math.round(distance / WALK_SPEED / 60);
    const byCar = Math.max(1, Math.round(distance / DRIVE_SPEED / 60));
    const summary = `${formatDistance(distance)}  ·  ${byCar} min de carro  ·  ${onFoot} min a pé`;

    this.addLabel(points[Math.floor(points.length / 2)], summary);
    this.ctx.patch({ routeSummary: summary });
    this.ctx.toast(`Rota traçada: ${formatDistance(distance)}`);
  }

  private addLabel(position: Vector3, text: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 560;
    canvas.height = 120;
    const g = canvas.getContext("2d");
    if (g) {
      const [x, y, w, h, r] = [6, 6, 548, 108, 26];
      g.fillStyle = "rgba(12,18,26,.92)";
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
      g.fill();
      g.strokeStyle = "#8c8a85";
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = "#fff";
      g.font = "600 34px Inter, Segoe UI, sans-serif";
      g.fillText(text, 28, 72);
    }

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.renderOrder = 6;
    sprite.position.copy(position);
    sprite.position.y += 60;
    sprite.scale.set(260, 56, 1);
    this.root.add(sprite);
  }

  override update(): void {
    this.root.visible = this.ctx.state.mode !== "interior";
  }

  override onRecenter(): void {
    // As posições eram da origem antiga do globo: manter só confundiria.
    this.start = null;
    this.clear();
  }

  override dispose(): void {
    this.clear();
    this.ctx.scene.remove(this.root);
  }
}
