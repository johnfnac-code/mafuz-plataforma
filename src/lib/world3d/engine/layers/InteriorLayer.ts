/**
 * Interior navegável em 1ª pessoa.
 *
 * Ao entrar num imóvel, montamos um apartamento paramétrico de ~140 m² (3
 * suítes + varanda gourmet) na posição real do pin, na altura do andar. As
 * janelas dão para o mundo real — o backface culling dos tiles do Google faz o
 * prédio ao redor desaparecer visto de dentro, então a vista pela janela é a
 * vizinhança verdadeira, com o sol na posição astronômica correta da hora.
 *
 * Colisão é AABB contra uma lista de `Box3` em coordenadas locais, testada eixo
 * a eixo para permitir deslizar pela parede em vez de travar.
 */

import {
  Box3,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Material,
} from "three";

import { MIN_FLIGHT_ALTITUDE_M } from "../../config";
import type { WorldProperty } from "../../types";
import { WorldLayer, type WorldContext } from "../types";

/** Pé-direito e espessura de parede do apartamento paramétrico. */
const CEILING_HEIGHT = 2.8;
const WALL_THICKNESS = 0.14;
const EYE_HEIGHT = 1.68;

interface Door {
  pivot: Group;
  open: boolean;
  /** Progresso da animação 0→1. */
  t: number;
  closedAngle: number;
  openAngle: number;
  hingeX: number;
  hingeZ: number;
  /** Caixa de colisão usada só enquanto a porta está fechada. */
  box: Box3;
}

interface Apartment {
  group: Group;
  colliders: Box3[];
  furnitureColliders: Box3[];
  furniture: Mesh[];
  ceilings: Mesh[];
  doors: Door[];
  sun: DirectionalLight;
  hemi: HemisphereLight;
  nightLights: PointLight[];
  materials: Record<string, Material>;
}

interface WallOpening {
  /** Posição ao longo do vão, em metros desde o ponto inicial. */
  a: number;
  b: number;
  sill: number;
  head: number;
  glass?: boolean;
  solidGlass?: boolean;
}

export class InteriorLayer extends WorldLayer {
  private apartment: Apartment | null = null;
  private origin = new Vector3();
  private floorY = 0;

  private furnitureVisible = true;
  private dollhouse = false;
  private dollhousePreviousPosition: Vector3 | null = null;
  private bobPhase = 0;

  private readonly _playerBox = new Box3();
  private readonly _local = new Vector3();
  private readonly _forward = new Vector3();
  private readonly _right = new Vector3();

  constructor(ctx: WorldContext) {
    super(ctx);
  }

  // --------------------------------------------------------------------------
  // Entrar / sair
  // --------------------------------------------------------------------------

  enter(property: WorldProperty, anchor: Vector3): void {
    if (this.apartment) return;

    this.origin.set(anchor.x, 0, anchor.z);
    // Sobe até a laje do andar anunciado (3 m por pavimento), com teto de 60 m
    // para que imóveis com "andar" inconsistente não joguem a câmera na estratosfera.
    const floor = Math.max(1, property.floor ?? 2);
    this.floorY = anchor.y + 4 + Math.min(56, (floor - 1) * 3);

    const apartment = this.build();
    apartment.group.position.set(this.origin.x, this.floorY, this.origin.z);
    this.ctx.scene.add(apartment.group);
    this.apartment = apartment;

    this.ctx.state.mode = "interior";
    this.ctx.controls.enabled = false;
    this.furnitureVisible = true;
    this.dollhouse = false;

    const camera = this.ctx.camera;
    camera.position.set(this.origin.x, this.floorY + EYE_HEIGHT, this.origin.z + 3.9);
    camera.lookAt(this.origin.x - 3, this.floorY + 1.4, this.origin.z - 2);
    camera.fov = 68;
    camera.updateProjectionMatrix();

    this.ctx.patch({
      mode: "interior",
      furnitureVisible: true,
      dollhouse: false,
      selectedPropertyId: property.id,
    });
    this.ctx.toast(
      `Você está no ${floor}º andar de ${property.name} — clique para travar o mouse · WASD anda · E abre portas · T planta 3D`,
    );
  }

  exit(): void {
    const apartment = this.apartment;
    if (!apartment) return;

    if (this.ctx.pointerLock.isLocked) this.ctx.pointerLock.unlock();

    apartment.group.traverse((object) => {
      const mesh = object as Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as Material | Material[] | undefined;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        const map = (m as { map?: { dispose(): void } }).map;
        map?.dispose();
        m.dispose();
      }
    });
    this.ctx.scene.remove(apartment.group);
    this.apartment = null;

    this.ctx.state.mode = "fly";
    this.dollhouse = false;

    const camera = this.ctx.camera;
    camera.fov = 60;
    camera.updateProjectionMatrix();
    // Sai já na altura mínima de voo: pousar abaixo faria o piso corrigir a
    // câmera no frame seguinte, com um solavanco visível na saída.
    camera.position.set(
      this.origin.x + 120,
      this.floorY + MIN_FLIGHT_ALTITUDE_M,
      this.origin.z + 120,
    );
    this.ctx.controls.target.set(this.origin.x, this.floorY + 10, this.origin.z);
    this.ctx.controls.enabled = true;

    this.ctx.patch({ mode: "fly", dollhouse: false });
    this.ctx.toast("De volta ao modo voo — explore a vizinhança");
  }

  toggleFurniture(): void {
    if (!this.apartment) return;
    this.furnitureVisible = !this.furnitureVisible;
    for (const mesh of this.apartment.furniture) mesh.visible = this.furnitureVisible;
    this.ctx.patch({ furnitureVisible: this.furnitureVisible });
    this.ctx.toast(this.furnitureVisible ? "Móveis exibidos" : "Móveis ocultados — planta livre");
  }

  /** Visão de boneca: some o teto e a câmera orbita a planta de cima. */
  toggleDollhouse(): void {
    const apartment = this.apartment;
    if (!apartment) return;

    this.dollhouse = !this.dollhouse;
    for (const ceiling of apartment.ceilings) ceiling.visible = !this.dollhouse;

    const camera = this.ctx.camera;
    const controls = this.ctx.controls;

    if (this.dollhouse) {
      if (this.ctx.pointerLock.isLocked) this.ctx.pointerLock.unlock();
      this.dollhousePreviousPosition = camera.position.clone();
      controls.enabled = true;
      controls.target.set(apartment.group.position.x, this.floorY + 1, apartment.group.position.z);
      camera.position.set(
        apartment.group.position.x + 9,
        this.floorY + 25,
        apartment.group.position.z + 15,
      );
      this.ctx.toast("Planta 3D — arraste para orbitar · T volta à 1ª pessoa");
    } else {
      controls.enabled = false;
      if (this.dollhousePreviousPosition) camera.position.copy(this.dollhousePreviousPosition);
      camera.lookAt(apartment.group.position.x, this.floorY + 1.4, apartment.group.position.z);
    }
    this.ctx.patch({ dollhouse: this.dollhouse });
  }

  /** Abre/fecha a porta mais próxima (tecla E). */
  toggleNearestDoor(): void {
    const apartment = this.apartment;
    if (!apartment || this.dollhouse) return;

    const px = this.ctx.camera.position.x - apartment.group.position.x;
    const pz = this.ctx.camera.position.z - apartment.group.position.z;

    let nearest: Door | null = null;
    let bestDistance = 2.3;
    for (const door of apartment.doors) {
      const distance = Math.hypot(door.hingeX - px, door.hingeZ - pz);
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = door;
      }
    }
    if (!nearest) return;
    nearest.open = !nearest.open;
    this.ctx.toast(nearest.open ? "Porta aberta" : "Porta fechada");
  }

  // --------------------------------------------------------------------------
  // Loop
  // --------------------------------------------------------------------------

  override update(dt: number): void {
    const apartment = this.apartment;
    if (!apartment) return;

    // Portas animam sempre — inclusive no dollhouse, onde dão leitura da planta.
    for (const door of apartment.doors) {
      door.t = MathUtils.clamp(door.t + (door.open ? dt * 2.4 : -dt * 2.4), 0, 1);
      const k = door.t * door.t * (3 - 2 * door.t);
      door.pivot.rotation.y = door.closedAngle + (door.openAngle - door.closedAngle) * k;
    }

    if (this.dollhouse) return;

    this.applyDaylight(apartment);
    if (!this.ctx.pointerLock.isLocked) return;

    // Portas fechadas viram parede; móveis só colidem se estiverem visíveis.
    let colliders = this.furnitureVisible
      ? apartment.colliders.concat(apartment.furnitureColliders)
      : apartment.colliders;
    for (const door of apartment.doors) {
      if (door.t < 0.6) colliders = colliders.concat(door.box);
    }

    const camera = this.ctx.camera;
    const speed = this.ctx.keys.ShiftLeft || this.ctx.keys.ShiftRight ? 6.2 : 3.6;

    camera.getWorldDirection(this._forward);
    this._forward.y = 0;
    this._forward.normalize();
    this._right.crossVectors(this._forward, camera.up).normalize();

    let vx = 0;
    let vz = 0;
    if (this.ctx.keys.KeyW) {
      vx += this._forward.x;
      vz += this._forward.z;
    }
    if (this.ctx.keys.KeyS) {
      vx -= this._forward.x;
      vz -= this._forward.z;
    }
    if (this.ctx.keys.KeyD) {
      vx += this._right.x;
      vz += this._right.z;
    }
    if (this.ctx.keys.KeyA) {
      vx -= this._right.x;
      vz -= this._right.z;
    }

    const length = Math.hypot(vx, vz);
    if (length === 0) {
      this.bobPhase = 0;
      camera.position.y += (this.floorY + EYE_HEIGHT - camera.position.y) * Math.min(1, dt * 10);
      return;
    }

    vx = (vx / length) * speed * dt;
    vz = (vz / length) * speed * dt;

    this._local.copy(camera.position).sub(apartment.group.position);
    // Eixo a eixo: bater numa parede em diagonal ainda permite deslizar por ela.
    if (!this.collides(this._local.x + vx, this._local.z, colliders)) this._local.x += vx;
    if (!this.collides(this._local.x, this._local.z + vz, colliders)) this._local.z += vz;
    this._local.x = MathUtils.clamp(this._local.x, -6.9, 6.9);
    this._local.z = MathUtils.clamp(this._local.z, this._local.x < -1 ? -7.05 : -4.9, 4.9);

    this.bobPhase += dt * 7.6;
    camera.position.set(
      this._local.x + apartment.group.position.x,
      this.floorY + EYE_HEIGHT + Math.sin(this.bobPhase) * 0.028,
      this._local.z + apartment.group.position.z,
    );
  }

  private collides(x: number, z: number, boxes: Box3[]): boolean {
    this._playerBox.min.set(x - 0.28, 0.25, z - 0.28);
    this._playerBox.max.set(x + 0.28, 1.72, z + 0.28);
    for (const box of boxes) {
      if (this._playerBox.intersectsBox(box)) return true;
    }
    return false;
  }

  /** O sol de dentro é o mesmo do mundo: mesma hora, mesma inclinação. */
  private applyDaylight(apartment: Apartment): void {
    const sun = this.ctx.getSun();
    const daylight = MathUtils.smoothstep(sun.elevation, -0.09, 0.35);

    apartment.sun.position.copy(sun.direction).multiplyScalar(30);
    apartment.sun.position.y = Math.max(apartment.sun.position.y, 2);
    apartment.sun.target.position.set(0, 0, 0);
    apartment.sun.intensity = 3 * daylight;

    apartment.hemi.intensity = 0.18 + 0.5 * daylight;
    for (const light of apartment.nightLights) light.intensity = (1 - daylight) * 14;
  }

  // --------------------------------------------------------------------------
  // Construção da planta
  // --------------------------------------------------------------------------

  /** Textura de piso de madeira gerada em canvas — zero dependência externa. */
  private woodTexture(): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#8a6a48";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9; i++) {
      const r = 96 + Math.floor(Math.random() * 30);
      const gr = 66 + Math.floor(Math.random() * 22);
      const b = 40 + Math.floor(Math.random() * 16);
      g.fillStyle = `rgba(${r},${gr},${b},0.9)`;
      g.fillRect(0, i * 29, 256, 27);
      g.fillStyle = "rgba(0,0,0,.18)";
      g.fillRect(0, i * 29 + 27, 256, 2);
    }
    for (let i = 0; i < 380; i++) {
      g.fillStyle = `rgba(60,40,22,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 14, 1);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(7, 5);
    return texture;
  }

  private build(): Apartment {
    const group = new Group();
    const materials: Record<string, Material> = {
      wall: new MeshStandardMaterial({ color: 0xf2efe9, roughness: 0.95 }),
      wall2: new MeshStandardMaterial({ color: 0xe4ddd2, roughness: 0.95 }),
      floor: new MeshStandardMaterial({ map: this.woodTexture(), roughness: 0.55, metalness: 0.05 }),
      ceil: new MeshStandardMaterial({ color: 0xfaf8f4, roughness: 0.98 }),
      glass: new MeshPhysicalMaterial({
        color: 0xcfe8f5,
        transparent: true,
        opacity: 0.15,
        roughness: 0.06,
        metalness: 0,
        side: DoubleSide,
        depthWrite: false,
      }),
      dark: new MeshStandardMaterial({ color: 0x232f3a, roughness: 0.4, metalness: 0.5 }),
      fabric: new MeshStandardMaterial({ color: 0x7a8894, roughness: 0.98 }),
      fabric2: new MeshStandardMaterial({ color: 0xcabb9f, roughness: 0.98 }),
      wood2: new MeshStandardMaterial({ color: 0x6b4f34, roughness: 0.7 }),
      white: new MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.6 }),
      green: new MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.9 }),
      counter: new MeshPhysicalMaterial({ color: 0x2e3338, roughness: 0.18, clearcoat: 0.8 }),
      tv: new MeshStandardMaterial({
        color: 0x05070a,
        roughness: 0.3,
        emissive: 0x0a1420,
        emissiveIntensity: 0.4,
      }),
    };

    const colliders: Box3[] = [];
    const furnitureColliders: Box3[] = [];
    const furniture: Mesh[] = [];
    const doors: Door[] = [];
    let furnitureMode = false;

    /** Caixa sólida: vira colisor se estiver na altura do corpo. */
    const solid = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      material: Material,
      collide = true,
    ): Mesh => {
      const mesh = new Mesh(new BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      if (furnitureMode) furniture.push(mesh);
      if (collide && y - h / 2 < 1.55) {
        const box = new Box3(
          new Vector3(x - w / 2 - 0.02, y - h / 2, z - d / 2 - 0.02),
          new Vector3(x + w / 2 + 0.02, y + h / 2, z + d / 2 + 0.02),
        );
        (furnitureMode ? furnitureColliders : colliders).push(box);
      }
      return mesh;
    };

    /** Parede reta com aberturas (portas/janelas) medidas ao longo do vão. */
    const wall = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      openings: WallOpening[] | null,
      material: Material = materials.wall,
    ): void => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const length = Math.hypot(dx, dz);
      const ux = dx / length;
      const uz = dz / length;
      const horizontal = Math.abs(dz) < 0.001;

      const piece = (a0: number, a1: number, y0: number, y1: number): void => {
        if (a1 - a0 < 0.01 || y1 - y0 < 0.01) return;
        const cx = x1 + ux * ((a0 + a1) / 2);
        const cz = z1 + uz * ((a0 + a1) / 2);
        solid(
          horizontal ? a1 - a0 : WALL_THICKNESS,
          y1 - y0,
          horizontal ? WALL_THICKNESS : a1 - a0,
          cx,
          (y0 + y1) / 2,
          cz,
          material,
          y0 < 1.55,
        );
      };

      let cursor = 0;
      for (const opening of (openings ?? []).slice().sort((a, b) => a.a - b.a)) {
        piece(cursor, opening.a, 0, CEILING_HEIGHT);
        if (opening.sill > 0.01) piece(opening.a, opening.b, 0, opening.sill);
        if (opening.head < CEILING_HEIGHT - 0.01) piece(opening.a, opening.b, opening.head, CEILING_HEIGHT);
        if (opening.glass) {
          const glass = new Mesh(
            new BoxGeometry(
              horizontal ? opening.b - opening.a : 0.04,
              opening.head - opening.sill,
              horizontal ? 0.04 : opening.b - opening.a,
            ),
            materials.glass,
          );
          glass.position.set(
            x1 + ux * ((opening.a + opening.b) / 2),
            (opening.sill + opening.head) / 2,
            z1 + uz * ((opening.a + opening.b) / 2),
          );
          group.add(glass);
          if (opening.solidGlass) {
            colliders.push(new Box3().setFromObject(glass).expandByScalar(0.02));
          }
        }
        cursor = opening.b;
      }
      piece(cursor, length, 0, CEILING_HEIGHT);
    };

    // ---- laje, teto ----
    const slab = new Mesh(new BoxGeometry(14.3, 0.24, 10.3), materials.floor);
    slab.position.set(0, -0.12, 0);
    slab.receiveShadow = true;
    group.add(slab);

    const balconySlab = new Mesh(new BoxGeometry(6.3, 0.24, 2.4), materials.floor);
    balconySlab.position.set(-4, -0.12, -6.1);
    balconySlab.receiveShadow = true;
    group.add(balconySlab);

    const ceiling = new Mesh(new BoxGeometry(14.3, 0.2, 10.3), materials.ceil);
    ceiling.position.set(0, CEILING_HEIGHT + 0.1, 0);
    group.add(ceiling);

    const balconyCeiling = new Mesh(new BoxGeometry(6.3, 0.2, 2.4), materials.ceil);
    balconyCeiling.position.set(-4, CEILING_HEIGHT + 0.1, -6.1);
    group.add(balconyCeiling);

    // ---- paredes externas ----
    wall(-7, 5, 7, 5, [{ a: 6.55, b: 7.45, sill: 0, head: 2.1 }]); // sul + porta de entrada
    wall(-7, -5, -1, -5, [{ a: 0.5, b: 5.5, sill: 0, head: 2.45 }]); // sala → varanda

    // Meia folha de vidro "aberta" no vão da varanda.
    const balconyGlass = new Mesh(new BoxGeometry(2.3, 2.45, 0.04), materials.glass);
    balconyGlass.position.set(-5.35, 1.225, -5);
    group.add(balconyGlass);
    colliders.push(new Box3(new Vector3(-6.55, 0, -5.08), new Vector3(-4.2, 2.45, -4.92)));

    wall(-1, -5, 3, -5, [{ a: 0.6, b: 3.4, sill: 1.0, head: 2.3, glass: true }]); // cozinha
    wall(3, -5, 7, -5, [{ a: 0.8, b: 3.4, sill: 0.9, head: 2.35, glass: true }]); // master norte
    wall(-7, -5, -7, 5, [
      { a: 1.5, b: 4, sill: 0.9, head: 2.3, glass: true },
      { a: 6.5, b: 9, sill: 0.9, head: 2.3, glass: true },
    ]);
    wall(7, -5, 7, 5, [
      { a: 1, b: 3.4, sill: 0.9, head: 2.35, glass: true },
      { a: 4.8, b: 5.8, sill: 1.4, head: 2.2, glass: true },
      { a: 7.2, b: 9.4, sill: 0.9, head: 2.3, glass: true },
    ]);

    // ---- paredes internas ----
    wall(
      -1,
      -1.8,
      -1,
      5,
      [
        { a: 0, b: 1.2, sill: 0, head: 2.45 },
        { a: 2.4, b: 3.3, sill: 0, head: 2.1 },
        { a: 5.1, b: 6.0, sill: 0, head: 2.1 },
      ],
      materials.wall2,
    );
    wall(-3.4, 0, -3.4, 5, [{ a: 1, b: 1.9, sill: 0, head: 2.1 }], materials.wall2);
    wall(-7, 0, -3.4, 0, null, materials.wall2);
    wall(-3.4, 2.6, -1, 2.6, null, materials.wall2);
    wall(0.1, -1.8, 3, -1.8, null, materials.wall2);
    wall(3, -5, 3, -0.8, [{ a: 3.4, b: 4.2, sill: 0, head: 2.1 }], materials.wall2);
    wall(1, -0.8, 7, -0.8, [{ a: 4.4, b: 5.2, sill: 0, head: 2.1 }], materials.wall2);
    wall(5, -0.8, 5, 1.6, null, materials.wall2);
    wall(1, 1.6, 7, 1.6, [{ a: 1, b: 1.9, sill: 0, head: 2.1 }], materials.wall2);
    wall(1, 1.6, 1, 5, null, materials.wall2);

    // ---- varanda: guarda-corpo de vidro ----
    const railings: Array<[number, number, number, number]> = [
      [-7, -7.2, -1, -7.2],
      [-7, -7.2, -7, -5],
      [-1, -7.2, -1, -5],
    ];
    for (const [ax, az, bx, bz] of railings) {
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      const horizontal = Math.abs(dz) < 0.001;

      const glass = new Mesh(
        new BoxGeometry(horizontal ? length : 0.05, 1.12, horizontal ? 0.05 : length),
        materials.glass,
      );
      glass.position.set((ax + bx) / 2, 0.56, (az + bz) / 2);
      group.add(glass);
      colliders.push(
        new Box3(
          new Vector3(Math.min(ax, bx) - 0.06, 0, Math.min(az, bz) - 0.06),
          new Vector3(Math.max(ax, bx) + 0.06, 1.6, Math.max(az, bz) + 0.06),
        ),
      );

      const handrail = new Mesh(
        new BoxGeometry(horizontal ? length : 0.07, 0.06, horizontal ? 0.07 : length),
        materials.dark,
      );
      handrail.position.set((ax + bx) / 2, 1.14, (az + bz) / 2);
      group.add(handrail);
    }

    // ---- portas interativas ----
    const makeDoor = (hingeX: number, hingeZ: number, angle: number, width: number): void => {
      const leaf = new Mesh(new BoxGeometry(width, 2.06, 0.06), materials.wood2);
      // Translada a geometria para que o pivô fique na dobradiça, não no centro.
      leaf.geometry.translate(width / 2, 1.03, 0);
      leaf.castShadow = true;

      const pivot = new Group();
      pivot.position.set(hingeX, 0, hingeZ);
      pivot.rotation.y = angle;
      pivot.add(leaf);
      group.add(pivot);

      const dx = Math.cos(angle);
      const dz = -Math.sin(angle);
      doors.push({
        pivot,
        open: false,
        t: 0,
        closedAngle: angle,
        openAngle: angle - 1.5,
        hingeX,
        hingeZ,
        box: new Box3(
          new Vector3(Math.min(hingeX, hingeX + dx * width) - 0.1, 0, Math.min(hingeZ, hingeZ + dz * width) - 0.1),
          new Vector3(Math.max(hingeX, hingeX + dx * width) + 0.1, 2.1, Math.max(hingeZ, hingeZ + dz * width) + 0.1),
        ),
      });
    };

    makeDoor(-0.45, 5, 0, 0.9); // entrada
    makeDoor(3, -1.6, -Math.PI / 2, 0.8); // suíte master
    makeDoor(5.4, -0.8, 0, 0.8); // banho master
    makeDoor(2, 1.6, 0, 0.9); // suíte 2
    makeDoor(-3.4, 1, -Math.PI / 2, 0.9); // suíte 3
    makeDoor(-1, 3.3, -Math.PI / 2, 0.9); // banho social
    makeDoor(-1, 0.6, -Math.PI / 2, 0.9); // hall

    // ---- mobília ----
    furnitureMode = true;

    // sala
    solid(2.7, 0.42, 0.98, -4.6, 0.21, -1.15, materials.fabric);
    solid(2.7, 0.62, 0.24, -4.6, 0.73, -0.72, materials.fabric);
    solid(0.28, 0.5, 0.98, -6.06, 0.46, -1.15, materials.fabric);
    solid(0.28, 0.5, 0.98, -3.14, 0.46, -1.15, materials.fabric);

    const rug = new Mesh(new BoxGeometry(3.6, 0.02, 2.6), materials.fabric2);
    rug.position.set(-4.5, 0.01, -2.2);
    rug.receiveShadow = true;
    group.add(rug);
    furniture.push(rug);

    solid(1.05, 0.34, 0.6, -4.5, 0.17, -2.5, materials.wood2);
    solid(2.0, 2.3, 0.1, -4.6, 1.15, -0.06, materials.wood2, false); // painel de TV
    solid(1.5, 0.85, 0.05, -4.6, 1.35, -0.12, materials.tv, false);
    solid(1.7, 0.76, 0.95, -2.1, 0.38, -3.5, materials.wood2); // mesa de jantar
    for (let i = 0; i < 6; i++) {
      solid(0.42, 0.88, 0.42, -2.9 + (i % 3) * 0.8, 0.44, -3.5 + (i < 3 ? -0.75 : 0.75), materials.fabric2);
    }

    const plant = new Mesh(new ConeGeometry(0.42, 1.5, 8), materials.green);
    plant.position.set(-6.5, 0.9, -4.4);
    plant.castShadow = true;
    group.add(plant);
    furniture.push(plant);
    furnitureColliders.push(new Box3(new Vector3(-6.9, 0, -4.8), new Vector3(-6.1, 1.7, -4.0)));

    // cozinha
    solid(3.6, 0.92, 0.62, 0.95, 0.46, -4.62, materials.counter);
    solid(3.6, 0.7, 0.35, 0.95, 1.92, -4.76, materials.white, false);
    solid(2.0, 0.92, 0.62, 1.0, 0.46, -2.6, materials.counter); // ilha
    solid(0.72, 1.9, 0.7, 2.55, 0.95, -4.5, materials.dark); // geladeira

    // suíte master
    solid(1.93, 0.5, 2.03, 5.0, 0.3, -3.1, materials.white);
    solid(1.93, 0.35, 0.16, 5.0, 0.85, -4.05, materials.fabric2);
    solid(0.5, 0.45, 0.45, 3.85, 0.22, -4.1, materials.wood2);
    solid(0.5, 0.45, 0.45, 6.15, 0.22, -4.1, materials.wood2);

    // suíte 2
    solid(1.58, 0.5, 1.98, 3.6, 0.3, 3.6, materials.white);
    solid(1.2, 0.74, 0.55, 6.2, 0.37, 2.3, materials.wood2);

    // suíte 3 / home office
    solid(1.6, 0.74, 0.7, -5.8, 0.37, 1.0, materials.wood2);
    solid(0.9, 1.9, 0.32, -3.75, 0.95, 4.6, materials.wood2);
    solid(1.7, 0.42, 0.9, -6.0, 0.21, 4.2, materials.fabric);

    // banhos
    solid(1.6, 0.86, 0.5, -2.2, 0.43, 4.6, materials.counter);
    solid(1.6, 0.86, 0.5, 6.0, 0.43, 1.2, materials.counter);

    // varanda gourmet
    solid(0.7, 0.72, 0.7, -2.0, 0.36, -6.1, materials.wood2);
    solid(0.4, 0.8, 0.4, -2.9, 0.4, -6.2, materials.dark);
    solid(0.4, 0.8, 0.4, -1.2, 0.4, -6.2, materials.dark);
    solid(1.1, 1.2, 0.6, -1.4, 0.6, -5.4, materials.dark); // churrasqueira

    const balconyPlant = new Mesh(new ConeGeometry(0.4, 1.3, 8), materials.green);
    balconyPlant.position.set(-6.5, 0.8, -6.3);
    balconyPlant.castShadow = true;
    group.add(balconyPlant);
    furniture.push(balconyPlant);

    // quadros — o detalhe que faz a sala parecer habitada
    const artwork = (x: number, z: number, rotationY: number, w: number, h: number, c1: string, c2: string): void => {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 96;
      const g = canvas.getContext("2d")!;
      const gradient = g.createLinearGradient(0, 0, 128, 96);
      gradient.addColorStop(0, c1);
      gradient.addColorStop(1, c2);
      g.fillStyle = gradient;
      g.fillRect(0, 0, 128, 96);
      g.fillStyle = "rgba(255,255,255,.14)";
      for (let i = 0; i < 5; i++) g.fillRect(Math.random() * 110, Math.random() * 80, 18, 10);

      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;

      const frame = solid(w + 0.1, h + 0.1, 0.05, x, 1.55, z, materials.wood2, false);
      frame.rotation.y = rotationY;

      const canvasMesh = new Mesh(
        new PlaneGeometry(w, h),
        new MeshStandardMaterial({ map: texture, roughness: 0.9 }),
      );
      canvasMesh.position.set(x, 1.55, z);
      canvasMesh.rotation.y = rotationY;
      canvasMesh.translateZ(0.035);
      group.add(canvasMesh);
      furniture.push(canvasMesh);
    };

    artwork(-6.92, -2.5, Math.PI / 2, 1.5, 0.9, "#c96f3a", "#2b3a4d");
    artwork(5, -4.9, 0, 1.3, 0.8, "#3a6f52", "#d8c9a5");
    artwork(-6.92, 2.6, Math.PI / 2, 1.1, 0.8, "#7a4a6f", "#e0d9c8");

    for (const [x, z] of [
      [-6.35, -4.85],
      [-1.75, -4.85],
    ]) {
      const curtain = new Mesh(
        new PlaneGeometry(0.95, 2.5),
        new MeshStandardMaterial({
          color: 0xded7c9,
          transparent: true,
          opacity: 0.92,
          side: DoubleSide,
          roughness: 1,
        }),
      );
      curtain.position.set(x, 1.28, z);
      group.add(curtain);
      furniture.push(curtain);
    }

    furnitureMode = false;

    // ---- luzes ----
    const hemi = new HemisphereLight(0xdfeaf5, 0x2a2620, 0.55);
    group.add(hemi);

    const sun = new DirectionalLight(0xfff2dd, 3.0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 3;
    group.add(sun, sun.target);

    const nightLights: PointLight[] = [];
    for (const [x, z] of [
      [-4.5, -2],
      [1, -3.2],
      [5, -2.9],
      [0, 2],
      [3.6, 3.4],
      [-5.2, 2.4],
    ]) {
      const light = new PointLight(0xffd9a0, 0, 9, 2);
      light.position.set(x, CEILING_HEIGHT - 0.18, z);
      group.add(light);
      nightLights.push(light);

      const fixture = new Mesh(
        new CylinderGeometry(0.14, 0.14, 0.05, 14),
        new MeshStandardMaterial({ color: 0xf8f4ea, emissive: 0xffe6b8, emissiveIntensity: 0.25 }),
      );
      fixture.position.set(x, CEILING_HEIGHT - 0.04, z);
      group.add(fixture);
    }

    return {
      group,
      colliders,
      furnitureColliders,
      furniture,
      ceilings: [ceiling, balconyCeiling],
      doors,
      sun,
      hemi,
      nightLights,
      materials,
    };
  }

  override dispose(): void {
    this.exit();
  }
}
