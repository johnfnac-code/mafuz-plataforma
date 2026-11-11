/**
 * Trânsito em tempo real (TomTom) desenhado sobre as vias.
 *
 * Recurso opcional: sem `VITE_TOMTOM_API_KEY` a camada nem aparece na UI
 * (`trafficAvailable: false` no snapshot). Cada segmento vira um tubo colorido
 * pela razão velocidade atual / fluxo livre — verde solto, vermelho parado.
 */

import {
  AdditiveBlending,
  CatmullRomCurve3,
  Group,
  Mesh,
  MeshBasicMaterial,
  TubeGeometry,
  Vector3,
} from "three";

import { getTomTomKey } from "../../config";
import { fetchTrafficSegments } from "../../services/insights";
import { WorldLayer, type WorldContext } from "../types";

const REFRESH_MS = 120000;

const colorForRatio = (ratio: number): number => {
  if (ratio >= 0.8) return 0x35c96b;
  if (ratio >= 0.55) return 0xe6c545;
  return 0xe04b3c;
};

export class TrafficLayer extends WorldLayer {
  private readonly root = new Group();
  private readonly available = Boolean(getTomTomKey());

  private active = false;
  private loading = false;
  private timer: number | null = null;
  private recenterTimer: number | null = null;
  private abort: AbortController | null = null;

  constructor(ctx: WorldContext) {
    super(ctx);
    this.ctx.scene.add(this.root);
  }

  toggle(): void {
    if (!this.available) {
      this.ctx.toast("Configure VITE_TOMTOM_API_KEY para ver o trânsito ao vivo");
      return;
    }
    this.active = !this.active;
    this.ctx.patch({ trafficActive: this.active });

    if (this.active) {
      void this.refresh();
      this.timer = window.setInterval(() => void this.refresh(), REFRESH_MS);
    } else {
      if (this.timer) window.clearInterval(this.timer);
      this.timer = null;
      this.clear();
    }
  }

  private async refresh(): Promise<void> {
    if (this.loading) return;
    this.loading = true;

    this.abort?.abort();
    this.abort = new AbortController();

    const segments = await fetchTrafficSegments(
      this.ctx.state.lat,
      this.ctx.state.lon,
      this.abort.signal,
    );
    this.loading = false;
    if (!this.active) return;

    this.clear();
    const groundGuess = this.ctx.getGroundY();

    for (const segment of segments) {
      const first = this.ctx.llToScene(segment.points[0].lat, segment.points[0].lon, 1500, new Vector3());
      const groundY = this.ctx.groundAt(first.x, first.z, groundGuess + 2200);
      const y = (groundY ?? groundGuess) + 3.5;

      const points = segment.points.map((p) => {
        const v = this.ctx.llToScene(p.lat, p.lon, 1500, new Vector3());
        v.y = y;
        return v;
      });
      if (points.length < 2) continue;

      const tube = new Mesh(
        new TubeGeometry(new CatmullRomCurve3(points), Math.min(120, points.length * 2), 2.2, 6, false),
        new MeshBasicMaterial({
          color: colorForRatio(segment.ratio),
          transparent: true,
          opacity: 0.75,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      this.root.add(tube);
    }

    if (segments.length) {
      this.ctx.toast(`Trânsito em tempo real: ${segments.length} vias analisadas (TomTom)`);
    }
  }

  private clear(): void {
    while (this.root.children.length) {
      const mesh = this.root.children[0] as Mesh;
      this.root.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as MeshBasicMaterial).dispose();
    }
  }

  override update(): void {
    this.root.visible = this.active && this.ctx.state.mode !== "interior";
  }

  override onRecenter(): void {
    this.clear();
    if (!this.active) return;
    if (this.recenterTimer) window.clearTimeout(this.recenterTimer);
    this.recenterTimer = window.setTimeout(() => void this.refresh(), 2800);
  }

  override dispose(): void {
    this.abort?.abort();
    if (this.timer) window.clearInterval(this.timer);
    if (this.recenterTimer) window.clearTimeout(this.recenterTimer);
    this.clear();
    this.ctx.scene.remove(this.root);
  }
}
