/**
 * Digital twin da obra: as fases do empreendimento sobre o terreno real.
 *
 * Um slider de 0 a 100% percorre terreno → fundação → estrutura subindo
 * pavimento a pavimento → fachada de vidro → entregue. É o argumento visual
 * para vender lançamento e obra em andamento sem render externo.
 */

import {
  BoxGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector3,
  type Material,
} from "three";

import type { WorldProperty } from "../../types";
import { WorldLayer, type WorldContext } from "../types";

const FLOOR_HEIGHT = 3;
const FOOTPRINT_WIDTH = 26;
const FOOTPRINT_DEPTH = 19;

interface Twin {
  group: Group;
  property: WorldProperty;
  foundation: Mesh;
  structure: Mesh;
  facade: Mesh;
  craneMast: Mesh;
  craneJib: Mesh;
  floors: number;
}

export class ConstructionLayer extends WorldLayer {
  private twin: Twin | null = null;

  constructor(ctx: WorldContext) {
    super(ctx);
  }

  /** Abre o gêmeo digital do imóvel — ou fecha, se já for o mesmo. */
  toggle(property: WorldProperty, anchor: Vector3): void {
    if (this.twin?.property.id === property.id) {
      this.close();
      return;
    }
    this.close();

    const group = new Group();
    group.position.copy(anchor);

    const floors = Math.max(8, (property.floor ?? 10) + 2);
    const height = floors * FLOOR_HEIGHT;

    const concrete = new MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.92 });
    const glass = new MeshPhysicalMaterial({
      color: 0x9fd8ff,
      metalness: 0.2,
      roughness: 0.12,
      transparent: true,
      opacity: 0.5,
    });
    const steel = new MeshStandardMaterial({ color: 0xd9c53c, roughness: 0.5, metalness: 0.6 });

    /** Caixa com origem na base — escalar em Y faz o volume "crescer" do chão. */
    const box = (w: number, h: number, d: number, material: Material): Mesh => {
      const mesh = new Mesh(new BoxGeometry(w, h, d), material);
      mesh.geometry.translate(0, h / 2, 0);
      group.add(mesh);
      return mesh;
    };

    box(FOOTPRINT_WIDTH + 10, 0.5, FOOTPRINT_DEPTH + 10, new MeshStandardMaterial({ color: 0x8a6f52, roughness: 1 }));
    const foundation = box(FOOTPRINT_WIDTH, 1.4, FOOTPRINT_DEPTH, concrete);
    const structure = box(FOOTPRINT_WIDTH - 2, height, FOOTPRINT_DEPTH - 2, concrete);
    const facade = box(FOOTPRINT_WIDTH - 1.2, height, FOOTPRINT_DEPTH - 1.2, glass);

    const craneMast = box(1.4, height + 18, 1.4, steel);
    craneMast.position.set(FOOTPRINT_WIDTH / 2 + 6, 0, 0);

    const craneJib = new Mesh(new BoxGeometry(22, 1, 1.2), steel);
    craneJib.geometry.translate(8, 0, 0);
    craneJib.position.set(FOOTPRINT_WIDTH / 2 + 6, height + 17, 0);
    group.add(craneJib);

    this.ctx.scene.add(group);
    this.twin = { group, property, foundation, structure, facade, craneMast, craneJib, floors };

    this.setPhase(0.35);
    this.ctx.toast("Digital twin da obra — arraste a fase no controle inferior");
  }

  /** @param phase 0 (terreno) a 1 (entregue) */
  setPhase(phase: number): void {
    const twin = this.twin;
    if (!twin) return;

    const p = Math.min(1, Math.max(0, phase));
    twin.foundation.visible = p > 0.04;

    // Estrutura sobe até 75% da obra; a fachada entra dos 55% em diante.
    const structureProgress = Math.min(1, Math.max(0, p / 0.75));
    twin.structure.scale.y = Math.max(0.001, structureProgress);

    const facadeProgress = Math.min(1, Math.max(0, (p - 0.55) / 0.45));
    twin.facade.scale.y = Math.max(0.001, facadeProgress);
    twin.facade.visible = facadeProgress > 0.01;

    const craneVisible = p > 0.06 && p < 0.93;
    twin.craneMast.visible = craneVisible;
    twin.craneJib.visible = craneVisible;

    this.ctx.patch({ constructionPhase: p });
  }

  /** Rótulo da fase atual, para o controle do HUD. */
  describePhase(phase: number): string {
    const twin = this.twin;
    const floors = twin?.floors ?? 0;
    if (phase < 0.05) return "Terreno";
    if (phase < 0.18) return "Fundação";
    if (phase < 0.75) {
      const built = Math.round(floors * Math.min(1, phase / 0.75));
      return `Estrutura ${built}/${floors} pav.`;
    }
    if (phase < 1) return "Fachada";
    return "Entregue";
  }

  close(): void {
    const twin = this.twin;
    if (!twin) return;
    this.ctx.scene.remove(twin.group);
    twin.group.traverse((object) => {
      const mesh = object as Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as Material | undefined;
      material?.dispose();
    });
    this.twin = null;
    this.ctx.patch({ constructionPhase: null });
  }

  override update(_dt: number, elapsed: number): void {
    const twin = this.twin;
    if (!twin) return;
    twin.group.visible = this.ctx.state.mode !== "interior";
    // A lança da grua varre devagar — sinal de que a obra está viva.
    if (twin.craneJib.visible) twin.craneJib.rotation.y = Math.sin(elapsed * 0.15) * 1.2;
  }

  override onRecenter(): void {
    this.close();
  }

  override dispose(): void {
    this.close();
  }
}
