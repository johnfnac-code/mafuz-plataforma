/**
 * Contrato entre o motor e suas camadas.
 *
 * O `WorldEngine` cuida de cena, câmera, terreno e loop; cada camada (pins,
 * POIs, vida urbana, interior…) recebe um `WorldContext` e vive isolada das
 * outras. Adicionar uma camada nova não exige tocar no núcleo.
 */

import type { Object3D, PerspectiveCamera, Raycaster, Scene, Vector3, WebGLRenderer } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import type { SunPosition } from "../sun";
import type { LatLon, QualityLevel, WorldMode, WorldSnapshot } from "../types";

/** Estado mutável do motor, compartilhado com as camadas por referência. */
export interface WorldState {
  lat: number;
  lon: number;
  hour: number;
  dayOfYear: number;
  exposure: number;
  speed: number;
  quality: QualityLevel;
  /**
   * Melhor nível que o ajuste automático pode restaurar — é a escolha do
   * usuário. O automático só se move de `qualityCeiling` para baixo.
   */
  qualityCeiling: QualityLevel;
  autoQuality: boolean;
  mode: WorldMode;
  freeFlight: boolean;
  cloudCover: number;
  precipitation: number;
}

export interface WorldContext {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  readonly controls: OrbitControls;
  readonly pointerLock: PointerLockControls;
  /** Teclas pressionadas, por `event.code`. */
  readonly keys: Record<string, boolean>;
  readonly state: WorldState;

  /** lat/lon/altura elipsoidal → coordenada da cena (segue o recentro do globo). */
  llToScene(lat: number, lon: number, height: number, target?: Vector3): Vector3;
  /** Coordenada da cena → lat/lon (aproximação local, válida na vizinhança). */
  sceneToLatLon(position: Vector3): LatLon;
  /** Raycast vertical no terreno: devolve o Y do primeiro acerto ou `null`. */
  groundAt(x: number, z: number, fromY?: number): number | null;
  /** Malha dos tiles do Google — alvo de raycast para cliques no chão. */
  getTerrain(): Object3D | null;
  /** Último piso conhecido sob a câmera — palpite estável enquanto tiles carregam. */
  getGroundY(): number;
  /** Posição solar do frame atual (compartilhada para não recalcular por camada). */
  getSun(): SunPosition;

  /** Voo cinematográfico até um ponto da cena. */
  tweenCamera(position: Vector3, target: Vector3, duration?: number, onDone?: () => void): void;
  /** Recentra o globo em lat/lon e reposiciona a câmera. */
  flyTo(lat: number, lon: number, altitude?: number, placeName?: string): void;

  toast(message: string): void;
  /** Publica mudança de estado para a UI React. */
  patch(partial: Partial<WorldSnapshot>): void;
}

/**
 * Camada do mundo. O motor chama `update` todo frame, `onRecenter` quando o
 * globo muda de origem e `pick` na ordem de prioridade a cada clique.
 */
export abstract class WorldLayer {
  constructor(protected readonly ctx: WorldContext) {}

  /** @param dt segundos desde o último frame @param elapsed tempo total */
  update(_dt: number, _elapsed: number): void {}

  /** O globo foi recentrado: recalcule posições derivadas de lat/lon. */
  onRecenter(): void {}

  /** Devolve `true` se consumiu o clique (impede camadas seguintes de tratá-lo). */
  pick(_raycaster: Raycaster): boolean {
    return false;
  }

  dispose(): void {}
}
