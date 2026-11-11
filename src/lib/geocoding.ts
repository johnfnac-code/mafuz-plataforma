// Helper de geocoding — usado tanto pelo backfill (script Node) quanto pelo
// PropertyEditModal (cliente). Mantém a mesma lógica de montagem de query e
// detecção de address censurado para que cadastro manual e sync Imoview
// produzam coordenadas comparáveis.
//
// Versão Node deste mesmo algoritmo vive em `scripts/backfill-geocoding.mjs`
// (intencionalmente duplicado: o script roda fora do bundler e não consegue
// importar TS). Se mudar a lógica aqui, espelhe lá.

export type GeocodingPrecision =
  | "ROOFTOP"
  | "RANGE_INTERPOLATED"
  | "GEOMETRIC_CENTER"
  | "APPROXIMATE";

export interface GeocodableAddress {
  address?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  cep?: string | null;
  condo_name?: string | null;
}

export interface GeocodingResult {
  lat: number;
  lng: number;
  precision: GeocodingPrecision;
  formattedAddress: string;
}

// Detecta address mascarado pelo Imoview ("**********, **"). Quando o
// corretor opta por não expor o endereço público, mandar isso pro Google
// polui a query e ele cai pro bairro (APPROXIMATE). Tratando como vazio, o
// CEP/condomínio assumem como sinal principal.
const isCensoredAddress = (s?: string | null): boolean =>
  !!s && /\*{3,}/.test(s);

/**
 * Monta a string de busca priorizando sinais fortes de POI (condomínio) e
 * deixando CEP como reforço de área no final. Ordem:
 *   [condo_name?] [, address?] [, neighborhood] [, city] [, state] [, cep?] [, "Brasil"]
 */
export function buildGeocodingQuery(a: GeocodableAddress): string {
  const parts: string[] = [];
  if (a.condo_name) parts.push(a.condo_name);
  if (a.address && !isCensoredAddress(a.address)) parts.push(a.address);
  if (a.neighborhood) parts.push(a.neighborhood);
  if (a.city) parts.push(a.city);
  parts.push(a.state || "MG");
  if (a.cep) parts.push(a.cep);
  parts.push("Brasil");
  return parts.filter(Boolean).join(", ");
}

/**
 * Chama a Google Geocoding API com o endereço montado.
 * Retorna `null` se a API key não estiver configurada, se a chamada falhar,
 * ou se o Google não encontrar nenhum match. Não joga exceção — o caller
 * decide o que fazer (provavelmente: salvar mesmo sem coord).
 */
export async function geocodeAddress(
  a: GeocodableAddress,
): Promise<GeocodingResult | null> {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  if (!apiKey) return null;

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", buildGeocodingQuery(a));
  url.searchParams.set("key", apiKey);
  url.searchParams.set("region", "br");

  try {
    const res = await fetch(url.toString());
    if (!res.ok) return null;
    const json = await res.json();
    if (json.status !== "OK" || !json.results?.[0]) return null;

    const r = json.results[0];
    return {
      lat: r.geometry.location.lat,
      lng: r.geometry.location.lng,
      precision: r.geometry.location_type as GeocodingPrecision,
      formattedAddress: r.formatted_address as string,
    };
  } catch {
    return null;
  }
}

/**
 * Compara dois conjuntos de campos de endereço para detectar se vale
 * re-geocodificar. Comparação case-insensitive e tolerante a espaços em
 * branco — assim "Belvedere" e "  belvedere " são iguais, evitando chamada
 * desnecessária à API.
 */
export function addressChanged(
  before: GeocodableAddress,
  after: GeocodableAddress,
): boolean {
  const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  return (
    norm(before.address) !== norm(after.address) ||
    norm(before.neighborhood) !== norm(after.neighborhood) ||
    norm(before.city) !== norm(after.city) ||
    norm(before.state) !== norm(after.state) ||
    norm(before.cep) !== norm(after.cep) ||
    norm(before.condo_name) !== norm(after.condo_name)
  );
}
