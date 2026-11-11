import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type TourImageType = "flat" | "panorama360" | "depth_2_5d";

export interface TourImage {
  id: string;
  property_id: string;
  file_url: string;
  label: string | null;
  is_cover: boolean | null;
  sort_order: number | null;
  tour_type: TourImageType;
  depth_url: string | null;
  aspect_ratio: number | null;
}

/**
 * Busca todas as imagens de um imóvel ordenadas por sort_order, já com os
 * campos do tour imersivo (tour_type, depth_url, aspect_ratio).
 */
export function useTourImages(propertyId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["tour-images", propertyId],
    enabled: enabled && !!propertyId,
    queryFn: async (): Promise<TourImage[]> => {
      const { data, error } = await supabase
        .from("property_images")
        .select(
          "id, property_id, file_url, label, is_cover, sort_order, tour_type, depth_url, aspect_ratio",
        )
        .eq("property_id", propertyId!)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data ?? []) as TourImage[];
    },
    staleTime: 5 * 60 * 1000,
  });
}
