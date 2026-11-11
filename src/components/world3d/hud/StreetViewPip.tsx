/**
 * Street View sincronizado com a posição do usuário no modo rua.
 *
 * A janela picture-in-picture segue a câmera do mundo 3D: o corretor caminha
 * pelos tiles e vê, ao lado, a fotografia real da mesma esquina. A sincronia é
 * amostrada (não por frame) porque cada `setPosition` dispara requisição.
 */

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import { loadGoogleMapsJs } from "@/lib/world3d/services/mapsJs";
import type { WorldEngine } from "@/lib/world3d/engine/WorldEngine";

import { Panel } from "./primitives";

/** Intervalo de sincronia e deslocamento mínimo para valer uma atualização. */
const SYNC_INTERVAL_MS = 1500;
const MIN_MOVE_DEG = 0.00003; // ~3 m

export const StreetViewPip = ({ engine, onClose }: { engine: WorldEngine; onClose: () => void }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const panoramaRef = useRef<google.maps.StreetViewPanorama | null>(null);
  const lastRef = useRef<{ lat: number; lon: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    const sync = () => {
      const { lat, lon, heading } = engine.getCameraLocation();
      const last = lastRef.current;
      if (
        last &&
        Math.abs(last.lat - lat) < MIN_MOVE_DEG &&
        Math.abs(last.lon - lon) < MIN_MOVE_DEG
      ) {
        return;
      }
      lastRef.current = { lat, lon };
      panoramaRef.current?.setPosition({ lat, lng: lon });
      panoramaRef.current?.setPov({ heading, pitch: 0 });
    };

    loadGoogleMapsJs()
      .then((maps) => {
        if (cancelled || !hostRef.current) return;
        const { lat, lon, heading } = engine.getCameraLocation();
        panoramaRef.current = new maps.StreetViewPanorama(hostRef.current, {
          position: { lat, lng: lon },
          pov: { heading, pitch: 0 },
          addressControl: false,
          fullscreenControl: false,
          zoomControl: false,
          motionTracking: false,
          motionTrackingControl: false,
          linksControl: true,
        });
        lastRef.current = { lat, lon };
        timer = window.setInterval(sync, SYNC_INTERVAL_MS);
      })
      .catch(() => {
        if (!cancelled) setError("Não consegui carregar o Street View (Maps JavaScript API ativa?)");
      });

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      panoramaRef.current = null;
    };
  }, [engine]);

  return (
    <Panel className="pointer-events-auto relative h-[224px] w-[340px] max-w-[calc(100vw-1.75rem)] overflow-hidden">
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar Street View"
        className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white hover:bg-black/80"
      >
        <X className="h-3 w-3" />
      </button>
      {error ? (
        <p className="p-4 text-[11.5px] text-[#8fa8bd]">{error}</p>
      ) : (
        <div ref={hostRef} className="h-full w-full" />
      )}
    </Panel>
  );
};
