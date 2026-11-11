/**
 * Atmosfera reativa ao clima e à hora: chuva e estrelas.
 *
 * As partículas seguem a câmera em vez de cobrir o mundo inteiro — 3.200 gotas
 * num volume de 260 m dão a mesma leitura visual de uma tempestade global por
 * uma fração do custo. Só aparecem quando o serviço de clima reporta chuva de
 * verdade no ponto onde o usuário está.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Points,
  PointsMaterial,
} from "three";

import { WorldLayer, type WorldContext } from "../types";

const RAIN_COUNT = 3200;
const RAIN_SPREAD = 260;
const RAIN_HEIGHT = 150;

const STAR_COUNT = 1500;
const STAR_RADIUS = 88000;

export class AtmosphereLayer extends WorldLayer {
  private readonly rain: Points;
  private readonly rainGeometry = new BufferGeometry();
  private readonly rainMaterial: PointsMaterial;

  private readonly stars: Points;
  private readonly starGeometry = new BufferGeometry();
  private readonly starMaterial: PointsMaterial;

  constructor(ctx: WorldContext) {
    super(ctx);

    const rainPositions = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * RAIN_SPREAD;
      rainPositions[i * 3 + 1] = Math.random() * RAIN_HEIGHT;
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * RAIN_SPREAD;
    }
    this.rainGeometry.setAttribute("position", new BufferAttribute(rainPositions, 3));
    this.rainMaterial = new PointsMaterial({
      color: 0xaac8dd,
      size: 1.4,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.rain = new Points(this.rainGeometry, this.rainMaterial);
    this.rain.visible = false;
    this.rain.frustumCulled = false;
    ctx.scene.add(this.rain);

    // Estrelas numa semiesfera fixa em volta da câmera.
    const starPositions = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const azimuth = Math.random() * Math.PI * 2;
      const elevation = Math.asin(Math.random());
      starPositions[i * 3] = STAR_RADIUS * Math.cos(elevation) * Math.sin(azimuth);
      starPositions[i * 3 + 1] = STAR_RADIUS * Math.sin(elevation);
      starPositions[i * 3 + 2] = STAR_RADIUS * Math.cos(elevation) * Math.cos(azimuth);
    }
    this.starGeometry.setAttribute("position", new BufferAttribute(starPositions, 3));
    this.starMaterial = new PointsMaterial({
      color: 0xdfe9ff,
      size: 1.7,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.stars = new Points(this.starGeometry, this.starMaterial);
    this.stars.frustumCulled = false;
    ctx.scene.add(this.stars);
  }

  override update(dt: number): void {
    const { camera, state } = this.ctx;

    // ---- chuva ----
    const raining = state.precipitation > 0 && state.mode !== "interior";
    this.rain.visible = raining;
    if (raining) {
      this.rain.position.set(camera.position.x, camera.position.y - 40, camera.position.z);
      const positions = this.rainGeometry.attributes.position.array as Float32Array;
      const fall = (46 + state.precipitation * 10) * dt;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const y = i * 3 + 1;
        positions[y] -= fall;
        if (positions[y] < 0) positions[y] = RAIN_HEIGHT;
      }
      this.rainGeometry.attributes.position.needsUpdate = true;
    }

    // ---- estrelas ----
    this.stars.position.copy(camera.position);
    const daylight = MathUtils.smoothstep(this.ctx.getSun().elevation, -0.09, 0.35);
    this.starMaterial.opacity = (1 - daylight) * (1 - state.cloudCover / 100) * 0.95;
    this.stars.visible = this.starMaterial.opacity > 0.03 && state.mode !== "interior";
  }

  override dispose(): void {
    this.ctx.scene.remove(this.rain, this.stars);
    this.rainGeometry.dispose();
    this.rainMaterial.dispose();
    this.starGeometry.dispose();
    this.starMaterial.dispose();
  }
}
