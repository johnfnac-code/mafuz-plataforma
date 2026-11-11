/**
 * "O que há por perto" — pontos de interesse reais do OpenStreetMap.
 *
 * Cada POI vira uma haste luminosa com esfera e etiqueta flutuante, ancorado no
 * terreno. É o argumento de vizinhança que o corretor mostra sem sair do 3D:
 * escolas, mercados, saúde e transporte num raio de ~1 km do ponto atual.
 */

import {
  AdditiveBlending,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SRGBColorSpace,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";

import { POI_CATEGORIES } from "../../config";
import { fetchPointsOfInterest } from "../../services/overpass";
import type { PoiCategory, PoiItem } from "../../types";
import { WorldLayer, type WorldContext } from "../types";

interface PoiMarker {
  group: Group;
  category: PoiCategory;
  sphere: Mesh;
  ring: Mesh;
  label: Sprite;
  phase: number;
}

const formatDistance = (meters: number): string =>
  meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1).replace(".", ",")} km`;

export class PoiLayer extends WorldLayer {
  private readonly root = new Group();
  private readonly markers: PoiMarker[] = [];
  private readonly hidden = new Set<PoiCategory>();

  private readonly hasteGeometry = new CylinderGeometry(0.9, 0.9, 26, 8);
  private readonly sphereGeometry = new SphereGeometry(4.2, 14, 10);
  private readonly ringGeometry = new RingGeometry(6, 8.5, 28);

  private active = false;
  private loading = false;
  private abort: AbortController | null = null;
  private refetchTimer: number | null = null;

  constructor(ctx: WorldContext) {
    super(ctx);
    this.ctx.scene.add(this.root);
  }

  toggle(): void {
    this.active = !this.active;
    this.ctx.patch({ poiActive: this.active });
    if (this.active) {
      void this.search();
    } else {
      this.clear();
      this.hidden.clear();
      this.ctx.patch({ poiCounts: null, hiddenPoiCategories: [] });
    }
  }

  toggleCategory(category: PoiCategory): void {
    if (this.hidden.has(category)) this.hidden.delete(category);
    else this.hidden.add(category);
    this.ctx.patch({ hiddenPoiCategories: Array.from(this.hidden) });
  }

  private async search(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.ctx.patch({ poiLoading: true });
    this.clear();
    this.ctx.toast("Procurando o que há por perto…");

    this.abort?.abort();
    this.abort = new AbortController();

    let items: PoiItem[] = [];
    try {
      items = await fetchPointsOfInterest(
        { lat: this.ctx.state.lat, lon: this.ctx.state.lon },
        { signal: this.abort.signal },
      );
    } catch {
      items = [];
    }

    this.loading = false;
    this.ctx.patch({ poiLoading: false });

    if (!items.length) {
      this.ctx.toast("Não consegui consultar o mapa agora — tente novamente em instantes");
      return;
    }

    const counts: Partial<Record<PoiCategory, number>> = {};
    for (const item of items) {
      this.addMarker(item);
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    this.ctx.patch({ poiCounts: counts });

    const summary = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([key, value]) => `${value} ${POI_CATEGORIES[key as PoiCategory].label.toLowerCase()}`)
      .join(" · ");
    this.ctx.toast(`Por perto: ${summary}`);
  }

  private addMarker(item: PoiItem): void {
    const meta = POI_CATEGORIES[item.category];
    const scenePos = this.ctx.llToScene(item.lat, item.lon, 1500, new Vector3());
    const groundY = this.ctx.groundAt(scenePos.x, scenePos.z, this.ctx.getGroundY() + 2500);

    const group = new Group();

    const haste = new Mesh(
      this.hasteGeometry,
      new MeshBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0.55,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    haste.position.y = 13;

    const sphere = new Mesh(this.sphereGeometry, new MeshBasicMaterial({ color: meta.color }));
    sphere.position.y = 30;

    const ring = new Mesh(
      this.ringGeometry,
      new MeshBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0.5,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 1;

    const label = this.createLabel(item);
    label.position.y = 46;

    group.add(haste, sphere, ring, label);
    group.position.set(scenePos.x, groundY ?? this.ctx.getGroundY(), scenePos.z);
    this.root.add(group);

    this.markers.push({
      group,
      category: item.category,
      sphere,
      ring,
      label,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private createLabel(item: PoiItem): Sprite {
    const meta = POI_CATEGORIES[item.category];
    const canvas = document.createElement("canvas");
    canvas.width = 520;
    canvas.height = 104;
    const g = canvas.getContext("2d");
    if (g) {
      const [x, y, w, h, r] = [6, 6, 508, 92, 24];
      g.fillStyle = "rgba(12,18,26,.93)";
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
      g.fill();
      g.strokeStyle = meta.cssColor;
      g.lineWidth = 3;
      g.stroke();

      const name = item.name.length > 26 ? `${item.name.slice(0, 25)}…` : item.name;
      g.fillStyle = "#fff";
      g.font = "600 32px Inter, Segoe UI, sans-serif";
      g.fillText(name, 26, 46);
      g.fillStyle = meta.cssColor;
      g.font = "500 26px Inter, Segoe UI, sans-serif";
      g.fillText(`${meta.label.replace(/s$/, "")}  ·  ${formatDistance(item.distance)}`, 26, 82);
    }

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.renderOrder = 5;
    sprite.scale.set(150, 30, 1);
    return sprite;
  }

  override update(_dt: number, elapsed: number): void {
    this.root.visible = this.active && this.ctx.state.mode !== "interior";
    if (!this.root.visible) return;

    for (const marker of this.markers) {
      marker.group.visible = !this.hidden.has(marker.category);
      if (!marker.group.visible) continue;
      const bob = Math.sin(elapsed * 1.6 + marker.phase) * 2.2;
      marker.sphere.position.y = 30 + bob;
      marker.label.position.y = 46 + bob;
      marker.ring.scale.setScalar(1 + Math.sin(elapsed * 1.2 + marker.phase) * 0.12);
    }
  }

  override onRecenter(): void {
    if (!this.active) return;
    this.clear();
    if (this.refetchTimer) window.clearTimeout(this.refetchTimer);
    // Espera os tiles novos assentarem antes de aterrar os marcos.
    this.refetchTimer = window.setTimeout(() => void this.search(), 2600);
  }

  private clear(): void {
    while (this.root.children.length) {
      const group = this.root.children[0] as Group;
      this.root.remove(group);
      group.traverse((object) => {
        const mesh = object as Mesh | Sprite;
        const material = mesh.material as
          | { map?: { dispose(): void }; dispose(): void }
          | undefined;
        if (material) {
          material.map?.dispose();
          material.dispose();
        }
      });
    }
    this.markers.length = 0;
  }

  override dispose(): void {
    this.abort?.abort();
    if (this.refetchTimer) window.clearTimeout(this.refetchTimer);
    this.clear();
    this.ctx.scene.remove(this.root);
    this.hasteGeometry.dispose();
    this.sphereGeometry.dispose();
    this.ringGeometry.dispose();
  }
}
