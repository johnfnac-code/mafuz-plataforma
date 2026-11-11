/**
 * Ficha do imóvel dentro do mundo 3D.
 *
 * É o ponto onde a experiência 3D encontra o catálogo: fotos reais do anúncio,
 * inteligência de localização (Places + Solar) e as ações que só existem aqui —
 * entrar no apartamento em 1ª pessoa e ver as fases da obra sobre o terreno.
 */

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Loader2, MessageCircle, X } from "lucide-react";

import noPhotoPlaceholder from "@/assets/property-placeholder-no-photo.jpg";
import { getMapsApiKey } from "@/lib/world3d/config";
import { fetchLocationScore, fetchNearbyPlaces } from "@/lib/world3d/services/insights";
import type { WorldEngine } from "@/lib/world3d/engine/WorldEngine";
import type { WorldProperty, WorldSnapshot } from "@/lib/world3d/types";

import { HudButton, Panel } from "./primitives";
import { CONTACT } from "@/lib/contact";
import { linkGabi, msgImovel } from "@/lib/mensagensGabi";

interface PropertySheetProps {
  engine: WorldEngine;
  snapshot: WorldSnapshot;
  property: WorldProperty;
}

/**
 * Sem fotos no anúncio, o Street View do próprio endereço é uma capa honesta —
 * mostra a fachada real em vez de um placeholder genérico.
 */
const streetViewFallback = (property: WorldProperty, heading: number): string | null => {
  const key = getMapsApiKey();
  if (!key) return null;
  return (
    "https://maps.googleapis.com/maps/api/streetview?size=640x360" +
    `&location=${property.lat},${property.lon}&fov=90&heading=${heading}` +
    `&return_error_code=true&key=${encodeURIComponent(key)}`
  );
};

export const PropertySheet = ({ engine, snapshot, property }: PropertySheetProps) => {
  const [activeImage, setActiveImage] = useState(0);
  const [showNearby, setShowNearby] = useState(false);

  useEffect(() => {
    setActiveImage(0);
    setShowNearby(false);
  }, [property.id]);

  const photos =
    property.images.length > 0
      ? property.images
      : ([0, 120, 240]
          .map((heading) => streetViewFallback(property, heading))
          .filter(Boolean) as string[]);
  const gallery = photos.length ? photos : [noPhotoPlaceholder];

  const { data: score } = useQuery({
    queryKey: ["world3d-score", property.id],
    queryFn: () => fetchLocationScore(property.lat, property.lon),
    staleTime: 60 * 60 * 1000,
  });

  const { data: nearby, isLoading: nearbyLoading } = useQuery({
    queryKey: ["world3d-nearby", property.id],
    queryFn: () => fetchNearbyPlaces(property.lat, property.lon),
    enabled: showNearby,
    staleTime: 60 * 60 * 1000,
  });

  const whatsappHref = linkGabi(msgImovel({ titulo: `${property.name} (visto no Mundo 3D)`, preco: property.priceLabel }));

  const specs = [
    property.area > 0 && `${property.area} m²`,
    property.bedrooms > 0 && `${property.bedrooms} quartos`,
    property.suites > 0 && `${property.suites} suítes`,
    property.garages > 0 && `${property.garages} vagas`,
  ].filter(Boolean) as string[];

  return (
    <Panel className="pointer-events-auto flex w-[336px] max-w-[calc(100vw-1.75rem)] flex-col overflow-hidden">
      <div className="relative shrink-0">
        <img
          src={gallery[activeImage] ?? gallery[0]}
          alt={property.name}
          className="h-[180px] w-full object-cover"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = noPhotoPlaceholder;
          }}
        />
        {property.status && (
          <span className="absolute left-2 top-2 rounded-md bg-[#8c8a85] px-2 py-1 text-[10.5px] font-bold text-[#1a1408]">
            {property.status}
          </span>
        )}
        <button
          type="button"
          onClick={() => engine.closeProperty()}
          aria-label="Fechar ficha"
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-none border border-white/15 bg-black/55 text-white hover:bg-black/75"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {gallery.length > 1 && (
        <div className="flex shrink-0 gap-1.5 px-4 pt-2">
          {gallery.slice(0, 5).map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setActiveImage(i)}
              className={`h-9 w-14 overflow-hidden rounded-md border ${
                i === activeImage ? "border-[#8c8a85]" : "border-white/12"
              }`}
            >
              <img src={src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-4">
        <h2 className="font-display text-[16px] leading-tight text-white">{property.name}</h2>
        <p className="mt-0.5 text-[11.5px] text-[#8fa8bd]">{property.address}</p>
        <p className="mt-2 text-[19px] font-bold text-[#8c8a85]">{property.priceLabel}</p>

        {specs.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {specs.map((spec) => (
              <span
                key={spec}
                className="rounded-lg border border-white/12 bg-white/5 px-2 py-1 text-[11.5px] text-[#cfdeea]"
              >
                {spec}
              </span>
            ))}
          </div>
        )}

        {property.description && (
          <p className="mt-3 line-clamp-4 text-[12px] leading-relaxed text-[#a9bccc]">
            {property.description}
          </p>
        )}

        {score && (
          <div className="mt-3 rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11.5px]">
            <b className="text-[#8c8a85]">MFI de localização {score.total}/100</b>
            <p className="mt-1 text-[#9db4c8]">
              conveniências {score.conveniences} · sol {score.sunlight} · mobilidade {score.mobility}
            </p>
            {score.sunshineHours && (
              <p className="mt-1 text-[#9db4c8]">
                ☀ {Math.round(score.sunshineHours)} h de sol/ano no telhado
                {score.panelCount ? ` · até ${score.panelCount} painéis` : ""}
              </p>
            )}
          </div>
        )}

        {showNearby && (
          <div className="mt-2 rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11.5px] text-[#c9d9e6]">
            {nearbyLoading && (
              <span className="flex items-center gap-2 text-[#8fa8bd]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> buscando…
              </span>
            )}
            {!nearbyLoading && !nearby?.length && (
              <span className="text-[#8fa8bd]">Nada num raio de 900 m (ou Places indisponível)</span>
            )}
            {nearby?.map((place) => (
              <div key={`${place.typeLabel}-${place.name}`} className="py-0.5">
                {place.typeLabel} · {place.name}
                {place.rating ? ` · ★${place.rating}` : ""}
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-col gap-1.5">
          <HudButton
            variant="gold"
            className="w-full py-2 text-[13px]"
            onClick={() => engine.enterInterior(property.id)}
            disabled={snapshot.mode === "interior"}
          >
            Entrar no imóvel (1ª pessoa)
          </HudButton>
          <HudButton className="w-full py-2" onClick={() => engine.flyToProperty(property)}>
            Voar até aqui
          </HudButton>
          <HudButton className="w-full py-2" onClick={() => setShowNearby((v) => !v)}>
            {showNearby ? "Ocultar" : "O que há por perto"}
          </HudButton>
          <HudButton className="w-full py-2" onClick={() => engine.showConstruction(property.id)}>
            {snapshot.constructionPhase == null ? "Fases da obra (digital twin)" : "Fechar obra"}
          </HudButton>
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
            <HudButton className="w-full py-2">
              <MessageCircle className="h-3.5 w-3.5" /> Falar com corretor
            </HudButton>
          </a>
          {property.href && (
            <Link to={property.href}>
              <HudButton className="w-full py-2">
                <ExternalLink className="h-3.5 w-3.5" /> Ver a página completa
              </HudButton>
            </Link>
          )}
        </div>
      </div>
    </Panel>
  );
};
