import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/**
 * DepthPlane — renderiza uma foto plana sobre um plano subdividido em 3D,
 * deslocando vértices por um mapa de profundidade. O resultado é o efeito
 * "Facebook 3D Photo": câmera orbita sutilmente e a cena ganha paralaxe.
 *
 * Não substitui um panorama 360° de verdade — rotação útil fica em ~±20° de
 * yaw e ~±12° de pitch antes de bordas começarem a esticar visivelmente.
 */

const VERTEX_SHADER = /* glsl */ `
  uniform sampler2D depthMap;
  uniform float displacementScale;
  uniform float aspect;       // width / height da foto
  varying vec2 vUv;

  void main() {
    vUv = uv;
    // Depth Anything devolve "near = claro, far = escuro" (após normalização).
    // Sample da luminância (G basta porque é grayscale).
    float depth = texture2D(depthMap, uv).g;
    // Inverte: longe empurra para trás, perto fica adiante.
    float displacement = (1.0 - depth) * displacementScale;
    vec3 newPos = position + normal * -displacement;
    // Mantém proporção da foto: o plano tem 2x2, escalamos X por aspect.
    newPos.x *= aspect;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPos, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D colorMap;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(colorMap, vUv);
    gl_FragColor = c;
  }
`;

interface DepthPlaneProps {
  colorUrl: string;
  depthUrl: string;
  /** 0..1, intensidade do deslocamento. 0.35 é um bom default. */
  displacementScale?: number;
  /** Limita o orbit yaw (graus). */
  maxYaw?: number;
  /** Limita o orbit pitch (graus). */
  maxPitch?: number;
  /** Sensibilidade do drag — graus por pixel. */
  dragSensitivity?: number;
  onReady?: () => void;
}

export default function DepthPlane({
  colorUrl,
  depthUrl,
  displacementScale = 0.35,
  maxYaw = 22,
  maxPitch = 14,
  dragSensitivity = 0.18,
  onReady,
}: DepthPlaneProps) {
  const { camera, gl } = useThree();

  // Texturas (memoizadas por URL)
  const colorTex = useMemo(() => {
    const t = new THREE.TextureLoader().load(colorUrl, () => {
      t.colorSpace = THREE.SRGBColorSpace;
    });
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [colorUrl]);

  const depthTex = useMemo(() => {
    const t = new THREE.TextureLoader().load(depthUrl);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  }, [depthUrl]);

  // Aspect ratio derivado da textura assim que carregar
  const aspectRef = useRef<number>(16 / 9);
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (img.naturalWidth && img.naturalHeight) {
        aspectRef.current = img.naturalWidth / img.naturalHeight;
        if (matRef.current) {
          matRef.current.uniforms.aspect.value = aspectRef.current;
          matRef.current.needsUpdate = true;
        }
        onReady?.();
      }
    };
    img.src = colorUrl;
  }, [colorUrl, onReady]);

  const matRef = useRef<THREE.ShaderMaterial>(null);

  // Estado de orbit + alvo (yaw/pitch em graus)
  const orbit = useRef({ yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0, autoT: 0 });
  const drag = useRef({ down: false, x: 0, y: 0 });

  useEffect(() => {
    const dom = gl.domElement;
    dom.style.touchAction = "none";

    const onDown = (e: PointerEvent) => {
      drag.current.down = true;
      drag.current.x = e.clientX;
      drag.current.y = e.clientY;
      try { dom.setPointerCapture(e.pointerId); } catch { /* noop */ }
    };
    const onMove = (e: PointerEvent) => {
      // Quando idle, paralaxe sutil pela posição do mouse
      if (!drag.current.down) {
        const rect = dom.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        orbit.current.targetYaw = nx * maxYaw * 0.45;
        orbit.current.targetPitch = -ny * maxPitch * 0.45;
        return;
      }
      const dx = e.clientX - drag.current.x;
      const dy = e.clientY - drag.current.y;
      drag.current.x = e.clientX;
      drag.current.y = e.clientY;
      orbit.current.targetYaw = THREE.MathUtils.clamp(
        orbit.current.targetYaw + dx * dragSensitivity,
        -maxYaw,
        maxYaw,
      );
      orbit.current.targetPitch = THREE.MathUtils.clamp(
        orbit.current.targetPitch - dy * dragSensitivity,
        -maxPitch,
        maxPitch,
      );
    };
    const onUp = (e: PointerEvent) => {
      drag.current.down = false;
      try { dom.releasePointerCapture(e.pointerId); } catch { /* noop */ }
    };
    const onLeave = () => {
      orbit.current.targetYaw = 0;
      orbit.current.targetPitch = 0;
    };

    // Keyboard (WASD / arrows)
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => keys.add(e.key.toLowerCase());
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());

    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointercancel", onUp);
    dom.addEventListener("pointerleave", onLeave);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    let raf = 0;
    const tickKeys = () => {
      const step = 0.9;
      if (keys.has("a") || keys.has("arrowleft"))
        orbit.current.targetYaw = Math.max(-maxYaw, orbit.current.targetYaw - step);
      if (keys.has("d") || keys.has("arrowright"))
        orbit.current.targetYaw = Math.min(maxYaw, orbit.current.targetYaw + step);
      if (keys.has("w") || keys.has("arrowup"))
        orbit.current.targetPitch = Math.min(maxPitch, orbit.current.targetPitch + step);
      if (keys.has("s") || keys.has("arrowdown"))
        orbit.current.targetPitch = Math.max(-maxPitch, orbit.current.targetPitch - step);
      raf = requestAnimationFrame(tickKeys);
    };
    raf = requestAnimationFrame(tickKeys);

    return () => {
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointercancel", onUp);
      dom.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      cancelAnimationFrame(raf);
    };
  }, [gl, maxYaw, maxPitch, dragSensitivity]);

  // Animação suave + auto-pan idle
  useFrame((_state, dt) => {
    const o = orbit.current;
    // Lerp suave para o alvo
    const k = Math.min(1, dt * 5);
    o.yaw += (o.targetYaw - o.yaw) * k;
    o.pitch += (o.targetPitch - o.pitch) * k;

    // Posição da câmera orbitando o plano (que está em z=0)
    const radius = 2.4;
    const yawRad = THREE.MathUtils.degToRad(o.yaw);
    const pitchRad = THREE.MathUtils.degToRad(o.pitch);
    camera.position.x = Math.sin(yawRad) * radius;
    camera.position.y = Math.sin(pitchRad) * radius;
    camera.position.z = Math.cos(yawRad) * Math.cos(pitchRad) * radius;
    camera.lookAt(0, 0, 0);
  });

  const uniforms = useMemo(
    () => ({
      colorMap: { value: colorTex },
      depthMap: { value: depthTex },
      displacementScale: { value: displacementScale },
      aspect: { value: aspectRef.current },
    }),
    [colorTex, depthTex, displacementScale],
  );

  // Plano subdividido — mais segmentos = paralaxe mais suave, mas mais GPU.
  // 200×200 é um bom equilíbrio em devices modernos.
  return (
    <mesh>
      <planeGeometry args={[2, 2, 220, 220]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        transparent={false}
      />
    </mesh>
  );
}
