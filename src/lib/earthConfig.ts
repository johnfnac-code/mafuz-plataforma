/**
 * Configuração que a página /earth entrega ao MAFUZ Earth (public/earth):
 * chave do Google, catálogo real da MAFUZ, API (função earth-api) e o link
 * de contato. O app do Earth lê isto de window.parent.__MAFUZ_EARTH__.
 */
import { supabase } from "@/integrations/supabase/client";
import { linkGabi, msgImovel } from "@/lib/mensagensGabi";
import { formatBRL } from "@/lib/propertyValuation";
import { mapDbRowToProperty, type PropertyRow } from "@/lib/dbProperty";

type Linha = {
  id: string; title: string; property_type: string | null; listing_type: string | null; price: number | null;
  neighborhood: string | null; city: string | null; state: string | null; address: string | null;
  latitude: number | null; longitude: number | null; geocoding_precision: string | null;
  bedrooms: number | null; suites: number | null; parking_spots: number | null; area_built: number | null; area_total: number | null;
  external_id: string | null; description: string | null;
};

const COLUNAS = "id, title, property_type, listing_type, price, neighborhood, city, state, address, latitude, longitude, geocoding_precision, bedrooms, suites, parking_spots, area_built, area_total, external_id, description";

/** Estoque publicado no formato do catálogo do Earth (sem nota de qualidade nem "preço justo"). */
export async function catalogoMafuz() {
  const linhas: Linha[] = [];
  // Todo o estoque publicado (2.225 hoje), com as coordenadas gravadas pelo Google.
  for (let de = 0; de < 5000; de += 500) {
    const { data, error } = await supabase.from("properties").select(COLUNAS).eq("status", "published")
      .order("updated_at", { ascending: false }).range(de, de + 499);
    if (error) throw error;
    linhas.push(...((data ?? []) as unknown as Linha[]));
    if ((data ?? []).length < 500) break;
  }
  const fotos: Record<string, string[]> = {};
  for (let i = 0; i < linhas.length; i += 300) {
    const { data } = await supabase.from("property_images").select("property_id, file_url, is_cover, sort_order")
      .in("property_id", linhas.slice(i, i + 300).map((l) => l.id)).order("is_cover", { ascending: false }).order("sort_order");
    for (const f of (data ?? []) as { property_id: string; file_url: string }[]) {
      const lista = (fotos[f.property_id] ??= []);
      if (lista.length < 6) lista.push(f.file_url);
    }
  }
  // Sem coordenada no banco (geocodificação ainda não rodou): a mesma posição
  // aproximada por bairro que o mapa do site usa, marcada como aproximada.
  const posicao = (l: Linha) => mapDbRowToProperty(l as unknown as PropertyRow, []).coordinates;
  return linhas.map((l) => ({
    id: l.id,
    titulo: l.title,
    tipo: l.property_type || "Imóvel",
    finalidade: l.listing_type === "rent" ? "aluguel" : "venda",
    preco: Number(l.price) || 0,
    area_m2: Number(l.area_built ?? l.area_total ?? 0) || null,
    quartos: l.bedrooms ?? null,
    suites: l.suites ?? null,
    vagas: l.parking_spots ?? null,
    bairro: l.neighborhood || "",
    cidade: l.city || "",
    uf: l.state || "MG",
    endereco: l.address && !/\*{3,}/.test(l.address) ? l.address : [l.neighborhood, l.city].filter(Boolean).join(", "),
    lat: l.latitude ?? posicao(l).lat,
    lng: l.longitude ?? posicao(l).lng,
    // Coordenada de bairro (endereço incompleto) aparece como aproximada.
    localizacao: l.latitude != null && (l.geocoding_precision === "ROOFTOP" || l.geocoding_precision === "RANGE_INTERPOLATED") ? "exata" : "aproximada",
    wsi: null,
    resumo: (l.description || "").replace(/\s+/g, " ").slice(0, 180),
    fotos: fotos[l.id] ?? [],
    codigo: l.external_id,
  }));
}


export const chaveDoEarth = () => String(import.meta.env.VITE_EARTH_GOOGLE_KEY || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();

export const montarConfigEarth = (token: () => string) => ({
  googleMapsApiKey: chaveDoEarth(),
  api: `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/earth-api`,
  anon: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  token,
  catalogo: catalogoMafuz,
  demo: true,
  whatsapp: (im: { titulo?: string; tipo?: string; bairro?: string; cidade?: string; preco?: number; codigo?: string | null }) =>
    linkGabi(msgImovel({ titulo: im.titulo, tipo: im.tipo, bairro: im.bairro, cidade: im.cidade, preco: im.preco ? formatBRL(im.preco) : "", codigo: im.codigo || undefined })),
});
