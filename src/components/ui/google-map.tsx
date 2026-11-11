import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  InfoWindow,
  useMap as useGoogleMap,
  type MapCameraChangedEvent,
} from "@vis.gl/react-google-maps";
import { MarkerClusterer } from "@googlemaps/markerclusterer";

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
// Map ID é obrigatório para AdvancedMarker (recurso novo). Sem ele, o Google
// silenciosamente usa marker clássico e perdemos custom HTML.
// O ID `DEMO_MAP_ID` é provido pelo Google para testes; em produção crie o seu
// em https://console.cloud.google.com/google/maps-apis/studio/maps e troque.
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined) ?? "DEMO_MAP_ID";

export interface GoogleMapProps {
  center?: { lat: number; lng: number } | [number, number];
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  /** Disable user pan/zoom (used for static thumbs). */
  disableInteraction?: boolean;
  /** Hides default UI (zoom controls etc.) — leaves only the map. */
  minimalUI?: boolean;
  /** Make Google's built-in POI icons (restaurantes, escolas, etc.) clickable.
   *  Default false porque o mapa de imóveis tem nossos próprios markers de POI;
   *  o mapa de busca habilita para abrir nosso preview rico no clique. */
  clickableIcons?: boolean;
  onCameraChanged?: (e: MapCameraChangedEvent) => void;
  /** Optional id — required when you want multiple instances to be addressed independently. */
  id?: string;
}

const toLatLng = (c: GoogleMapProps["center"]): google.maps.LatLngLiteral => {
  if (!c) return { lat: -19.919, lng: -43.938 };
  if (Array.isArray(c)) return { lat: c[0], lng: c[1] };
  return c;
};

/**
 * Singleton-style provider — wrapping <APIProvider> around the whole app would
 * be cleaner, but doing it per-map keeps the Leaflet→Google migration scoped to
 * map files only. The SDK dedupes the script load internally so multiple
 * providers don't double-load.
 */
export const GoogleMap = ({
  center,
  zoom = 13,
  minZoom,
  maxZoom,
  className,
  style = { width: "100%", height: "100%" },
  children,
  disableInteraction = false,
  minimalUI = false,
  clickableIcons = false,
  onCameraChanged,
  id,
}: GoogleMapProps) => {
  if (!API_KEY) {
    return (
      <div
        className={className}
        style={{
          ...style,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          textAlign: "center",
          background: "hsl(var(--muted) / 0.4)",
          color: "hsl(var(--muted-foreground))",
          fontSize: 13,
          borderRadius: 12,
        }}
      >
        Configure VITE_GOOGLE_MAPS_API_KEY no <code>.env.local</code> para
        carregar o mapa.
      </div>
    );
  }

  const c = toLatLng(center);

  return (
    <APIProvider apiKey={API_KEY} libraries={["places", "marker"]}>
      <div className={`mapa-mafuz ${className ?? ""}`} style={style}>
        <Map
          mapId={MAP_ID}
          defaultCenter={c}
          defaultZoom={zoom}
          minZoom={minZoom}
          maxZoom={maxZoom}
          gestureHandling={disableInteraction ? "none" : "greedy"}
          disableDefaultUI={minimalUI}
          clickableIcons={clickableIcons}
          onCameraChanged={onCameraChanged}
          id={id}
          style={{ width: "100%", height: "100%" }}
        >
          {children}
        </Map>
      </div>
    </APIProvider>
  );
};

/** Re-export Google's primitives that consumers will need so callers only import from one file. */
export { AdvancedMarker, InfoWindow, useGoogleMap };
export { MarkerClusterer } from "@googlemaps/markerclusterer";

/**
 * Imperative helper: fits the map to a bounds, padded. Mount inside <GoogleMap>.
 * `boundsKey` is a JSON string of the bounds — changing it triggers a re-fit
 * without re-mounting the component.
 */
export const FitBounds = ({
  bounds,
  padding = 60,
  maxZoom,
}: {
  bounds: { north: number; south: number; east: number; west: number } | null;
  padding?: number;
  maxZoom?: number;
}) => {
  const map = useGoogleMap();
  const boundsKey = bounds ? JSON.stringify(bounds) : null;
  useEffect(() => {
    if (!map || !bounds) return;
    const gb = new google.maps.LatLngBounds(
      { lat: bounds.south, lng: bounds.west },
      { lat: bounds.north, lng: bounds.east },
    );
    map.fitBounds(gb, padding);
    if (maxZoom != null) {
      const listener = google.maps.event.addListenerOnce(map, "idle", () => {
        const z = map.getZoom();
        if (z != null && z > maxZoom) map.setZoom(maxZoom);
      });
      return () => google.maps.event.removeListener(listener);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsKey]);
  return null;
};

/**
 * Aplica center+zoom uma única vez quando o mapa termina de carregar.
 * O `<Map defaultCenter defaultZoom>` do vis.gl é "respeitado" no construtor,
 * mas vis.gl tem um `CachedMapStack` global que pode restaurar instâncias
 * antigas entre montagens — e nesse caso o estado de câmera salvo (zoom 1,
 * globo) sobrescreve nosso default. Forçamos via `moveCamera` imperativo no
 * primeiro `idle`, que é quando todos os listeners internos do vis.gl já
 * processaram qualquer restauração de estado.
 */
export const InitialView = ({
  center,
  zoom,
}: {
  center: { lat: number; lng: number };
  zoom: number;
}) => {
  const map = useGoogleMap();
  const appliedRef = useRef(false);
  useEffect(() => {
    if (!map || appliedRef.current) return;
    appliedRef.current = true;
    // Aplica imediatamente E no primeiro idle — cobre tanto o caso normal
    // quanto o de reuso de instância em cache.
    map.moveCamera({ center, zoom });
    const listener = google.maps.event.addListenerOnce(map, "idle", () => {
      const z = map.getZoom();
      if (z != null && Math.abs(z - zoom) > 0.5) {
        map.moveCamera({ center, zoom });
      }
    });
    return () => google.maps.event.removeListener(listener);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  return null;
};

/** Pan + zoom to a position with smooth animation. */
export const FlyTo = ({
  position,
  zoom,
}: {
  position: { lat: number; lng: number } | null;
  zoom?: number;
}) => {
  const map = useGoogleMap();
  useEffect(() => {
    if (!map || !position) return;
    map.panTo(position);
    if (zoom != null) {
      // panTo doesn't zoom; setZoom triggers a smooth tween at most times.
      map.setZoom(zoom);
    }
  }, [map, position?.lat, position?.lng, zoom]);
  return null;
};

/**
 * Headless cluster manager — pass a list of items with { id, position, render }.
 * Renders an AdvancedMarker for each, attached to a MarkerClusterer.
 * `render` returns a HTML string (Google renderers use plain DOM under the hood).
 *
 * Usage pattern is intentionally imperative-ish because @vis.gl's AdvancedMarker
 * doesn't expose the underlying instance via a ref in a way that plays well with
 * external clusterers. So this hook bridges the gap.
 */
export const useMarkerClusterer = () => {
  const map = useGoogleMap();
  const clustererRef = useRef<MarkerClusterer | null>(null);

  useEffect(() => {
    if (!map) return;
    clustererRef.current = new MarkerClusterer({ map, markers: [] });
    return () => {
      clustererRef.current?.clearMarkers();
      clustererRef.current = null;
    };
  }, [map]);

  return clustererRef;
};

/** Computes bounds object from a list of lat/lng. Returns null if empty. */
export const computeBounds = (
  points: Array<{ lat: number; lng: number }>,
  padDeg = 0.01,
) => {
  if (points.length === 0) return null;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  return {
    north: Math.max(...lats) + padDeg,
    south: Math.min(...lats) - padDeg,
    east: Math.max(...lngs) + padDeg,
    west: Math.min(...lngs) - padDeg,
  };
};

export const useGoogleMapsLoaded = () => {
  return typeof window !== "undefined" && !!(window as any).google?.maps;
};

/**
 * Renders a google.maps.Circle imperatively as an overlay on the parent map.
 * Used for our MFI heatmap (one circle per neighborhood, color encodes score).
 */
export const CircleOverlay = ({
  center,
  radius,
  color,
  fillOpacity = 0.28,
  strokeWeight = 1.5,
  onClick,
  tooltip,
}: {
  center: { lat: number; lng: number };
  radius: number;
  color: string;
  fillOpacity?: number;
  strokeWeight?: number;
  onClick?: () => void;
  tooltip?: string;
}) => {
  const map = useGoogleMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map) return;
    const circle = new google.maps.Circle({
      map,
      center,
      radius,
      strokeColor: color,
      strokeOpacity: 0.8,
      strokeWeight,
      fillColor: color,
      fillOpacity,
      clickable: !!onClick,
    });
    circleRef.current = circle;

    const listeners: google.maps.MapsEventListener[] = [];
    if (onClick) {
      listeners.push(circle.addListener("click", onClick));
    }
    if (tooltip) {
      const iw = new google.maps.InfoWindow({ content: tooltip });
      listeners.push(
        circle.addListener("mouseover", (e: google.maps.MapMouseEvent) => {
          if (e.latLng) {
            iw.setPosition(e.latLng);
            iw.open(map);
          }
        }),
      );
      listeners.push(circle.addListener("mouseout", () => iw.close()));
    }

    return () => {
      listeners.forEach((l) => l.remove());
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, center.lat, center.lng, radius, color, fillOpacity, strokeWeight, onClick, tooltip]);

  return null;
};

/** Convenience: render-prop child that fires once `google.maps` is fully loaded. */
export const WhenMapsReady = ({
  children,
}: {
  children: () => ReactNode;
}) => {
  // The APIProvider always renders children after script load when using vis.gl's hooks.
  // This wrapper exists so consumers can defer expensive work explicitly.
  const ready = useGoogleMapsLoaded();
  const memoChildren = useMemo(() => (ready ? children() : null), [ready, children]);
  return <>{memoChildren}</>;
};

export default GoogleMap;
