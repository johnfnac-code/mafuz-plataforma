/**
 * Vida urbana: carros e pedestres circulando sobre as vias reais do OSM, mais
 * os postes de luz que acendem quando o sol se põe.
 *
 * Tudo é `InstancedMesh` — 46 carros e 70 pedestres custam dois draw calls. Os
 * agentes andam por comprimento de arco na polilinha da via e só re-amostram o
 * terreno a cada ~90 frames, escalonados por índice para o custo do raycast
 * ficar distribuído em vez de dar um pico a cada 1,5 s.
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  Euler,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  Vector2,
  Vector3,
} from "three";

import { fetchRoads, type RoadWay } from "../../services/overpass";
import { WorldLayer, type WorldContext } from "../types";

interface Agent {
  path: Vector2[];
  /** Comprimento acumulado por vértice — permite amostrar por distância. */
  lengths: number[];
  distance: number;
  speed: number;
  /** Deslocamento lateral (pedestres andam na calçada, não no eixo da via). */
  offset: number;
  groundY: number;
}

const CAR_COLORS = [0x9aa3ad, 0x22272e, 0xc4cbd2, 0x5a1f1f, 0x1d3350, 0xd9d9d9, 0x3a3f45, 0x6b4f34];
const PED_COLORS = [0xc7743c, 0x4d6b8a, 0x7a5f8a, 0x5f7a4d, 0x8a4d4d, 0xd9c9a5, 0x39424c];

const MAX_CARS = 46;
const MAX_PEDS = 70;
/** Acima desta altura o detalhe não é percebido — desliga para economizar GPU. */
const MAX_ALTITUDE = 2800;
const LAMP_SPACING = 36;
const MAX_LAMPS = 3600;

export class CityLifeLayer extends WorldLayer {
  private readonly root = new Group();
  private active = true;

  private roadPaths: Vector2[][] = [];
  private walkPaths: Vector2[][] = [];

  private carMesh: InstancedMesh | null = null;
  private pedMesh: InstancedMesh | null = null;
  private cars: Agent[] = [];
  private peds: Agent[] = [];

  private lamps: Points | null = null;

  private loading = false;
  private loaded = false;
  private abort: AbortController | null = null;
  private reloadTimer: number | null = null;
  private frame = 0;

  private readonly _matrix = new Matrix4();
  private readonly _quaternion = new Quaternion();
  private readonly _euler = new Euler();
  private readonly _scale = new Vector3(1, 1, 1);
  private readonly _position = new Vector3();
  private readonly _tmp = new Vector3();

  constructor(ctx: WorldContext) {
    super(ctx);
    this.ctx.scene.add(this.root);
  }

  toggle(): void {
    this.active = !this.active;
    this.ctx.patch({ cityLifeActive: this.active });
    this.ctx.toast(this.active ? "Vida urbana ligada" : "Vida urbana desligada");
    if (this.active) this.ensureRoadsLoaded();
  }

  /** Carrega as vias na primeira vez que alguém precisa delas. */
  ensureRoadsLoaded(): void {
    if (this.loaded || this.loading) return;
    void this.loadRoads();
  }

  private async loadRoads(): Promise<void> {
    if (this.loading) return;
    this.loading = true;

    this.abort?.abort();
    this.abort = new AbortController();

    let ways: RoadWay[] = [];
    try {
      ways = await fetchRoads({ lat: this.ctx.state.lat, lon: this.ctx.state.lon }, this.abort.signal);
    } catch {
      ways = [];
    }
    this.loading = false;
    if (!ways.length) return;

    this.roadPaths = [];
    this.walkPaths = [];
    for (const way of ways) {
      const path = way.points.map((p) => {
        const v = this.ctx.llToScene(p.lat, p.lon, 0, this._tmp);
        return new Vector2(v.x, v.z);
      });
      if (path.length < 2) continue;
      if (!way.pedestrianOnly) this.roadPaths.push(path);
      this.walkPaths.push(path);
    }

    this.loaded = true;
    this.buildAgents();
    this.buildLamps();
    if (this.roadPaths.length) {
      this.ctx.toast(`Vida urbana ativa: ${this.roadPaths.length} vias reais na área`);
    }
  }

  // --------------------------------------------------------------------------
  // Agentes
  // --------------------------------------------------------------------------

  private cumulativeLengths(path: Vector2[]): number[] {
    const lengths = [0];
    for (let i = 1; i < path.length; i++) {
      lengths.push(lengths[i - 1] + path[i].distanceTo(path[i - 1]));
    }
    return lengths;
  }

  /** Ponto e direção a `distance` metros do início da polilinha (com wrap). */
  private sampleAt(agent: Agent): { x: number; z: number; dx: number; dz: number } {
    const { path, lengths } = agent;
    const total = lengths[lengths.length - 1] || 1;
    const d = ((agent.distance % total) + total) % total;

    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < d) i++;
    const span = lengths[i] - lengths[i - 1] || 1;
    const f = (d - lengths[i - 1]) / span;

    return {
      x: path[i - 1].x + (path[i].x - path[i - 1].x) * f,
      z: path[i - 1].y + (path[i].y - path[i - 1].y) * f,
      dx: path[i].x - path[i - 1].x,
      dz: path[i].y - path[i - 1].y,
    };
  }

  private buildAgents(): void {
    this.disposeAgents();
    const groundY = this.ctx.getGroundY();

    if (this.roadPaths.length) {
      const count = Math.min(MAX_CARS, this.roadPaths.length * 4);
      this.carMesh = new InstancedMesh(
        new BoxGeometry(1.85, 1.3, 4.4),
        new MeshPhysicalMaterial({
          color: 0xffffff,
          metalness: 0.65,
          roughness: 0.3,
          clearcoat: 1,
          clearcoatRoughness: 0.12,
        }),
        count,
      );
      for (let i = 0; i < count; i++) {
        const path = this.roadPaths[i % this.roadPaths.length];
        const lengths = this.cumulativeLengths(path);
        this.cars.push({
          path,
          lengths,
          distance: Math.random() * (lengths[lengths.length - 1] || 1),
          speed: (6.5 + Math.random() * 6) * (Math.random() < 0.5 ? 1 : -1),
          offset: 0,
          groundY,
        });
        this.carMesh.setColorAt(i, new Color(CAR_COLORS[i % CAR_COLORS.length]));
      }
      if (this.carMesh.instanceColor) this.carMesh.instanceColor.needsUpdate = true;
      this.root.add(this.carMesh);
    }

    if (this.walkPaths.length) {
      const count = Math.min(MAX_PEDS, this.walkPaths.length * 5);
      this.pedMesh = new InstancedMesh(
        new CapsuleGeometry(0.24, 1.05, 3, 8),
        new MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
        count,
      );
      for (let i = 0; i < count; i++) {
        const path = this.walkPaths[i % this.walkPaths.length];
        const lengths = this.cumulativeLengths(path);
        this.peds.push({
          path,
          lengths,
          distance: Math.random() * (lengths[lengths.length - 1] || 1),
          speed: (0.9 + Math.random() * 0.7) * (Math.random() < 0.5 ? 1 : -1),
          offset: (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 1.4),
          groundY,
        });
        this.pedMesh.setColorAt(i, new Color(PED_COLORS[i % PED_COLORS.length]));
      }
      if (this.pedMesh.instanceColor) this.pedMesh.instanceColor.needsUpdate = true;
      this.root.add(this.pedMesh);
    }
  }

  private updateAgents(agents: Agent[], mesh: InstancedMesh, dt: number, offsetPhase: number): void {
    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      agent.distance += agent.speed * dt;
      const sample = this.sampleAt(agent);

      if ((this.frame + i) % 90 === offsetPhase) {
        const y = this.ctx.groundAt(sample.x, sample.z, agent.groundY + 300);
        if (y != null) agent.groundY = y;
      }

      const direction = Math.sign(agent.speed);
      this._euler.set(0, Math.atan2(sample.dx * direction, sample.dz * direction), 0);
      this._quaternion.setFromEuler(this._euler);

      if (agent.offset) {
        // Desloca perpendicularmente ao eixo da via (calçada).
        const len = Math.hypot(sample.dx, sample.dz) || 1;
        this._position.set(
          sample.x - (sample.dz / len) * agent.offset,
          agent.groundY + 0.85,
          sample.z + (sample.dx / len) * agent.offset,
        );
      } else {
        this._position.set(sample.x, agent.groundY + 0.7, sample.z);
      }

      this._matrix.compose(this._position, this._quaternion, this._scale);
      mesh.setMatrixAt(i, this._matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // --------------------------------------------------------------------------
  // Postes de luz
  // --------------------------------------------------------------------------

  private buildLamps(): void {
    this.disposeLamps();
    if (!this.roadPaths.length) return;

    const positions: number[] = [];
    const groundY = this.ctx.getGroundY();

    for (const path of this.roadPaths) {
      for (let i = 1; i < path.length && positions.length < MAX_LAMPS * 3; i++) {
        const a = path[i - 1];
        const b = path[i];
        const segment = a.distanceTo(b);
        for (let d = 18; d < segment; d += LAMP_SPACING) {
          const t = d / segment;
          const x = a.x + (b.x - a.x) * t;
          const z = a.y + (b.y - a.y) * t;
          const y = this.ctx.groundAt(x, z, groundY + 900);
          positions.push(x, (y ?? groundY) + 8.5, z);
        }
      }
    }
    if (!positions.length) return;

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    this.lamps = new Points(
      geometry,
      new PointsMaterial({
        color: 0xffc27a,
        size: 5.5,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.lamps.frustumCulled = false;
    this.root.add(this.lamps);
  }

  // --------------------------------------------------------------------------

  override update(dt: number): void {
    const visible = this.active && this.ctx.state.mode !== "interior";
    this.root.visible = visible;
    if (!visible) return;

    if (this.lamps) {
      const daylight = MathUtils.smoothstep(this.ctx.getSun().elevation, -0.09, 0.35);
      const material = this.lamps.material as PointsMaterial;
      material.opacity = (1 - daylight) * 0.95;
      this.lamps.visible = material.opacity > 0.04;
    }

    if (this.ctx.camera.position.y - this.ctx.getGroundY() > MAX_ALTITUDE) return;

    this.frame++;
    if (this.carMesh) this.updateAgents(this.cars, this.carMesh, dt, 0);
    if (this.pedMesh) this.updateAgents(this.peds, this.pedMesh, dt, 45);
  }

  override onRecenter(): void {
    // As polilinhas estavam em coordenadas da origem antiga — recarrega tudo.
    this.disposeAgents();
    this.disposeLamps();
    this.roadPaths = [];
    this.walkPaths = [];
    this.loaded = false;
    if (this.reloadTimer) window.clearTimeout(this.reloadTimer);
    if (!this.active) return;
    this.reloadTimer = window.setTimeout(() => void this.loadRoads(), 4000);
  }

  private disposeAgents(): void {
    for (const mesh of [this.carMesh, this.pedMesh]) {
      if (!mesh) continue;
      this.root.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as MeshStandardMaterial).dispose();
    }
    this.carMesh = null;
    this.pedMesh = null;
    this.cars = [];
    this.peds = [];
  }

  private disposeLamps(): void {
    if (!this.lamps) return;
    this.root.remove(this.lamps);
    this.lamps.geometry.dispose();
    (this.lamps.material as PointsMaterial).dispose();
    this.lamps = null;
  }

  override dispose(): void {
    this.abort?.abort();
    if (this.reloadTimer) window.clearTimeout(this.reloadTimer);
    this.disposeAgents();
    this.disposeLamps();
    this.ctx.scene.remove(this.root);
  }
}
