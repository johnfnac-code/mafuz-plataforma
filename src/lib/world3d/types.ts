/**
 * Tipos compartilhados do Mundo Real 3D.
 *
 * A camada `lib/world3d` é 100% livre de React: o motor three.js roda fora do
 * ciclo de render do React e conversa com a UI por eventos (ver `engine/events`).
 */

/** Coordenada geográfica simples. `lon` (não `lng`) para bater com o motor. */
export interface LatLon {
  lat: number;
  lon: number;
}

/**
 * Modos de navegação da câmera.
 * - `fly`    — órbita + WASD no ar (padrão)
 * - `walk`   — 1ª pessoa colada no terreno real
 * - `interior` — dentro do imóvel (planta paramétrica)
 */
export type WorldMode = "fly" | "walk" | "interior";

/** Presets de qualidade → `errorTarget` do 3d-tiles-renderer (menor = mais detalhe). */
export type QualityLevel = "ultra" | "alta" | "media" | "baixa";

/**
 * Imóvel no formato que o mundo 3D consome.
 *
 * É derivado do `Property` do Supabase por `adapter.ts` — o motor nunca vê o
 * shape do banco, o que mantém a camada 3D independente de mudanças de schema.
 */
export interface WorldProperty {
  id: string;
  name: string;
  address: string;
  lat: number;
  lon: number;
  price: number;
  /** Já formatado em BRL pelo adapter (respeita "Sob consulta"). */
  priceLabel: string;
  area: number;
  bedrooms: number;
  suites: number;
  garages: number;
  /** Andar, quando conhecido — usado pelo interior e pelo digital twin da obra. */
  floor?: number;
  /** "Lançamento" | "Pronto" | ... — vira o selo na ficha. */
  status?: string;
  description?: string;
  images: string[];
  /** Rota interna do site (`/imovel/:id`). */
  href?: string;
  wsiScore?: number;
}

/** Atalho de bairro do painel de busca. */
export interface WorldPlacePreset {
  name: string;
  lat: number;
  lon: number;
  /** Altura da câmera ao chegar, em metros. */
  alt: number;
}

/** Resultado de geocodificação exibido na lista da busca. */
export interface GeocodeHit {
  label: string;
  lat: number;
  lon: number;
}

/** Categorias de POI do OpenStreetMap renderizadas como marcos 3D. */
export type PoiCategory =
  | "restaurante"
  | "mercado"
  | "escola"
  | "saude"
  | "academia"
  | "lazer"
  | "banco"
  | "transporte";

export interface PoiItem {
  category: PoiCategory;
  name: string;
  lat: number;
  lon: number;
  /** Distância em metros até o centro atual. */
  distance: number;
}

/** Clima corrente (Open-Meteo ou Google Weather). */
export interface WeatherSnapshot {
  /** Ex.: "23°C · parcialmente nublado". */
  label: string;
  temperature: number;
  /** 0–100. Alimenta turbidez do céu, névoa e exposição. */
  cloudCover: number;
  /** mm — acima de zero liga as partículas de chuva. */
  precipitation: number;
}

/** Nota de qualidade de vida (Places + Solar + trânsito). */
export interface LocationScore {
  total: number;
  conveniences: number;
  sunlight: number;
  mobility: number;
  /** Horas de sol por ano no telhado (Solar API), quando disponível. */
  sunshineHours?: number;
  panelCount?: number;
}

/** Estado observável do motor — é o que a UI React renderiza. */
export interface WorldSnapshot {
  status: "booting" | "loading" | "ready" | "error";
  errorMessage: string | null;
  mode: WorldMode;
  /** Voo livre com pointer lock (só faz sentido em `mode === "fly"`). */
  freeFlight: boolean;
  placeName: string;
  lat: number;
  lon: number;
  fps: number;
  /** Altura da câmera acima do terreno, em metros. */
  altitude: number;
  /** Rumo da câmera em graus (0 = norte) — alimenta a bússola. */
  heading: number;
  attribution: string;
  hour: number;
  dayOfYear: number;
  exposure: number;
  speed: number;
  /** Qualidade em vigor agora — pode estar abaixo do teto por ajuste automático. */
  quality: QualityLevel;
  /** Qualidade escolhida pelo usuário; é o que o seletor mostra. */
  qualityCeiling: QualityLevel;
  weather: WeatherSnapshot | null;
  selectedPropertyId: string | null;
  /** Contagem por categoria da última varredura de POIs. */
  poiCounts: Partial<Record<PoiCategory, number>> | null;
  poiActive: boolean;
  poiLoading: boolean;
  hiddenPoiCategories: PoiCategory[];
  routeMode: boolean;
  routeSummary: string | null;
  cityLifeActive: boolean;
  trafficAvailable: boolean;
  trafficActive: boolean;
  tourActive: boolean;
  /** Interior: móveis visíveis e modo dollhouse (planta 3D sem teto). */
  furnitureVisible: boolean;
  dollhouse: boolean;
  /** Fase da obra (0–1) quando o digital twin está aberto. */
  constructionPhase: number | null;
}
