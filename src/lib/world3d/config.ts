/**
 * Configuração do Mundo Real 3D: chaves, qualidade, paleta e atalhos.
 */

import type { PoiCategory, QualityLevel, WorldPlacePreset } from "./types";

/**
 * Chave do Google usada pelos Photorealistic 3D Tiles.
 *
 * Fica numa variável própria porque a Map Tiles API costuma exigir uma chave com
 * restrições diferentes da que o site usa para Maps JS / Geocoding. Quando a
 * variável dedicada não existe, caímos na chave geral — assim o ambiente de dev
 * continua funcionando com uma única chave configurada.
 */
export const getTilesApiKey = (): string =>
  (import.meta.env.VITE_GOOGLE_MAP_TILES_API_KEY as string | undefined) ||
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ||
  "";

/** Chave usada por Places / Solar / Street View / Geocoding dentro do mundo. */
export const getMapsApiKey = (): string =>
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ||
  (import.meta.env.VITE_GOOGLE_MAP_TILES_API_KEY as string | undefined) ||
  "";

/** Trânsito ao vivo é opcional: sem chave TomTom o recurso nem aparece na UI. */
export const getTomTomKey = (): string =>
  (import.meta.env.VITE_TOMTOM_API_KEY as string | undefined) || "";

/**
 * `errorTarget` do 3d-tiles-renderer por preset — erro de tela tolerado, em
 * pixels do buffer de desenho. Menor = o renderer desce mais níveis da árvore de
 * LOD antes de parar = mais detalhe, mais download, mais GPU.
 * O padrão da biblioteca é 16.
 *
 * Não adianta baixar indefinidamente: os tiles do Google têm um nível mais
 * fino, com erro geométrico da ordem de 1 m. Pedir menos que isso não traz
 * detalhe nenhum — só faz o renderer percorrer a árvore até as folhas e
 * gastar orçamento à toa. A 100 m de distância, `errorTarget` 8 já pede o
 * nível mais fino que existe.
 */
export const QUALITY_ERROR_TARGET: Record<QualityLevel, number> = {
  ultra: 5,
  alta: 8,
  media: 16,
  baixa: 32,
};

/**
 * Resolução de renderização por preset (teto do `devicePixelRatio`).
 *
 * Numa tela HiDPI o custo de fragmento dobra em cada eixo — é o item mais caro
 * do frame e o que o escalonamento por `errorTarget` sozinho não alcançava.
 * Ceder resolução é o que devolve fluidez quando a geometria já está no limite.
 */
export const QUALITY_PIXEL_RATIO: Record<QualityLevel, number> = {
  ultra: 2,
  alta: 1.75,
  media: 1.5,
  baixa: 1.25,
};

/**
 * Teto de memória residente de tiles por preset, em MB.
 *
 * É o que mais pesa na sensação de qualidade em voo: com pouco cache o renderer
 * descarta tiles que você vai revisitar em segundos e fica rebaixando o que já
 * tinha carregado. O padrão da biblioteca é 400 MB.
 */
export const QUALITY_MEMORY_MB: Record<QualityLevel, number> = {
  ultra: 1100,
  alta: 800,
  media: 550,
  baixa: 350,
};

/**
 * Orçamento real de memória: o preset limitado pelo que a máquina tem.
 * `deviceMemory` só existe em navegadores Chromium; sem ele assumimos 8 GB, que
 * é o meio da distribuição de desktop, e nunca passamos de ~12% da RAM.
 */
export const resolveMemoryBudgetBytes = (quality: QualityLevel): number => {
  const deviceMemoryGb =
    (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const capMb = deviceMemoryGb * 1024 * 0.12;
  return Math.round(Math.min(QUALITY_MEMORY_MB[quality], capMb) * 1024 * 1024);
};

/** Ordem de degradação automática quando o FPS cai (melhor → pior). */
export const QUALITY_ORDER: QualityLevel[] = ["ultra", "alta", "media", "baixa"];

export const QUALITY_LABEL: Record<QualityLevel, string> = {
  ultra: "Máxima",
  alta: "Alta",
  media: "Média",
  baixa: "Básica",
};

/**
 * Piso de voo: altura mínima da câmera acima do terreno, em metros.
 *
 * Abaixo de ~100 m a fotogrametria do Google chega ao seu nível mais fino e a
 * malha vira cera derretida — nenhum parâmetro nosso melhora isso, porque o
 * dado simplesmente acaba. Em vez de deixar o usuário chegar lá e concluir que
 * a plataforma é ruim, o voo para no topo de um prédio grande: daqui para cima
 * a cidade sempre se sustenta.
 *
 * 140 m ≈ 45 pavimentos, com folga sobre as torres mais altas de BH e da Vila
 * da Serra. É o único número a mexer se a altura precisar de ajuste.
 */
export const MIN_FLIGHT_ALTITUDE_M = 140;

/** Folga da câmera no modo rua — altura de olho de pedestre. */
export const WALK_EYE_CLEARANCE_M = 1.6;

/** Dourado MAFUZ — usado tanto nos materiais 3D quanto no HUD. */
export const WORLD_GOLD_HEX = 0xe0a63c;
export const WORLD_GOLD = "#8c8a85";

/** Ponto de partida: Vale do Sereno, Nova Lima. */
export const DEFAULT_VIEW: WorldPlacePreset = {
  name: "Vale do Sereno",
  lat: -19.9691,
  lon: -43.9337,
  alt: 750,
};

/** Atalhos de bairro do painel de busca. */
export const NEIGHBORHOOD_PRESETS: WorldPlacePreset[] = [
  { name: "Vila da Serra", lat: -19.98, lon: -43.9412, alt: 900 },
  { name: "Vale do Sereno", lat: -19.9691, lon: -43.9337, alt: 750 },
  { name: "Belvedere", lat: -19.9745, lon: -43.944, alt: 750 },
  { name: "Vale dos Cristais", lat: -19.993, lon: -43.918, alt: 900 },
  { name: "Centro N. Lima", lat: -19.9858, lon: -43.847, alt: 900 },
  { name: "Pça Liberdade", lat: -19.932, lon: -43.9378, alt: 650 },
  { name: "Savassi", lat: -19.937, lon: -43.935, alt: 650 },
  { name: "Lourdes", lat: -19.9315, lon: -43.9425, alt: 650 },
];

/**
 * Metadados das categorias de POI.
 * `query` é o filtro Overpass QL aplicado a `node[...]` e `way[...]`.
 */
export const POI_CATEGORIES: Record<
  PoiCategory,
  { label: string; color: number; cssColor: string; query: string }
> = {
  restaurante: {
    label: "Restaurantes",
    color: 0xe8834a,
    cssColor: "#E8834A",
    query: 'amenity~"restaurant|cafe|bar|fast_food"',
  },
  mercado: {
    label: "Mercados",
    color: 0x4aa35e,
    cssColor: "#4AA35E",
    query: 'shop~"supermarket|convenience|bakery|greengrocer"',
  },
  escola: {
    label: "Escolas",
    color: 0x4a79c4,
    cssColor: "#4A79C4",
    query: 'amenity~"school|kindergarten|university|college"',
  },
  saude: {
    label: "Saúde",
    color: 0xc44a4a,
    cssColor: "#C44A4A",
    query: 'amenity~"hospital|clinic|pharmacy|doctors|dentist"',
  },
  academia: {
    label: "Academias",
    color: 0xb05cc4,
    cssColor: "#B05CC4",
    query: 'leisure~"fitness_centre|sports_centre"',
  },
  lazer: {
    label: "Praças e parques",
    color: 0x3ea88c,
    cssColor: "#3EA88C",
    query: 'leisure~"park|playground|garden|pitch"',
  },
  banco: {
    label: "Bancos",
    color: 0xc9a961,
    cssColor: "#C9A961",
    query: 'amenity~"bank|atm"',
  },
  transporte: {
    label: "Transporte",
    color: 0x7a8ca0,
    cssColor: "#7A8CA0",
    query: 'highway~"bus_stop"',
  },
};

export const POI_CATEGORY_KEYS = Object.keys(POI_CATEGORIES) as PoiCategory[];

/** Decoder Draco do Google — os tiles fotorrealistas vêm comprimidos. */
export const DRACO_DECODER_PATH = "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";

/** Chave do localStorage que marca que o usuário já viu o onboarding. */
export const ONBOARDING_STORAGE_KEY = "ws_world3d_onboarding";
