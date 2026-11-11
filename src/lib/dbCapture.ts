// Pool de captação — imóveis de proprietário particular ainda sem corretor
// captador. Ver a migration 20260808120000_broker_capture_pool.sql.
//
// As duas RPCs são novas e ainda não estão no types.ts gerado (que é UTF-16 e
// não deve ser editado à mão), então o acesso passa pelo client destipado.
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";

const db = supabase as unknown as SupabaseClient;

export interface CapturePoolItem {
  id: string;
  title: string;
  neighborhood: string;
  city: string;
  price: number;
  bedrooms: number | null;
  bathrooms: number | null;
  area_total: number | null;
  property_type: string;
  listing_type: string;
  created_at: string;
}

interface CapturePoolRow extends Omit<CapturePoolItem, "price"> {
  price: number | string;
  total_count: number | string;
}

/**
 * Página do pool. `total` vem repetido em cada linha (COUNT sobre a CTE) — é a
 * contagem do pool inteiro, não da página, e alimenta o badge do card.
 */
export const fetchCapturePool = async (
  limit = 30,
  offset = 0,
): Promise<{ items: CapturePoolItem[]; total: number }> => {
  const { data, error } = await db.rpc("list_capture_pool", {
    p_limit: limit,
    p_offset: offset,
  });
  if (error) return { items: [], total: 0 };

  const rows = (data as CapturePoolRow[]) || [];
  return {
    items: rows.map(({ total_count, ...r }) => ({ ...r, price: Number(r.price) || 0 })),
    total: rows.length > 0 ? Number(rows[0].total_count) || 0 : 0,
  };
};

const ERROR_LABELS: Record<string, string> = {
  nao_autenticado: "Você precisa estar logado.",
  nao_corretor: "Apenas corretores cadastrados podem captar imóveis.",
  nao_aprovado: "Seu cadastro está em análise. Você poderá captar imóveis após a aprovação.",
  imovel_inexistente: "Imóvel não encontrado.",
  imovel_nao_publicado: "Este imóvel não está publicado.",
  ja_captado: "Outro corretor captou este imóvel primeiro.",
  imovel_proprio: "Este imóvel já é seu.",
  fora_do_pool: "Este imóvel não está no pool de captação.",
  limite_atingido: "Você atingiu o limite de 20 captações simultâneas.",
};

export const claimPropertyCapture = async (
  propertyId: string,
): Promise<{ ok: boolean; error?: string }> => {
  const { error } = await db.rpc("claim_property_capture", { p_property_id: propertyId });
  if (!error) return { ok: true };
  const key = Object.keys(ERROR_LABELS).find((k) => error.message?.includes(k));
  return { ok: false, error: key ? ERROR_LABELS[key] : "Não foi possível captar este imóvel." };
};
