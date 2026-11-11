import { supabase } from "@/integrations/supabase/client";
import { getAnonSessionId } from "@/lib/session";

// Cliente da recomendação determinística por região (edge function
// recommend-by-region). Shape compatível com o card já usado no BuyerDashboard.
export interface RegionRecommendationProperty {
  id: string;
  title: string;
  neighborhood: string;
  city: string;
  price: number;
  bedrooms: number;
  suites: number;
  bathrooms: number;
  parking_spots: number;
  area_total: number;
  area_built: number;
  property_type: string;
}

export interface RegionRecommendation {
  property_id: string;
  match_score: number;
  justification: string;
  property: RegionRecommendationProperty;
}

export interface RegionRecommendationResult {
  recommendations: RegionRecommendation[];
  summary: string;
}

export const fetchRegionRecommendations = async (
  opts: { limit?: number; excludeViewed?: boolean } = {},
): Promise<RegionRecommendationResult> => {
  // sessionId permite personalizar visitante anônimo (Home). Para usuário
  // logado o servidor ignora o campo e usa os marts consolidados.
  const { data, error } = await supabase.functions.invoke<RegionRecommendationResult & { error?: string }>(
    "recommend-by-region",
    { body: { ...opts, sessionId: getAnonSessionId() || undefined } },
  );
  if (error || !data || data.error) {
    return { recommendations: [], summary: "" };
  }
  return { recommendations: data.recommendations ?? [], summary: data.summary ?? "" };
};
