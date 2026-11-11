import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TourImage, TourImageType } from "./useTourImages";

export interface DepthMapResult {
  depth_url: string | null;
  tour_type: TourImageType;
  cached?: boolean;
  error?: string;
}

/**
 * Resolve o depth map de uma imagem para o tour 2.5D.
 *
 * - Se a imagem já tem `depth_url` ou é `panorama360` → retorna sem chamada
 * - Senão invoca a edge function `generate-depth-map` que:
 *     1) Detecta panorama equirretangular (aspect ≈ 2:1) e marca como tal
 *     2) Caso contrário, chama Replicate (Depth Anything v2) e cacheia no
 *        bucket `property-depth-maps`
 *
 * Primeiro uso: ~3–5s. Próximos: instantâneo (DB cache + storage CDN).
 */
export function useDepthMap(image: TourImage | null | undefined) {
  const qc = useQueryClient();

  return useQuery({
    queryKey: ["depth-map", image?.id],
    enabled: !!image,
    staleTime: Infinity,
    retry: 1,
    queryFn: async (): Promise<DepthMapResult> => {
      if (!image) {
        return { depth_url: null, tour_type: "flat" };
      }

      // 1. Panorama real: nada a gerar
      if (image.tour_type === "panorama360") {
        return { depth_url: null, tour_type: "panorama360", cached: true };
      }

      // 2. Já cacheado no DB
      if (image.tour_type === "depth_2_5d" && image.depth_url) {
        return { depth_url: image.depth_url, tour_type: "depth_2_5d", cached: true };
      }

      // 3. Sob demanda — invoca a edge function
      const { data, error } = await supabase.functions.invoke<DepthMapResult>(
        "generate-depth-map",
        { body: { image_id: image.id } },
      );

      if (error) {
        return {
          depth_url: null,
          tour_type: "flat",
          error: error.message,
        };
      }

      // Invalida cache de tour-images para refletir o tour_type novo
      qc.invalidateQueries({ queryKey: ["tour-images", image.property_id] });

      return data ?? { depth_url: null, tour_type: "flat" };
    },
  });
}

/**
 * Helper para o classificador client-side: quando carregamos uma imagem `flat`
 * e descobrimos aspect ratio ≈ 2.0, marcamos como panorama360 sem custos.
 */
export function useMarkAsPanorama() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ imageId, aspectRatio }: { imageId: string; aspectRatio: number }) => {
      const { error } = await supabase
        .from("property_images")
        .update({ tour_type: "panorama360", aspect_ratio: aspectRatio })
        .eq("id", imageId);
      if (error) throw error;
    },
    onSuccess: (_d, { imageId }) => {
      qc.invalidateQueries({ queryKey: ["tour-images"] });
      qc.invalidateQueries({ queryKey: ["depth-map", imageId] });
    },
  });
}
