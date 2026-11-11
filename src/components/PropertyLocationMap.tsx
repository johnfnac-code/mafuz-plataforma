import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  Navigation,
  Dumbbell,
  ShoppingCart,
  Hospital,
  GraduationCap,
  Utensils,
  Trees,
  Search,
  X,
  Clock,
  Car,
  Star,
  Loader2,
  Phone,
  Globe,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { GoogleMap, AdvancedMarker, useGoogleMap } from "@/components/ui/google-map";
import { usePlaceDetails } from "@/components/map/usePlaceDetails";

interface PropertyLocationMapProps {
  propertyId: string;
  coordinates: { lat: number; lng: number };
  address: string;
  propertyTitle: string;
  price?: string;
  wsiScore?: number;
}

interface POICategory {
  key: string;
  label: string;
  icon: typeof Dumbbell;
  color: string;
  type: string;
}

const POI_CATEGORIES: POICategory[] = [
  { key: "gym", label: "Academia", icon: Dumbbell, color: "#f97316", type: "gym" },
  { key: "market", label: "Mercado", icon: ShoppingCart, color: "#22c55e", type: "supermarket" },
  { key: "hospital", label: "Hospital", icon: Hospital, color: "#ef4444", type: "hospital" },
  { key: "school", label: "Escola", icon: GraduationCap, color: "#3b82f6", type: "school" },
  { key: "restaurant", label: "Restaurante", icon: Utensils, color: "#f59e0b", type: "restaurant" },
  { key: "park", label: "Parque", icon: Trees, color: "#06b6d4", type: "park" },
];

interface POI {
  id: string;
  name: string;
  type: string;
  rating?: number;
  reviews?: number;
  position: { lat: number; lng: number };
  category: POICategory;
}

const formatMinutes = (mins?: number) => {
  if (mins == null) return "—";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

const formatDistance = (m?: number) => {
  if (m == null) return "—";
  if (m < 1000) return `${m}m`;
  return `${(m / 1000).toFixed(1)}km`;
};

/**
 * Carrega POIs próximos via legacy PlacesService.nearbySearch (a nova Place class
 * funciona também, mas rating ainda não está totalmente tipado em @types/google.maps).
 *
 * Walk/drive são calculados sob demanda no clique (via DirectionsService), evitando
 * o custo de Distance Matrix upfront para 18 POIs que muitas vezes não são abertos.
 *
 * Hook interno — precisa rodar dentro de um filho de <GoogleMap> pro `useGoogleMap()` resolver.
 */
const usePOIs = (origin: { lat: number; lng: number }) => {
  const map = useGoogleMap();
  const [pois, setPois] = useState<POI[]>([]);
  const [loading, setLoading] = useState(true);
  const fetchedRef = useRef<string>("");

  useEffect(() => {
    if (!map) return;
    const key = `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    if (typeof google === "undefined" || !google.maps?.places) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const service = new google.maps.places.PlacesService(map);

    const fetchCategory = (cat: POICategory) =>
      new Promise<POI[]>((resolve) => {
        service.nearbySearch(
          { location: origin, radius: 1500, type: cat.type },
          (results, status) => {
            if (status !== google.maps.places.PlacesServiceStatus.OK || !results) {
              resolve([]);
              return;
            }
            // Ranking: rating × log10(reviews) — popularity-weighted.
            const sorted = [...results]
              .filter((r) => r.geometry?.location)
              .sort((a, b) => {
                const score = (r: google.maps.places.PlaceResult) =>
                  (r.rating ?? 0) * Math.log10((r.user_ratings_total ?? 1) + 1);
                return score(b) - score(a);
              })
              .slice(0, 3);

            resolve(
              sorted.map((r) => ({
                id: r.place_id || `${cat.key}-${r.name}`,
                name: r.name || cat.label,
                type: cat.label,
                rating: r.rating,
                reviews: r.user_ratings_total,
                position: {
                  lat: r.geometry!.location!.lat(),
                  lng: r.geometry!.location!.lng(),
                },
                category: cat,
              })),
            );
          },
        );
      });

    setLoading(true);
    Promise.all(POI_CATEGORIES.map(fetchCategory))
      .then((lists) => {
        if (cancelled) return;
        setPois(lists.flat());
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setPois([]);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [map, origin.lat, origin.lng]);

  return { pois, loading };
};

interface PlaceTravelTimes {
  walkMin?: number;
  driveMin?: number;
  distanceM?: number;
  loading: boolean;
}

/**
 * Calcula tempo a pé + de carro entre origem e destino via DirectionsService
 * (em vez de Distance Matrix). Mais robusto: se a conta tem Directions habilitado,
 * isso funciona — e Directions é o mesmo SKU que o desenho da rota já usa.
 *
 * Dispara duas chamadas paralelas (uma por modo) só quando há destino selecionado.
 */
const usePlaceTravelTimes = (
  origin: { lat: number; lng: number } | null,
  destination: { lat: number; lng: number } | null,
): PlaceTravelTimes => {
  const [times, setTimes] = useState<PlaceTravelTimes>({ loading: false });

  useEffect(() => {
    if (!origin || !destination) {
      setTimes({ loading: false });
      return;
    }
    if (typeof google === "undefined" || !google.maps) {
      setTimes({ loading: false });
      return;
    }

    setTimes({ loading: true });
    let cancelled = false;
    const ds = new google.maps.DirectionsService();

    const fetchMode = (mode: google.maps.TravelMode) =>
      new Promise<google.maps.DirectionsResult | null>((resolve) => {
        ds.route({ origin, destination, travelMode: mode }, (res, status) => {
          resolve(status === google.maps.DirectionsStatus.OK ? res : null);
        });
      });

    Promise.all([
      fetchMode(google.maps.TravelMode.WALKING),
      fetchMode(google.maps.TravelMode.DRIVING),
    ])
      .then(([walkRes, driveRes]) => {
        if (cancelled) return;
        const walkLeg = walkRes?.routes[0]?.legs[0];
        const driveLeg = driveRes?.routes[0]?.legs[0];
        setTimes({
          walkMin: walkLeg?.duration ? Math.round(walkLeg.duration.value / 60) : undefined,
          driveMin: driveLeg?.duration ? Math.round(driveLeg.duration.value / 60) : undefined,
          distanceM: driveLeg?.distance?.value ?? walkLeg?.distance?.value,
          loading: false,
        });
      })
      .catch(() => {
        if (!cancelled) setTimes({ loading: false });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin?.lat, origin?.lng, destination?.lat, destination?.lng]);

  return times;
};

/**
 * Escuta cliques nos ícones nativos de POI do Google (restaurantes, lojas, escolas
 * que o Google renderiza automaticamente). Quando o usuário clica num desses ícones,
 * `event.placeId` vem preenchido e `event.latLng` traz a posição.
 *
 * Chamamos `event.stop()` pra suprimir o infowindow padrão e propagamos pro state
 * do parent, que abre nosso card rico.
 */
const NativePOIListener = ({
  onPlaceClick,
}: {
  onPlaceClick: (placeId: string, position: { lat: number; lng: number }) => void;
}) => {
  const map = useGoogleMap();
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener("click", (event: google.maps.IconMouseEvent) => {
      if (event.placeId && event.latLng) {
        event.stop();
        onPlaceClick(event.placeId, { lat: event.latLng.lat(), lng: event.latLng.lng() });
      }
    });
    return () => google.maps.event.removeListener(listener);
  }, [map, onPlaceClick]);
  return null;
};

/**
 * Renderiza um polyline da rota do imóvel até um ponto (POI ou endereço custom).
 * Limpa overlay anterior ao desmontar / quando o destino muda.
 */
const RouteOverlay = ({
  origin,
  destination,
  mode = "DRIVING",
  onETA,
}: {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number } | null;
  mode?: "DRIVING" | "WALKING";
  onETA?: (durationMin: number, distanceM: number, via: string) => void;
}) => {
  const map = useGoogleMap();
  useEffect(() => {
    if (!map || !destination) return;
    const renderer = new google.maps.DirectionsRenderer({
      map,
      suppressMarkers: true,
      preserveViewport: true,
      polylineOptions: {
        strokeColor: "#4285F4",
        strokeWeight: 5,
        strokeOpacity: 0.85,
      },
    });
    const ds = new google.maps.DirectionsService();
    ds.route(
      {
        origin,
        destination,
        travelMode: google.maps.TravelMode[mode],
      },
      (res, status) => {
        if (status === "OK" && res) {
          renderer.setDirections(res);
          const leg = res.routes[0]?.legs[0];
          if (leg && onETA) {
            const dur = leg.duration ? Math.round(leg.duration.value / 60) : 0;
            const dist = leg.distance ? leg.distance.value : 0;
            const via = res.routes[0].summary || "rota direta";
            onETA(dur, dist, via);
          }
        }
      },
    );
    return () => {
      renderer.setMap(null);
    };
  }, [map, origin.lat, origin.lng, destination?.lat, destination?.lng, mode, onETA]);
  return null;
};

/**
 * Componente interno — precisa ficar DENTRO do <GoogleMap> para acessar a instância.
 */
type SelectedPlace = {
  source: "poi" | "native" | "search";
  position: { lat: number; lng: number };
  placeId?: string;
  /** Set quando vem de um dos nossos markers categorizados (preenche o card sem rede). */
  marker?: POI;
  /** Set quando vem da search bar — preserva o endereço digitado pra mostrar caso o
   *  Places não devolva detalhes ricos. */
  searchAddress?: string;
};

const MapBody = ({
  origin,
  propertyTitle,
  price,
  wsiScore,
}: {
  origin: { lat: number; lng: number };
  propertyTitle: string;
  price?: string;
  wsiScore?: number;
}) => {
  const map = useGoogleMap();
  const { pois, loading } = usePOIs(origin);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlace | null>(null);
  const [customAddress, setCustomAddress] = useState("");
  const [routeMode, setRouteMode] = useState<"DRIVING" | "WALKING">("DRIVING");
  const [hoursExpanded, setHoursExpanded] = useState(false);

  const placeDetails = usePlaceDetails(selectedPlace?.placeId ?? null);
  const travelTimes = usePlaceTravelTimes(origin, selectedPlace?.position ?? null);

  // Reseta o estado expansível quando o lugar muda.
  useEffect(() => {
    setHoursExpanded(false);
  }, [selectedPlace?.position.lat, selectedPlace?.position.lng]);

  const handleNativePOIClick = useCallback(
    (placeId: string, position: { lat: number; lng: number }) => {
      setSelectedPlace({ source: "native", position, placeId });
    },
    [],
  );

  const handleSearch = () => {
    const query = customAddress.trim();
    if (!query) return;
    const geocoder = new google.maps.Geocoder();
    geocoder.geocode({ address: query }, (results, status) => {
      if (status !== google.maps.GeocoderStatus.OK || !results || !results[0]) return;
      const r = results[0];
      const loc = r.geometry.location;
      const position = { lat: loc.lat(), lng: loc.lng() };
      setSelectedPlace({
        source: "search",
        position,
        placeId: r.place_id,
        searchAddress: r.formatted_address || query,
      });
      // Centraliza a tela mostrando origem + destino — assim o usuário VÊ o resultado
      // sem precisar arrastar o mapa.
      if (map) {
        const bounds = new google.maps.LatLngBounds();
        bounds.extend(origin);
        bounds.extend(position);
        map.fitBounds(bounds, 100);
      }
    });
  };

  const handleClearSearch = () => {
    setCustomAddress("");
    if (selectedPlace?.source === "search") setSelectedPlace(null);
  };

  const closeCard = () => setSelectedPlace(null);

  // Pin do imóvel (estilo dourado, igual ao /mapa)
  const propertyColor = wsiScore != null
    ? wsiScore >= 85 ? "hsl(142, 71%, 45%)"
    : wsiScore >= 70 ? "hsl(40, 5%, 55%)"
    : wsiScore >= 55 ? "hsl(40, 5%, 60%)"
    : "hsl(0, 70%, 60%)"
    : "hsl(40,5%,55%)";

  // Dados de exibição unificados — combina o que sabemos do marker (se houver)
  // com o que veio do Places API. Marker info ganha prioridade pra evitar piscar
  // valores na carga.
  const displayName =
    selectedPlace?.marker?.name
    ?? placeDetails.name
    ?? selectedPlace?.searchAddress
    ?? (placeDetails.loading ? "Carregando…" : "Local sem nome");
  const displayType =
    selectedPlace?.marker?.type
    ?? placeDetails.typeLabel
    ?? (selectedPlace?.source === "search" ? "Endereço" : undefined);
  const displayTypeColor = selectedPlace?.marker?.category.color ?? "hsl(var(--primary))";
  const displayRating = selectedPlace?.marker?.rating ?? placeDetails.rating;
  const displayReviews = selectedPlace?.marker?.reviews ?? placeDetails.reviews;
  const displayAddress = placeDetails.formattedAddress ?? selectedPlace?.searchAddress;
  return (
    <>
      {/* Property marker — estilo "price pin" igual /mapa */}
      <AdvancedMarker position={origin}>
        <div
          style={{
            background: propertyColor,
            color: "white",
            padding: "6px 12px",
            borderRadius: 20,
            fontSize: 12,
            fontWeight: 700,
            whiteSpace: "nowrap",
            boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
            border: "2px solid white",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <MapPin size={12} />
          {price ?? propertyTitle.slice(0, 16)}
        </div>
      </AdvancedMarker>

      {/* Nossos POI markers categorizados */}
      {pois.map((poi) => {
        const Icon = poi.category.icon;
        const isActive =
          selectedPlace?.source === "poi" && selectedPlace.marker?.id === poi.id;
        return (
          <AdvancedMarker
            key={poi.id}
            position={poi.position}
            onClick={() => {
              if (isActive) {
                setSelectedPlace(null);
              } else {
                setSelectedPlace({
                  source: "poi",
                  position: poi.position,
                  placeId: poi.id,
                  marker: poi,
                });
              }
            }}
          >
            <div
              style={{
                width: isActive ? 36 : 30,
                height: isActive ? 36 : 30,
                borderRadius: "50%",
                background: poi.category.color,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "2px solid white",
                boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
                cursor: "pointer",
                transition: "transform 0.15s",
              }}
            >
              <Icon size={16} color="white" />
            </div>
          </AdvancedMarker>
        );
      })}

      {/* Listener pros ícones nativos do Google (restaurantes, lojas, etc.) */}
      <NativePOIListener onPlaceClick={handleNativePOIClick} />

      {/* Marker visual pra busca por endereço (Google não renderiza nada nativamente
          quando você geocodifica um endereço) */}
      {selectedPlace?.source === "search" && (
        <AdvancedMarker position={selectedPlace.position}>
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: "50%",
              background: "#4285F4",
              border: "3px solid white",
              boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
            }}
          />
        </AdvancedMarker>
      )}

      {/* Route polyline — desenha do imóvel até o lugar selecionado, qualquer fonte */}
      {selectedPlace && (
        <RouteOverlay
          origin={origin}
          destination={selectedPlace.position}
          mode={routeMode}
        />
      )}

      {/* Loading overlay enquanto os POIs categorizados carregam */}
      {loading && (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(255,255,255,0.95)",
            padding: "6px 14px",
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 500,
            color: "#666",
            display: "flex",
            alignItems: "center",
            gap: 6,
            boxShadow: "0 2px 10px rgba(0,0,0,0.1)",
            zIndex: 10,
          }}
        >
          <Loader2 size={12} className="animate-spin" />
          Buscando estabelecimentos próximos…
        </div>
      )}

      {/* Card unificado — mesma estrutura para POI marker, ícone nativo e busca */}
      <AnimatePresence>
        {selectedPlace && (
          <motion.div
            key={`${selectedPlace.source}-${selectedPlace.position.lat}-${selectedPlace.position.lng}`}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="absolute left-3 top-3 z-[10] w-80 max-h-[calc(100%-96px)] bg-white rounded-xl overflow-hidden shadow-xl border border-gray-100 flex flex-col"
          >
            {/* Photo header */}
            <div className="relative h-32 flex-shrink-0 bg-gray-100">
              {placeDetails.photoUrl ? (
                <img
                  src={placeDetails.photoUrl}
                  alt={displayName}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              ) : placeDetails.loading ? (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-gray-400 animate-spin" />
                </div>
              ) : (
                <div
                  className="absolute inset-0 flex items-center justify-center"
                  style={{
                    background: selectedPlace.marker
                      ? `linear-gradient(135deg, ${selectedPlace.marker.category.color}55, ${selectedPlace.marker.category.color})`
                      : "linear-gradient(135deg, hsl(40,5%,75%), hsl(40,5%,55%))",
                  }}
                >
                  {selectedPlace.marker ? (
                    <selectedPlace.marker.category.icon size={44} color="white" strokeWidth={1.5} />
                  ) : (
                    <MapPin size={44} color="white" strokeWidth={1.5} />
                  )}
                </div>
              )}
              <button
                onClick={closeCard}
                className="absolute right-2 top-2 w-7 h-7 rounded-none bg-white/95 hover:bg-white shadow-md flex items-center justify-center transition-colors"
                aria-label="Fechar"
              >
                <X className="w-3.5 h-3.5 text-gray-700" />
              </button>
              {displayType && (
                <div className="absolute left-2 bottom-2 flex items-center gap-1.5 px-2 py-1 bg-white/95 backdrop-blur-sm rounded-none text-[10px] font-medium text-gray-700 shadow-sm">
                  <div className="w-2 h-2 rounded-none" style={{ background: displayTypeColor }} />
                  {displayType}
                </div>
              )}
            </div>

            {/* Body */}
            <div className="p-3 overflow-y-auto">
              <h4 className="font-semibold text-foreground text-sm leading-tight">{displayName}</h4>

              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                {displayRating != null && (
                  <div className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                    <span className="text-xs font-semibold text-foreground">{displayRating.toFixed(1)}</span>
                    {displayReviews != null && (
                      <span className="text-xs text-muted-foreground">({displayReviews})</span>
                    )}
                  </div>
                )}
                {placeDetails.priceLevel != null && placeDetails.priceLevel > 0 && (
                  <span className="text-xs font-semibold text-green-700">
                    {"$".repeat(placeDetails.priceLevel)}
                    <span className="text-gray-300">{"$".repeat(4 - placeDetails.priceLevel)}</span>
                  </span>
                )}
                {placeDetails.openNow != null && (
                  <span
                    className={`text-xs font-medium ${placeDetails.openNow ? "text-green-600" : "text-red-500"}`}
                  >
                    {placeDetails.openNow ? "Aberto agora" : "Fechado"}
                  </span>
                )}
              </div>

              {displayAddress && (
                <div className="flex items-start gap-2 mt-3 text-xs text-muted-foreground">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  <span className="leading-snug">{displayAddress}</span>
                </div>
              )}

              {placeDetails.phone && (
                <a
                  href={`tel:${placeDetails.phone.replace(/\s/g, "")}`}
                  className="flex items-center gap-2 mt-2 text-xs text-blue-600 hover:underline"
                >
                  <Phone className="w-3.5 h-3.5 flex-shrink-0" />
                  {placeDetails.phone}
                </a>
              )}

              {placeDetails.website && (
                <a
                  href={placeDetails.website}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 mt-2 text-xs text-blue-600 hover:underline"
                >
                  <Globe className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="truncate">
                    {(() => {
                      try {
                        return new URL(placeDetails.website).hostname.replace(/^www\./, "");
                      } catch {
                        return placeDetails.website;
                      }
                    })()}
                  </span>
                </a>
              )}

              {placeDetails.weekdayHours && placeDetails.weekdayHours.length > 0 && (
                <div className="mt-2">
                  <button
                    onClick={() => setHoursExpanded((v) => !v)}
                    className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{hoursExpanded ? "Ocultar horários" : "Ver horários"}</span>
                  </button>
                  {hoursExpanded && (
                    <motion.ul
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      className="mt-1.5 pl-5 text-[11px] text-muted-foreground space-y-0.5"
                    >
                      {placeDetails.weekdayHours.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </motion.ul>
                  )}
                </div>
              )}

              {/* A partir do imóvel — distância + walk/drive vindos do DirectionsService
                  on-demand pro lugar selecionado (independe da fonte do clique). */}
              <div className="mt-3 pt-3 border-t border-gray-100">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">A partir do imóvel</span>
                  <span className="text-xs font-medium text-foreground ml-auto">
                    {travelTimes.loading ? (
                      <Loader2 className="w-3 h-3 animate-spin text-gray-400" />
                    ) : (
                      formatDistance(travelTimes.distanceM)
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 text-center p-2 bg-gray-50 rounded-lg">
                    <Clock className="w-3.5 h-3.5 text-gray-400 mx-auto mb-1" />
                    <span className="text-[10px] text-gray-500 block">A pé</span>
                    <span className="text-xs font-medium">
                      {travelTimes.loading ? "…" : formatMinutes(travelTimes.walkMin)}
                    </span>
                  </div>
                  <div className="flex-1 text-center p-2 bg-gray-50 rounded-lg">
                    <Car className="w-3.5 h-3.5 text-gray-400 mx-auto mb-1" />
                    <span className="text-[10px] text-gray-500 block">Carro</span>
                    <span className="text-xs font-medium">
                      {travelTimes.loading ? "…" : formatMinutes(travelTimes.driveMin)}
                    </span>
                  </div>
                </div>
                <div className="flex gap-1 mt-2">
                  <button
                    onClick={() => setRouteMode("WALKING")}
                    className={`flex-1 text-[10px] py-1 rounded transition-colors ${routeMode === "WALKING" ? "bg-blue-50 text-blue-600 font-semibold" : "text-gray-500 hover:bg-gray-50"}`}
                  >
                    Rota a pé
                  </button>
                  <button
                    onClick={() => setRouteMode("DRIVING")}
                    className={`flex-1 text-[10px] py-1 rounded transition-colors ${routeMode === "DRIVING" ? "bg-blue-50 text-blue-600 font-semibold" : "text-gray-500 hover:bg-gray-50"}`}
                  >
                    Rota de carro
                  </button>
                </div>
              </div>

              {/* Item 37: o "Ver no Google Maps" deste card também saiu. Era o
                  mesmo defeito do botão removido no rodapé do mapa: mandava a
                  pessoa para fora do app no meio da avaliação do imóvel, para ver
                  o lugar que este card já mostra. */}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Search bar — geocodifica o endereço e alimenta o card unificado */}
      <div className="absolute left-3 right-3 bottom-3 z-[10]">
        <div className="bg-white text-gray-900 rounded-xl p-3 shadow-lg border border-gray-200">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                value={customAddress}
                onChange={(e) => setCustomAddress(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="Buscar endereço (trabalho, escola...)"
                className="pl-9 bg-gray-50 border-gray-200 text-sm h-10 text-gray-900 placeholder:text-gray-400"
              />
              {customAddress && (
                <button
                  onClick={handleClearSearch}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  aria-label="Limpar busca"
                >
                  <X className="w-4 h-4 text-gray-400 hover:text-gray-600" />
                </button>
              )}
            </div>
            <button
              onClick={handleSearch}
              className="px-4 py-2 bg-[hsl(20_14%_12%)] text-[hsl(40_5%_98%)] rounded-lg text-sm font-medium hover:bg-[hsl(20_14%_20%)] transition-colors"
            >
              Buscar
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

const PropertyLocationMap = ({
  propertyId,
  coordinates,
  address,
  propertyTitle,
  price,
  wsiScore,
}: PropertyLocationMapProps) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6 }}
      className="relative rounded-2xl overflow-hidden border border-border shadow-elegant"
    >
      <div className="relative h-[480px]">
        <GoogleMap
          center={coordinates}
          zoom={15}
          clickableIcons
          style={{ width: "100%", height: "100%" }}
        >
          <MapBody
            origin={coordinates}
            propertyTitle={propertyTitle}
            price={price}
            wsiScore={wsiScore}
          />
        </GoogleMap>
      </div>

      {/* Bottom info bar */}
      <div className="p-4 bg-card border-t border-border">
        <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-red-500 flex-shrink-0" />
            <span className="text-sm text-foreground font-medium truncate">{address}</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              // `/buscar`, não `/mapa`: a rota do mapa principal é /buscar (ver
              // App.tsx) e este link dava 404. A página já lê id, lat, lng e
              // zoom da query — só o caminho estava errado.
              to={`/buscar?id=${propertyId}&lat=${coordinates.lat}&lng=${coordinates.lng}&zoom=15`}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-none bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" />
              Ver no mapa principal
            </Link>
            {/* O botão "Google Maps" saiu daqui. Ele mandava a pessoa para
                fora do app no meio da avaliação do imóvel — e para ver o mesmo
                mapa, já que este componente roda sobre a API do Google. O que
                ele oferecia de fato era a saída; quem quer explorar tem "Ver no
                mapa principal" ao lado, e a vizinhança em 3D logo abaixo. */}
          </div>
        </div>

        {/* Category quick access */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {POI_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <div
                key={cat.key}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-none text-xs whitespace-nowrap bg-secondary hover:bg-secondary/80 text-foreground transition-colors"
                title={`${cat.label} próximos`}
              >
                <div
                  className="w-4 h-4 rounded-full flex items-center justify-center"
                  style={{ background: cat.color }}
                >
                  <Icon className="w-2.5 h-2.5 text-white" />
                </div>
                {cat.label}
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};

export default PropertyLocationMap;
