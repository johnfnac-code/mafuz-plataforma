/**
 * Ponte React ↔ WorldEngine.
 *
 * O motor three.js roda fora do ciclo de render do React (loop próprio, estado
 * mutável, buffers reutilizados). Este hook faz três coisas e nada mais: cria o
 * motor uma vez, espelha o `WorldSnapshot` em estado React e encaminha os
 * avisos do motor para o toaster do site.
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { WorldEngine, type WorldEngineOptions } from "@/lib/world3d/engine/WorldEngine";
import type { WorldSnapshot } from "@/lib/world3d/types";

export interface UseWorldEngineResult {
  engine: WorldEngine | null;
  snapshot: WorldSnapshot | null;
}

export const useWorldEngine = (
  containerRef: React.RefObject<HTMLElement>,
  options: WorldEngineOptions = {},
): UseWorldEngineResult => {
  const [engine, setEngine] = useState<WorldEngine | null>(null);
  const [snapshot, setSnapshot] = useState<WorldSnapshot | null>(null);

  // As opções só valem no boot; guardá-las numa ref evita recriar o mundo
  // inteiro se o objeto literal mudar de identidade num re-render.
  const optionsRef = useRef(options);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const instance = new WorldEngine(container, optionsRef.current);
    setEngine(instance);

    const unsubscribeSnapshot = instance.subscribe(setSnapshot);
    const unsubscribeToast = instance.onToast((message) => toast(message));

    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(container);

    return () => {
      observer.disconnect();
      unsubscribeSnapshot();
      unsubscribeToast();
      instance.dispose();
      setEngine(null);
      setSnapshot(null);
    };
  }, [containerRef]);

  return { engine, snapshot };
};
