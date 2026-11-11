import { useEffect, useState } from "react";
import { useGoogleMap } from "@/components/ui/google-map";

export interface PlaceDetails {
  name?: string;
  typeLabel?: string;
  photoUrl?: string;
  rating?: number;
  reviews?: number;
  formattedAddress?: string;
  phone?: string;
  website?: string;
  googleMapsUrl?: string;
  openNow?: boolean;
  weekdayHours?: string[];
  priceLevel?: number;
  position?: { lat: number; lng: number };
  loading: boolean;
}

// Real Google place_ids são alfanuméricos longos (ex.: "ChIJN1t_tDeuEmsRUsoyG83frY4").
// Filtra ids "fake" gerados como fallback em nearbySearch (formato `${cat.key}-${nome}`).
const looksLikePlaceId = (id: string) => /^[A-Za-z0-9_-]+$/.test(id) && id.length > 20;

// Mapeamento dos `types` machine-readable do Google → labels PT-BR.
// Se nenhum tipo for reconhecido, cai no humanize genérico (substitui _ por espaço).
const TYPE_LABELS: Record<string, string> = {
  restaurant: "Restaurante",
  cafe: "Café",
  bar: "Bar",
  bakery: "Padaria",
  meal_takeaway: "Comida para viagem",
  meal_delivery: "Delivery",
  food: "Alimentação",
  supermarket: "Mercado",
  grocery_or_supermarket: "Mercado",
  convenience_store: "Conveniência",
  shopping_mall: "Shopping",
  store: "Loja",
  clothing_store: "Loja de roupas",
  pharmacy: "Farmácia",
  hospital: "Hospital",
  doctor: "Médico",
  dentist: "Dentista",
  veterinary_care: "Veterinário",
  gym: "Academia",
  school: "Escola",
  primary_school: "Escola",
  secondary_school: "Escola",
  university: "Universidade",
  park: "Parque",
  amusement_park: "Parque de diversões",
  zoo: "Zoológico",
  bank: "Banco",
  atm: "Caixa eletrônico",
  gas_station: "Posto de gasolina",
  parking: "Estacionamento",
  bus_station: "Ponto de ônibus",
  subway_station: "Estação de metrô",
  train_station: "Estação de trem",
  airport: "Aeroporto",
  lodging: "Hospedagem",
  church: "Igreja",
  museum: "Museu",
  movie_theater: "Cinema",
  library: "Biblioteca",
  post_office: "Correios",
  police: "Polícia",
  beauty_salon: "Salão de beleza",
  hair_care: "Cabeleireiro",
};

const humanizeType = (types: string[] | undefined): string | undefined => {
  if (!types || types.length === 0) return undefined;
  for (const t of types) {
    if (TYPE_LABELS[t]) return TYPE_LABELS[t];
  }
  // Genérico: pega o primeiro tipo "real", ignorando os meta (point_of_interest, establishment).
  const first = types.find((t) => t !== "point_of_interest" && t !== "establishment");
  if (!first) return undefined;
  const cleaned = first.replace(/_/g, " ");
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};

/**
 * Carrega dados ricos do Google Places (foto, endereço, telefone, horário, site, etc.)
 * sob demanda — só dispara quando um placeId real é passado. Retorna campos vazios
 * com `loading: false` quando o id é inválido / Places não está disponível.
 *
 * Usado por:
 *  - PropertyLocationMap (clique nos nossos próprios markers de POI categorizados)
 *  - MapSearchPage (clique nos ícones nativos do Google Maps via IconMouseEvent)
 *
 * Precisa ser chamado dentro de um filho de <GoogleMap> (usa useGoogleMap).
 */
export const usePlaceDetails = (placeId: string | null): PlaceDetails => {
  const map = useGoogleMap();
  const [details, setDetails] = useState<PlaceDetails>({ loading: false });

  useEffect(() => {
    if (!placeId || !map) {
      setDetails({ loading: false });
      return;
    }
    if (!looksLikePlaceId(placeId)) {
      setDetails({ loading: false });
      return;
    }
    if (typeof google === "undefined" || !google.maps?.places) {
      setDetails({ loading: false });
      return;
    }

    setDetails({ loading: true });
    let cancelled = false;
    const service = new google.maps.places.PlacesService(map);

    service.getDetails(
      {
        placeId,
        fields: [
          "name",
          "types",
          "rating",
          "user_ratings_total",
          "formatted_address",
          "formatted_phone_number",
          "website",
          "url",
          "opening_hours",
          "price_level",
          "photos",
          "geometry",
        ],
      },
      (place, status) => {
        if (cancelled) return;
        if (status !== google.maps.places.PlacesServiceStatus.OK || !place) {
          setDetails({ loading: false });
          return;
        }

        let photoUrl: string | undefined;
        try {
          const photo = place.photos?.[0];
          if (photo) photoUrl = photo.getUrl({ maxWidth: 600, maxHeight: 300 });
        } catch {
          // Foto indisponível — usamos fallback visual.
        }

        const oh = place.opening_hours as
          | (google.maps.places.PlaceOpeningHours & { open_now?: boolean })
          | undefined;
        const openNow = oh?.isOpen?.() ?? oh?.open_now;
        const loc = place.geometry?.location;

        setDetails({
          name: place.name,
          typeLabel: humanizeType(place.types),
          photoUrl,
          rating: place.rating,
          reviews: place.user_ratings_total,
          formattedAddress: place.formatted_address,
          phone: place.formatted_phone_number,
          website: place.website,
          googleMapsUrl: place.url,
          openNow,
          weekdayHours: oh?.weekday_text,
          priceLevel: place.price_level,
          position: loc ? { lat: loc.lat(), lng: loc.lng() } : undefined,
          loading: false,
        });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [placeId, map]);

  return details;
};
