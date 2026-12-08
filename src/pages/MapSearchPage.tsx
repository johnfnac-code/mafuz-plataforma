import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, Bed, Bath, Maximize, Car, X, SlidersHorizontal, Search, ChevronDown, Star, Eye, ArrowLeft, AlertCircle, Phone, Globe, Clock, Loader2 } from "lucide-react";
import NotFoundIdealProperty from "@/components/NotFoundIdealProperty";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import type { Property } from "@/data/properties";
import { fetchPropertiesForMap, fetchPublishedNeighborhoods } from "@/lib/dbProperty";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import MapBottomSheet from "@/components/map/MapBottomSheet";
import { mapHeightAboveSheet, type SheetSnap } from "@/lib/bottomSheet";
import { UnifiedFiltersVertical } from "@/components/filters/UnifiedPropertyFilters";
import {
  DEFAULT_FILTERS,
  countActiveFilters,
  filtersToSearchParams,
  searchParamsToFilters,
  type UnifiedFilters,
  PRICE_MAX,
  AREA_MAX,
} from "@/lib/propertyFilters";
import {
  GoogleMap,
  AdvancedMarker,
  FitBounds,
  FlyTo,
  InitialView,
  computeBounds,
  useGoogleMap,
} from "@/components/ui/google-map";
import { MarkerClusterer } from "@googlemaps/markerclusterer";
import { usePlaceDetails, type PlaceDetails } from "@/components/map/usePlaceDetails";
import noPhotoPlaceholder from "@/assets/property-placeholder-no-photo.jpg";
import { combinaCodigo } from "@/lib/buscaCodigo";

const formatPrice = (v: number) => {
  if (v <= 0) return "Sob consulta";
  if (v >= 1000000) return `R$ ${(v / 1000000).toFixed(1)}M`;
  return `R$ ${(v / 1000).toFixed(0)}K`;
};

const wsiColor = (score: number) => {
  if (score >= 85) return "hsl(142, 71%, 45%)";
  if (score >= 70) return "hsl(40, 5%, 55%)";
  if (score >= 55) return "hsl(40, 5%, 60%)";
  return "hsl(0, 70%, 60%)";
};

// FNV-1a hash p/ jitter determinístico nos imóveis com geocoding APPROXIMATE
// (centroide do bairro). Sem isso, dezenas de pins compartilham o MESMO
// pixel e o MarkerClusterer não consegue desempilhar nem no zoom máximo —
// o usuário vê "12" no cluster mas só um marker aparece. O hash dá a cada
// imóvel um offset estável (mesma posição em recargas).
const fnv1a = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};
const hashUnit = (s: string): number => (fnv1a(s) / 0xffffffff) * 2 - 1;

// ~80m em volta do centroide. Pequeno o bastante para o pin continuar
// dentro do bairro correto; grande o bastante para que, em street-level zoom,
// o clusterer consiga separar os markers (algoritmo padrão dele agrupa em
// ~60px de distância na tela).
const APPROX_JITTER_DEG = 0.0008;

const ehAproximada = (p: Property) => p.geocodingPrecision === "APPROXIMATE" || p.geocodingPrecision === "GEOMETRIC_CENTER";

const getMarkerPosition = (p: Property): { lat: number; lng: number } => {
  if (!ehAproximada(p)) return p.coordinates;
  return {
    lat: p.coordinates.lat + hashUnit(`${p.id}|lat`) * APPROX_JITTER_DEG,
    lng: p.coordinates.lng + hashUnit(`${p.id}|lng`) * APPROX_JITTER_DEG,
  };
};

// Predicado client-side: aplica os filtros unificados sobre uma lista de Property.
const matchesUnified = (p: Property, f: UnifiedFilters): boolean => {
  if (f.search) {
    const sem = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const q = sem(f.search.trim());
    if (
      !combinaCodigo(f.search, p.code) &&
      !sem(p.title).includes(q) &&
      !sem(p.location).includes(q) &&
      !sem(p.code ?? "").includes(q)
    ) return false;
  }
  if (f.purpose === "sale" && p.listingType && !["sale", "launch"].includes(p.listingType)) return false;
  if (f.purpose === "rent" && p.listingType && !["rent", "season"].includes(p.listingType)) return false;
  if (f.type !== "all" && p.type !== f.type) return false;
  if (f.neighborhood !== "all" && !p.location.includes(f.neighborhood)) return false;
  if (f.bedrooms > 0 && p.bedrooms < f.bedrooms) return false;
  if (f.bathrooms > 0 && p.bathrooms < f.bathrooms) return false;
  // O topo da régua (R$ 15 mi, 3.000 m²) quer dizer "sem limite", como na lista de imóveis.
  if (p.priceValue < f.priceRange[0] || (f.priceRange[1] < PRICE_MAX && p.priceValue > f.priceRange[1])) return false;
  if (p.area < f.areaRange[0] || (f.areaRange[1] < AREA_MAX && p.area > f.areaRange[1])) return false;
  return true;
};

/**
 * Markers de preço com clustering. Mantido inline para coordenar refs dos
 * AdvancedMarkers com o MarkerClusterer (@googlemaps/markerclusterer espera
 * instâncias do AdvancedMarkerElement, e o vis.gl entrega via ref).
 */
type AdvancedMarkerEl = google.maps.marker.AdvancedMarkerElement;

// Subcomponente: ref estável por id evita loop infinito de re-render quando o
// callback ref era inline (`ref={(m) => setMarkerRef(m, p.id)}`). Cada render
// criava uma nova função → React chamava a antiga com null e a nova com o marker,
// disparando setMarkers em cascata.
const PriceMarkerItem = ({
  p,
  isActive,
  setMarkerRef,
  onSelect,
  onHover,
}: {
  p: Property;
  isActive: boolean;
  setMarkerRef: (marker: AdvancedMarkerEl | null, id: string) => void;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) => {
  const ref = useCallback(
    (m: AdvancedMarkerEl | null) => setMarkerRef(m, p.id),
    [p.id, setMarkerRef],
  );
  const color = p.wsiScore != null ? wsiColor(p.wsiScore) : "hsl(40,5%,55%)";
  const bg = isActive ? color : "white";
  const fg = isActive ? "white" : "#1a1a1a";
  return (
    <AdvancedMarker
      position={getMarkerPosition(p)}
      ref={ref}
      onClick={() => onSelect(p.id)}
    >
      <div
        onMouseEnter={() => onHover(p.id)}
        onMouseLeave={() => onHover(null)}
        style={{
          background: bg,
          color: fg,
          padding: "4px 10px 4px 8px",
          borderRadius: 20,
          fontSize: 11,
          fontWeight: 700,
          whiteSpace: "nowrap",
          boxShadow: "0 2px 10px rgba(0,0,0,0.18)",
          border: `2px solid ${color}`,
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          transition: "transform 0.2s",
          transform: isActive ? "scale(1.08)" : "scale(1)",
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: color,
            boxShadow: `0 0 0 2px ${isActive ? "rgba(255,255,255,.8)" : "#fff"}`,
          }}
        />
        {formatPrice(p.priceValue)}
        {p.wsiScore != null && (
          <span style={{ opacity: 0.7, fontWeight: 600, fontSize: 10, marginLeft: 2 }}>
            ·{p.wsiScore}
          </span>
        )}
      </div>
    </AdvancedMarker>
  );
};

const PriceMarkers = ({
  properties,
  hoveredId,
  selectedId,
  onSelect,
  onHover,
}: {
  properties: Property[];
  hoveredId: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) => {
  const map = useGoogleMap();
  const [markers, setMarkers] = useState<Record<string, AdvancedMarkerEl>>({});
  const clustererRef = useRef<MarkerClusterer | null>(null);

  useEffect(() => {
    if (!map) return;
    clustererRef.current = new MarkerClusterer({
      map,
      renderer: {
        render: ({ count, position }) => {
          const size = count < 10 ? 38 : count < 50 ? 46 : 56;
          const div = document.createElement("div");
          div.innerHTML = `<div style="
            width:${size}px;height:${size}px;border-radius:50%;
            background: radial-gradient(circle at 30% 30%, hsl(40,5%,68%), hsl(40,5%,48%));
            color:#1a1a1a;display:flex;align-items:center;justify-content:center;
            font-weight:700;font-size:${count < 100 ? 13 : 12}px;
            border:2px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,.25);
            animation:wsPulse 2.4s ease-in-out infinite;
          ">${count}</div>`;
          return new google.maps.marker.AdvancedMarkerElement({
            position,
            content: div.firstElementChild as HTMLElement,
          });
        },
      },
    });
    return () => {
      clustererRef.current?.clearMarkers();
      clustererRef.current = null;
    };
  }, [map]);

  // Sync marker set into clusterer whenever the marker collection changes.
  useEffect(() => {
    const c = clustererRef.current;
    if (!c) return;
    c.clearMarkers();
    c.addMarkers(Object.values(markers));
  }, [markers]);

  const setMarkerRef = useCallback((marker: AdvancedMarkerEl | null, id: string) => {
    setMarkers((current) => {
      if ((marker && current[id]) || (!marker && !current[id])) return current;
      if (marker) return { ...current, [id]: marker };
      const next = { ...current };
      delete next[id];
      return next;
    });
  }, []);

  return (
    <>
      {properties.map((p) => (
        <PriceMarkerItem
          key={p.id}
          p={p}
          isActive={hoveredId === p.id || selectedId === p.id}
          setMarkerRef={setMarkerRef}
          onSelect={onSelect}
          onHover={onHover}
        />
      ))}
    </>
  );
};

/**
 * Escuta cliques nos ícones nativos de POI do Google (restaurantes, escolas, etc.).
 * Quando o usuário clica num desses ícones, `event.placeId` vem preenchido — chamamos
 * `event.stop()` pra evitar o infowindow padrão do Google e propagamos o placeId
 * pro state do parent, que renderiza nosso preview rico em vez do nativo.
 *
 * Clique em área vazia do mapa limpa a seleção.
 */
const NativePOIListener = ({ onPlaceClick }: { onPlaceClick: (placeId: string | null) => void }) => {
  const map = useGoogleMap();
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener("click", (event: google.maps.IconMouseEvent) => {
      if (event.placeId) {
        event.stop();
        onPlaceClick(event.placeId);
      } else {
        onPlaceClick(null);
      }
    });
    return () => google.maps.event.removeListener(listener);
  }, [map, onPlaceClick]);
  return null;
};

/**
 * Card de preview do lugar — mesma estética do PropertyLocationMap, sem os blocos
 * específicos do imóvel (não temos walk/drive do imóvel selecionado, e o tipo vem
 * do `types` do Google em vez da nossa categoria fixa).
 */
const NativePlacePreviewCard = ({
  details,
  position,
  isMobile,
  onClose,
}: {
  details: PlaceDetails;
  position?: { lat: number; lng: number };
  isMobile: boolean;
  onClose: () => void;
}) => {
  const [hoursExpanded, setHoursExpanded] = useState(false);
  // Reseta ao trocar de lugar (id muda → componente remonta via key no parent).
  return (
    <motion.div
      initial={{ opacity: 0, y: isMobile ? 30 : 0, x: isMobile ? 0 : -20 }}
      animate={{ opacity: 1, y: 0, x: 0 }}
      exit={{ opacity: 0, y: isMobile ? 30 : 0, x: isMobile ? 0 : -20 }}
      transition={{ type: "spring", damping: 26, stiffness: 220 }}
      className={`absolute z-[1000] w-80 max-w-[calc(100vw-2rem)] max-h-[calc(100%-32px)] bg-card rounded-2xl overflow-hidden shadow-2xl border border-border/40 flex flex-col ${
        /* `bottom-3`: no celular o mapa termina onde a folha começa (ver
           `mapHeightAboveSheet`), então 12px do fundo DO MAPA é logo acima dela.
           Era `bottom-20` medido da área inteira — o card caía em cima da folha. */
        isMobile ? "left-1/2 -translate-x-1/2 bottom-3" : "top-4 left-4"
      }`}
    >
      {/* Photo header */}
      <div className="relative h-32 flex-shrink-0 bg-secondary/40">
        {details.photoUrl ? (
          <img
            src={details.photoUrl}
            alt={details.name ?? "Lugar"}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : details.loading ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="w-5 h-5 text-muted-foreground animate-spin" />
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/30 to-primary/60">
            <MapPin size={42} className="text-white" strokeWidth={1.5} />
          </div>
        )}
        <button
          onClick={onClose}
          className="absolute right-2 top-2 w-10 h-10 rounded-none bg-white/95 hover:bg-white shadow-md flex items-center justify-center transition-colors"
          aria-label="Fechar"
        >
          <X className="w-4 h-4 text-gray-700" />
        </button>
        {details.typeLabel && (
          <div className="absolute left-2 bottom-2 flex items-center gap-1.5 px-2 py-1 bg-white/95 backdrop-blur-sm rounded-none text-[10px] font-medium text-gray-700 shadow-sm">
            <div className="w-2 h-2 rounded-none bg-primary" />
            {details.typeLabel}
          </div>
        )}
      </div>

      <div className="p-3 overflow-y-auto">
        {details.name ? (
          <h4 className="font-semibold text-foreground text-sm leading-tight">{details.name}</h4>
        ) : details.loading ? (
          <div className="h-4 w-2/3 bg-secondary/60 rounded animate-pulse" />
        ) : (
          <h4 className="font-semibold text-foreground text-sm leading-tight">Local sem nome</h4>
        )}

        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          {details.rating != null && (
            <div className="flex items-center gap-1">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span className="text-xs font-semibold text-foreground">{details.rating.toFixed(1)}</span>
              {details.reviews != null && (
                <span className="text-xs text-muted-foreground">({details.reviews})</span>
              )}
            </div>
          )}
          {details.priceLevel != null && details.priceLevel > 0 && (
            <span className="text-xs font-semibold text-green-700">
              {"$".repeat(details.priceLevel)}
              <span className="text-muted-foreground/40">{"$".repeat(4 - details.priceLevel)}</span>
            </span>
          )}
          {details.openNow != null && (
            <span className={`text-xs font-medium ${details.openNow ? "text-green-600" : "text-red-500"}`}>
              {details.openNow ? "Aberto agora" : "Fechado"}
            </span>
          )}
        </div>

        {details.formattedAddress && (
          <div className="flex items-start gap-2 mt-3 text-xs text-muted-foreground">
            <MapPin className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            <span className="leading-snug">{details.formattedAddress}</span>
          </div>
        )}

        {details.phone && (
          <a
            href={`tel:${details.phone.replace(/\s/g, "")}`}
            className="flex items-center gap-2 mt-2 text-xs text-primary hover:underline"
          >
            <Phone className="w-3.5 h-3.5 flex-shrink-0" />
            {details.phone}
          </a>
        )}

        {details.website && (
          <a
            href={details.website}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 mt-2 text-xs text-primary hover:underline"
          >
            <Globe className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">
              {(() => {
                try {
                  return new URL(details.website).hostname.replace(/^www\./, "");
                } catch {
                  return details.website;
                }
              })()}
            </span>
          </a>
        )}

        {details.weekdayHours && details.weekdayHours.length > 0 && (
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
                {details.weekdayHours.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </motion.ul>
            )}
          </div>
        )}

        {details.loading && !details.name && (
          <div className="mt-3 space-y-2">
            <div className="h-3 bg-secondary/60 rounded animate-pulse" />
            <div className="h-3 w-4/5 bg-secondary/60 rounded animate-pulse" />
          </div>
        )}

        {/* Item 37: sem "Ver no Google Maps". O card do lugar é informação
            dentro da busca; um link que abre o app do Google tira a pessoa da
            MAFUZ justamente quando ela está comparando a vizinhança. */}
      </div>
    </motion.div>
  );
};

/**
 * Wrapper que precisa estar dentro do <GoogleMap> pra acessar o map via
 * useGoogleMap (consumido pelo usePlaceDetails). Renderiza só o card; o listener
 * vem do NativePOIListener separado.
 */
const NativePlacePreview = ({
  placeId,
  isMobile,
  onClose,
}: {
  placeId: string | null;
  isMobile: boolean;
  onClose: () => void;
}) => {
  const details = usePlaceDetails(placeId);
  if (!placeId) return null;
  return (
    <NativePlacePreviewCard
      key={placeId}
      details={details}
      position={details.position}
      isMobile={isMobile}
      onClose={onClose}
    />
  );
};

/** Altura real da barra fixa do topo (muda com a área segura do celular e com a fonte). */
function useAlturaTopo(padrao = 80) {
  const [altura, setAltura] = useState(padrao);
  useEffect(() => {
    const topo = document.querySelector("header");
    if (!topo) return;
    const medir = () => setAltura(Math.round(topo.getBoundingClientRect().height) || padrao);
    medir();
    const obs = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    obs?.observe(topo);
    window.addEventListener("resize", medir);
    return () => { obs?.disconnect(); window.removeEventListener("resize", medir); };
  }, [padrao]);
  return altura;
}

/** Enquanto o mapa está aberto, o documento não rola nem "estica" (efeito elástico do celular). */
function useTravarRolagem() {
  useEffect(() => {
    const html = document.documentElement;
    const antes = { overflow: html.style.overflow, overscroll: html.style.overscrollBehavior, bodyOverscroll: document.body.style.overscrollBehavior };
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    document.body.style.overscrollBehavior = "none";
    window.scrollTo(0, 0);
    return () => {
      html.style.overflow = antes.overflow;
      html.style.overscrollBehavior = antes.overscroll;
      document.body.style.overscrollBehavior = antes.bodyOverscroll;
    };
  }, []);
}

const MapSearchPage = () => {
  const alturaTopo = useAlturaTopo();
  useTravarRolagem();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState<UnifiedFilters>(() => searchParamsToFilters(searchParams));
  const [showFilters, setShowFilters] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("id"));
  const [nativePlaceId, setNativePlaceId] = useState<string | null>(null);
  const [showNotFoundForm, setShowNotFoundForm] = useState(false);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);

  /* Item 87 — a parada da folha inferior no celular.
     Abre em `peek`: numa página chamada "Buscar no Mapa", a primeira coisa a
     aparecer é o mapa. A lista está a um arrasto (ou a um toque na alça).

     Substituiu o `showSidebar`, que era booleano: com dois estados só, a lista
     ou cobria o mapa inteiro ou não existia — que é o item. */
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("peek");

  /* Tocar um pin no mapa levanta a folha até a metade — é onde o cartão do imóvel
     cabe inteiro e o mapa continua visível, para a pessoa entender ONDE fica o que
     ela acabou de tocar. Fechar o cartão devolve a folha ao repouso.

     `half` e não `full`: o pin foi tocado no mapa, e cobrir o mapa em resposta a
     um toque no mapa é a contradição que o item 87 aponta. */
  useEffect(() => {
    if (!isMobile) return;
    setSheetSnap(selectedId ? "half" : "peek");
  }, [selectedId, isMobile]);

  /* Tocar num ponto do próprio Google (restaurante, escola) abre o card do lugar
     no pé do mapa. Com a folha subida, o card ficaria por baixo dela — então ela
     volta ao repouso. */
  useEffect(() => {
    if (isMobile && nativePlaceId) setSheetSnap("peek");
  }, [nativePlaceId, isMobile]);

  // Foco inicial vindo da URL (ex.: cards de "Cidades em destaque" na home enviam lat/lng/zoom
  // para abrir o mapa exatamente na cidade clicada — independente de existirem imóveis ali).
  // Validação defensiva: `Number(null) === 0` e `Number.isFinite(0) === true`, e versões
  // antigas do código chegaram a persistir `?lat=0&lng=0&zoom=0` na URL via `setSearchParams`
  // (esse lixo continua na barra do usuário se não filtrarmos aqui). Rejeitamos (0,0) — que
  // fica no Atlântico, nunca um foco real — e ranges fora do mapa terrestre.
  const [initialFocus] = useState<{ center: { lat: number; lng: number }; zoom: number } | null>(() => {
    const latStr = searchParams.get("lat");
    const lngStr = searchParams.get("lng");
    if (latStr == null || lngStr == null) return null;
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat === 0 && lng === 0) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    const zoomStr = searchParams.get("zoom");
    const zoom = zoomStr != null ? Number(zoomStr) : NaN;
    return {
      center: { lat, lng },
      zoom: Number.isFinite(zoom) && zoom >= 3 && zoom <= 20 ? zoom : 12,
    };
  });

  const [propertiesList, setPropertiesList] = useState<Property[]>([]);
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);
  const [loadingMap, setLoadingMap] = useState(true);

  useEffect(() => {
    fetchPropertiesForMap()
      .then((items) => setPropertiesList(items))
      .catch(() => setPropertiesList([]))
      .finally(() => setLoadingMap(false));
    fetchPublishedNeighborhoods().then(setNeighborhoods).catch(() => setNeighborhoods([]));
  }, []);

  const [geoAsked, setGeoAsked] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("ws-geo-asked") === "1";
  });

  const askGeolocation = useCallback(() => {
    if (!navigator.geolocation) {
      localStorage.setItem("ws-geo-asked", "1");
      setGeoAsked(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation([pos.coords.latitude, pos.coords.longitude]);
        localStorage.setItem("ws-geo-asked", "1");
        setGeoAsked(true);
      },
      () => {
        localStorage.setItem("ws-geo-asked", "1");
        setGeoAsked(true);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }, []);

  // Sync filters + extras → URL
  useEffect(() => {
    const next = filtersToSearchParams(filters);
    if (selectedId) next.set("id", selectedId);
    if (initialFocus) {
      next.set("lat", String(initialFocus.center.lat));
      next.set("lng", String(initialFocus.center.lng));
      next.set("zoom", String(initialFocus.zoom));
    }
    setSearchParams(next, { replace: true });
  }, [filters, selectedId, setSearchParams, initialFocus]);

  const filtered = useMemo(
    () => propertiesList.filter((p) => matchesUnified(p, filters)),
    [filters, propertiesList],
  );

  const selectedProperty = selectedId ? propertiesList.find((p) => p.id === selectedId) : null;
  const activeFiltersCount = countActiveFilters(filters);

  // Bounds enquadram apenas quando o usuário aplica filtros que estreitam o resultado.
  // Sem filtros: mantemos o centro em BH (defaultCenter) — enquadrar todos os imóveis
  // espalhados pelo país abre o mapa no globo, com performance ruim. Se vier de um card
  // de cidade (initialFocus), também respeitamos esse enquadramento.
  const filteredCoords = useMemo(
    () => filtered.map((p) => getMarkerPosition(p)),
    [filtered],
  );
  const mapBounds = useMemo(
    () => (initialFocus || activeFiltersCount === 0 ? null : computeBounds(filteredCoords)),
    [filteredCoords, initialFocus, activeFiltersCount],
  );

  const defaultCenter = initialFocus
    ? initialFocus.center
    : userLocation
    ? { lat: userLocation[0], lng: userLocation[1] }
    : filtered.length > 0
    ? { lat: filtered[0].coordinates.lat, lng: filtered[0].coordinates.lng }
    : { lat: -19.919, lng: -43.938 };

  const initialZoom = initialFocus?.zoom ?? 13;

  /* O painel de busca e o cartão do imóvel viram VARIÁVEIS porque aparecem em
     dois recipientes diferentes (coluna no desktop, folha inferior no celular —
     item 87). Duplicar o JSX faria as duas versões divergirem no primeiro
     ajuste de filtro. */
  const conteudoDoPainel = (
    <>
    <div className="p-4 md:p-5 space-y-4 border-b border-border/30">
      <div className="flex items-center gap-2 md:gap-3 mb-2">
        <button onClick={() => navigate(-1)} aria-label="Voltar" className="p-2.5 rounded-lg hover:bg-secondary/50 transition-colors shrink-0">
          <ArrowLeft className="w-4 h-4 text-muted-foreground" />
        </button>
        <MapPin className="w-5 h-5 text-primary shrink-0" />
        <h1 className="font-display text-lg font-semibold text-foreground truncate">Buscar no Mapa</h1>
        {/* O "Ver mapa" que existia aqui saiu com o item 87: ele era a saída de
            emergência de uma lista que cobria o mapa inteiro. Na folha inferior o
            mapa está sempre à vista — o botão passou a apontar para onde a pessoa
            já estava olhando. */}
        {isMobile && (
          <button
            onClick={() => setSheetSnap("peek")}
            className="ml-auto shrink-0 h-9 px-3 rounded-xl bg-secondary/50 hover:bg-secondary text-xs font-medium text-foreground flex items-center gap-1.5 transition-colors"
          >
            <MapPin className="w-3.5 h-3.5" /> Mapa
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        {/* Placeholder curto: o antigo ("...ou nome...") era cortado no
            meio já na sidebar de 320px do tablet. */}
        <Input
          value={filters.search}
          onChange={e => setFilters({ ...filters, search: e.target.value })}
          placeholder="Bairro, endereço ou nome"
          className="pl-10 h-12 rounded-2xl border-border/50 bg-secondary/30 focus:bg-background transition-colors"
        />
      </div>

      <button
        onClick={() => setShowFilters(!showFilters)}
        className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-secondary/40 hover:bg-secondary/60 transition-colors"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <SlidersHorizontal className="w-4 h-4" />
          Filtros
          {activeFiltersCount > 0 && (
            <span className="w-5 h-5 rounded-none bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
              {activeFiltersCount}
            </span>
          )}
        </span>
        <motion.div animate={{ rotate: showFilters ? 180 : 0 }} transition={{ duration: 0.3 }}>
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        </motion.div>
      </button>

      <AnimatePresence>
        {showFilters && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-2">
              <UnifiedFiltersVertical
                value={filters}
                onChange={setFilters}
                neighborhoods={neighborhoods}
                onReset={() => setFilters(DEFAULT_FILTERS)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>

    {/* Results header — flex-wrap: na sidebar estreita as duas linhas
        se atropelavam ("808 imóveis encontrad… ORDENAR POR RELEVÂ…"). */}
    <div className="px-4 md:px-5 py-3 border-b border-border/30 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p className="text-xs text-muted-foreground flex items-center gap-2">
        <span className="font-semibold text-foreground">{filtered.length}</span>
        {loadingMap ? "carregando..." : "imóveis encontrados"}
      </p>
      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Ordenar por relevância</p>
    </div>

    {/* Property List */}
    <div className="flex-1 overflow-y-auto">
      {filtered.map((p, i) => (
        <motion.div
          key={p.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
        >
          <button
            onClick={() => setSelectedId(selectedId === p.id ? null : p.id)}
            onMouseEnter={() => setHoveredId(p.id)}
            onMouseLeave={() => setHoveredId(null)}
            className={`w-full flex gap-3 md:gap-4 p-3 md:p-4 border-b border-border/20 hover:bg-secondary/30 transition-all duration-200 text-left ${hoveredId === p.id || selectedId === p.id ? "bg-secondary/30" : ""}`}
          >
            {/* Miniatura menor no tablet: com 320px de sidebar, os 112px
                fixos comiam a linha de atributos (quartos/área/vagas). */}
            <div className="w-24 h-20 md:w-28 md:h-24 rounded-2xl overflow-hidden flex-shrink-0 relative group bg-secondary/40">
              <img
                src={p.image || noPhotoPlaceholder}
                alt={p.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                loading="lazy"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.src !== noPhotoPlaceholder) img.src = noPhotoPlaceholder;
                }}
              />
              {p.tag && (
                <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-none text-[9px] font-bold uppercase tracking-wider bg-primary text-primary-foreground">
                  {p.tag}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0 flex flex-col justify-between">
              <div>
                <p className="text-sm font-semibold text-foreground truncate leading-tight">{p.title}</p>
                <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-1">
                  <MapPin className="w-3 h-3 flex-shrink-0" />{p.location}
                </p>
              </div>
              <div>
                <p className="text-sm font-display font-bold text-foreground">{p.price}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Bed className="w-3 h-3" />{p.bedrooms}</span>
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Bath className="w-3 h-3" />{p.bathrooms}</span>
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Maximize className="w-3 h-3" />{p.area}m²</span>
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Car className="w-3 h-3" />{p.garages}</span>
                </div>
              </div>
            </div>
          </button>
        </motion.div>
      ))}
      {filtered.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
          <Search className="w-10 h-10 text-muted-foreground/30 mb-4" />
          <p className="text-sm font-medium text-foreground">Nenhum imóvel encontrado</p>
          <p className="text-xs text-muted-foreground mt-1 mb-4">Ajuste os filtros ou descreva o que busca</p>
          {!showNotFoundForm ? (
            <Button variant="outline" size="sm" onClick={() => setShowNotFoundForm(true)} className="rounded-none gap-2">
              <Search className="w-3 h-3" /> Não encontrei meu imóvel ideal
            </Button>
          ) : (
            <NotFoundIdealProperty onClose={() => setShowNotFoundForm(false)} context="map" />
          )}
        </div>
      )}
      {filtered.length > 0 && !showNotFoundForm && (
        <div className="p-4 border-t border-border/30">
          <button
            onClick={() => setShowNotFoundForm(true)}
            className="w-full text-center text-xs text-muted-foreground hover:text-primary transition-colors underline underline-offset-4"
          >
            Não encontrei meu imóvel ideal
          </button>
        </div>
      )}
      {showNotFoundForm && filtered.length > 0 && (
        <div className="border-t border-border/30">
          <NotFoundIdealProperty onClose={() => setShowNotFoundForm(false)} context="map" />
        </div>
      )}
    </div>
    </>
  );

  const cartaoDoImovel = selectedProperty ? (
    <div className="rounded-3xl bg-card/95 backdrop-blur-2xl border border-border/30 shadow-2xl overflow-hidden">
      <div className="relative aspect-[4/3] bg-secondary/40">
        <img
          src={selectedProperty.image || noPhotoPlaceholder}
          alt={selectedProperty.title}
          className="w-full h-full object-cover"
          onError={(e) => {
            const img = e.currentTarget;
            if (img.src !== noPhotoPlaceholder) img.src = noPhotoPlaceholder;
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <button
          onClick={() => setSelectedId(null)}
          className="absolute top-3 right-3 w-10 h-10 rounded-none bg-black/40 backdrop-blur-sm flex items-center justify-center text-white hover:bg-black/60 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
        {selectedProperty.tag && (
          <span className="absolute top-3 left-3 px-3 py-1 rounded-none text-[10px] font-bold uppercase tracking-wider bg-primary text-primary-foreground">
            {selectedProperty.tag}
          </span>
        )}
        <div className="absolute bottom-3 left-4 right-4">
          <h3 className="font-display text-lg font-semibold text-white leading-tight">{selectedProperty.title}</h3>
          <p className="text-xs text-white/70 mt-1 flex items-center gap-1"><MapPin className="w-3 h-3" />{selectedProperty.location}</p>
        </div>
      </div>
      <div className="p-5 space-y-5">
        {ehAproximada(selectedProperty) && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
            <p className="text-[11px] leading-snug text-amber-700 dark:text-amber-300">
              <span className="font-semibold">Localização aproximada.</span> O endereço deste imóvel está incompleto — o pin mostra a região do bairro, não a posição exata.
            </p>
          </div>
        )}
        <div className="flex items-end justify-between">
          <div>
            <p className="text-2xl font-display font-bold text-foreground">{selectedProperty.price}</p>
            {selectedProperty.originalPrice && (
              <p className="text-xs text-muted-foreground line-through">{selectedProperty.originalPrice}</p>
            )}
          </div>
          {selectedProperty.wsiScore && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-primary/10">
              <Star className="w-3.5 h-3.5 text-primary" />
              <span className="text-sm font-bold text-primary">{selectedProperty.wsiScore}</span>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { icon: Bed, value: selectedProperty.bedrooms, label: "Quartos" },
            { icon: Bath, value: selectedProperty.bathrooms, label: "Banheiros" },
            { icon: Maximize, value: `${selectedProperty.area}m²`, label: "Área" },
            { icon: Car, value: selectedProperty.garages, label: "Vagas" },
          ].map(({ icon: Icon, value, label }) => (
            <div key={label} className="text-center p-3 rounded-xl bg-secondary/30">
              <Icon className="w-4 h-4 mx-auto text-muted-foreground mb-1" />
              <p className="text-sm font-bold text-foreground">{value}</p>
              <p className="text-[9px] text-muted-foreground uppercase tracking-wider">{label}</p>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          {selectedProperty.highlights.slice(0, 3).map((h) => (
            <div key={h} className="flex items-center gap-2 text-xs text-muted-foreground">
              <div className="w-1 h-1 rounded-full bg-primary" />
              {h}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Eye className="w-3.5 h-3.5" />{selectedProperty.views} visualizações</span>
        </div>
        <Link to={`/imovel/${selectedProperty.id}`} className="block">
          <Button className="w-full btn-premium rounded-none h-11 text-sm">Ver Detalhes Completos</Button>
        </Link>
      </div>
    </div>
  ) : null;

  return (
    /* Tela única e fixa, como um app de mapa: nada rola além do mapa e das
       listas. Antes, a margem de topo da área do mapa vazava para este bloco
       (colapso de margens) e sobravam 80px de rolagem: arrastar o mapa levava a
       página junto. O topo reservado é a altura MEDIDA da barra (85px aqui),
       não um número suposto. */
    <div
      className="fixed inset-0 flex flex-col overflow-hidden overscroll-none bg-background"
      style={{ paddingTop: alturaTopo }}
    >
      <Navbar />
      <AnimatePresence>
        {!geoAsked && (
          <motion.div
            initial={{ y: -50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -50, opacity: 0 }}
            style={{ top: alturaTopo + 12 }}
            className="fixed left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)] sm:max-w-md w-full px-4"
          >
            <div className="rounded-2xl border border-border/60 bg-card/95 backdrop-blur-xl shadow-2xl p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">Permitir localização?</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  Mostramos imóveis próximos de você. Usado apenas neste mapa.
                </p>
                <div className="flex gap-2 mt-3">
                  <Button size="sm" onClick={askGeolocation} className="rounded-none text-xs h-8 px-4">Permitir</Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => { localStorage.setItem("ws-geo-asked", "1"); setGeoAsked(true); }}
                    className="rounded-none text-xs h-8"
                  >
                    Agora não
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* mt-20 (não pt-20) para não duplicar o desconto do navbar na altura; dvh evita corte no mobile.
          md: (768px) e não lg: de propósito — é o mesmo corte do useIsMobile. Com
          lg havia uma faixa morta de 768–1023px em que isMobile já era false (some
          o botão flutuante do mapa) mas o layout ainda era coluna com a sidebar em
          w-full e h-full: o mapa ficava empurrado para fora do overflow-hidden e
          simplesmente não aparecia — tablet em retrato caía exatamente aí. */}
      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row overflow-hidden">
        {/* Painel de busca — o MESMO conteúdo nas duas larguras; só o
            recipiente muda. No desktop é esta coluna; no celular vai para a folha
            inferior dentro da área do mapa (item 87). */}
        {!isMobile && (
          <div className="relative w-full md:w-[320px] lg:w-[400px] flex-shrink-0 border-r border-border/30 flex flex-col bg-background h-full overflow-hidden">
            {conteudoDoPainel}
          </div>
        )}

        {/* Map Area — Google Maps */}
        <div className="flex-1 relative overflow-hidden">
          <GoogleMap
            center={defaultCenter}
            zoom={initialZoom}
            clickableIcons
            style={{ height: isMobile ? mapHeightAboveSheet() : "100%", width: "100%" }}
          >
            {/* Garante BH (ou foco da cidade) no primeiro render — o defaultZoom do vis.gl
                vinha sendo sobrescrito e o mapa abria no globo. */}
            <InitialView center={defaultCenter} zoom={initialZoom} />
            <NativePOIListener onPlaceClick={setNativePlaceId} />
            <NativePlacePreview
              placeId={nativePlaceId}
              isMobile={isMobile}
              onClose={() => setNativePlaceId(null)}
            />
            {/* Enquadra os imóveis filtrados, a não ser que o usuário tenha chegado por
                um card de cidade (initialFocus) — nesse caso, respeitamos o centro da cidade. */}
            {mapBounds && <FitBounds bounds={mapBounds} padding={60} maxZoom={14} />}
            {selectedProperty && (
              <FlyTo
                position={getMarkerPosition(selectedProperty)}
                zoom={17}
              />
            )}

            <PriceMarkers
              properties={filtered}
              hoveredId={hoveredId}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId(selectedId === id ? null : id)}
              onHover={setHoveredId}
            />
          </GoogleMap>

          {/* O antigo botão flutuante ("N imóveis") virou a alça da folha: dois
              controles para a mesma lista, um deles escondido atrás dela, era
              parte do problema do item 87. */}

          {/* No celular o cartão do imóvel vive DENTRO da folha (abaixo): como
              sobreposição ele cairia em cima dela. No desktop segue flutuando à
              direita, onde não disputa espaço com nada. */}
          <AnimatePresence>
            {selectedProperty && !isMobile && (
              <motion.div
                initial={{ x: 400, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 400, opacity: 0 }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="absolute z-[1000] overflow-y-auto top-4 right-4 bottom-4 w-[340px]"
              >
                {cartaoDoImovel}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Folha inferior — item 87. Substitui a gaveta que entrava pela
              esquerda em `w-full` e apagava o mapa: aqui os dois convivem, e é o
              dedo que decide quanto de cada um aparece. */}
          {isMobile && (
            <MapBottomSheet
              snap={sheetSnap}
              onSnapChange={setSheetSnap}
              resumo={
                selectedProperty ? (
                  <>
                    <span className="min-w-0 truncate text-sm font-medium text-foreground">
                      {selectedProperty.title}
                    </span>
                    <button
                      onClick={(e) => { e.stopPropagation(); setSelectedId(null); }}
                      aria-label="Fechar imóvel"
                      className="shrink-0 rounded-full bg-secondary/60 p-1.5 text-muted-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground">{filtered.length}</span>{" "}
                      {loadingMap ? "carregando..." : "imóveis nesta área"}
                    </span>
                    <span className="shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground">
                      {sheetSnap === "peek" ? "arraste para ver a lista" : "arraste para o mapa"}
                    </span>
                  </>
                )
              }
            >
              {selectedProperty ? <div className="p-3">{cartaoDoImovel}</div> : conteudoDoPainel}
            </MapBottomSheet>
          )}
        </div>
      </div>
    </div>
  );
};

export default MapSearchPage;
