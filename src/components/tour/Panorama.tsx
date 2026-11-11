import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/**
 * Panorama equirretangular — esfera invertida com a foto 360° por dentro.
 * Fade-in suave quando troca de imagem.
 */
export function Panorama({ url }: { url: string }) {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const texture = useMemo(() => {
    const t = new THREE.TextureLoader().load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [url]);

  useEffect(() => {
    if (!matRef.current) return;
    matRef.current.opacity = 0;
    matRef.current.transparent = true;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 450);
      if (matRef.current) matRef.current.opacity = k;
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [texture]);

  return (
    <mesh scale={[-1, 1, 1]}>
      <sphereGeometry args={[50, 64, 40]} />
      <meshBasicMaterial ref={matRef} map={texture} side={THREE.BackSide} transparent />
    </mesh>
  );
}

/**
 * Controle drag-to-look para panoramas 360°. Câmera fica em origem e olha em
 * direção a um alvo derivado de lon/lat. Suporta mouse, touch, WASD e setas.
 */
export function PanoramaLookControls({
  resetKey,
  onYawChange,
  externalYaw,
}: {
  resetKey?: string;
  onYawChange?: (lon: number, lat: number) => void;
  externalYaw?: { lon: number; lat: number } | null;
}) {
  const { camera, gl } = useThree();
  const state = useRef({ down: false, x: 0, y: 0, lon: 180, lat: 0, autoRotate: true });

  useEffect(() => { state.current.autoRotate = true; state.current.lat = 0; }, [resetKey]);

  useEffect(() => {
    if (!externalYaw) return;
    state.current.lon = externalYaw.lon;
    state.current.lat = externalYaw.lat;
    state.current.autoRotate = false;
  }, [externalYaw]);

  useEffect(() => {
    const dom = gl.domElement;
    dom.style.touchAction = "none";

    const onDown = (e: PointerEvent) => {
      state.current.down = true;
      state.current.autoRotate = false;
      state.current.x = e.clientX;
      state.current.y = e.clientY;
      try { dom.setPointerCapture(e.pointerId); } catch { /* noop */ }
    };
    const onMove = (e: PointerEvent) => {
      if (!state.current.down) return;
      const dx = e.clientX - state.current.x;
      const dy = e.clientY - state.current.y;
      state.current.x = e.clientX;
      state.current.y = e.clientY;
      state.current.lon -= dx * 0.25;
      state.current.lat = Math.max(-85, Math.min(85, state.current.lat + dy * 0.25));
      onYawChange?.(state.current.lon, state.current.lat);
    };
    const onUp = (e: PointerEvent) => {
      state.current.down = false;
      try { dom.releasePointerCapture(e.pointerId); } catch { /* noop */ }
    };

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => keys.add(e.key.toLowerCase());
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    let raf = 0;
    const tick = () => {
      const speed = 1.6;
      let changed = false;
      if (keys.has("a") || keys.has("arrowleft")) { state.current.lon += speed; state.current.autoRotate = false; changed = true; }
      if (keys.has("d") || keys.has("arrowright")) { state.current.lon -= speed; state.current.autoRotate = false; changed = true; }
      if (keys.has("w") || keys.has("arrowup")) { state.current.lat = Math.min(85, state.current.lat + speed); state.current.autoRotate = false; changed = true; }
      if (keys.has("s") || keys.has("arrowdown")) { state.current.lat = Math.max(-85, state.current.lat - speed); state.current.autoRotate = false; changed = true; }
      if (changed) onYawChange?.(state.current.lon, state.current.lat);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointercancel", onUp);
    return () => {
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      cancelAnimationFrame(raf);
    };
  }, [gl, onYawChange]);

  useFrame(() => {
    if (state.current.autoRotate) state.current.lon += 0.04;
    const phi = THREE.MathUtils.degToRad(90 - state.current.lat);
    const theta = THREE.MathUtils.degToRad(state.current.lon);
    const target = new THREE.Vector3(
      500 * Math.sin(phi) * Math.cos(theta),
      500 * Math.cos(phi),
      500 * Math.sin(phi) * Math.sin(theta),
    );
    camera.lookAt(target);
  });
  return null;
}
