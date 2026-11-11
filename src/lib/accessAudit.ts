import { supabase } from "@/integrations/supabase/client";

// Camada de leitura dos marts de auditoria de acessos (Fase 2). As tabelas ainda
// não estão nos tipos gerados; mesmo padrão `db as any` de dbReferral.ts. A RLS
// já garante o escopo: dono lê o próprio (visão individual); agency/super_admin
// leem tudo (visão global).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type GeoLevel = "city" | "region" | "neighborhood";

export interface RankedProperty {
  property_id: string;
  title: string;
  neighborhood: string;
  city: string;
  access_count: number;
  view_count: number;
  distinct_users?: number;
  last_access_at?: string | null;
}

export interface GeoRank {
  geo_key: string;
  geo_label: string;
  access_count: number;
}

export interface EvolutionPoint {
  day: string;
  access_count: number;
}

const sinceDate = (days: number) =>
  new Date(Date.now() - days * 24 * 3600 * 1000).toISOString().slice(0, 10);

// Junta títulos/bairro dos imóveis a um conjunto de linhas de stats por id.
const attachPropertyMeta = async (
  rows: { property_id: string; access_count: number; view_count?: number; distinct_users?: number; last_access_at?: string | null }[],
): Promise<RankedProperty[]> => {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.property_id);
  const { data: props } = await supabase
    .from("properties")
    .select("id, title, neighborhood, city")
    .in("id", ids);
  const meta = new Map((props ?? []).map((p) => [p.id, p]));
  return rows.map((r) => {
    const m = meta.get(r.property_id) as { title?: string; neighborhood?: string; city?: string } | undefined;
    return {
      property_id: r.property_id,
      title: m?.title ?? "Imóvel removido",
      neighborhood: m?.neighborhood ?? "",
      city: m?.city ?? "",
      access_count: r.access_count,
      view_count: r.view_count ?? 0,
      distinct_users: r.distinct_users,
      last_access_at: r.last_access_at ?? null,
    };
  });
};

// ── VISÃO GLOBAL (admin) ─────────────────────────────────────
export const fetchGlobalPropertyRanking = async (limit = 10): Promise<RankedProperty[]> => {
  const { data } = await db
    .from("global_property_stats")
    .select("property_id, access_count, view_count, distinct_users")
    .order("access_count", { ascending: false })
    .limit(limit);
  return attachPropertyMeta(data ?? []);
};

// Ranking agregado por nível geográfico numa janela (agregação em JS — o volume
// diário de geo_access_daily é pequeno).
export const fetchGeoRanking = async (
  level: GeoLevel,
  days = 30,
  limit = 8,
): Promise<GeoRank[]> => {
  const { data } = await db
    .from("geo_access_daily")
    .select("geo_key, geo_label, access_count")
    .eq("geo_level", level)
    .gte("day", sinceDate(days));
  const agg = new Map<string, GeoRank>();
  (data ?? []).forEach((r: { geo_key: string; geo_label: string | null; access_count: number }) => {
    const cur = agg.get(r.geo_key) ?? { geo_key: r.geo_key, geo_label: r.geo_label ?? r.geo_key, access_count: 0 };
    cur.access_count += r.access_count;
    agg.set(r.geo_key, cur);
  });
  return Array.from(agg.values()).sort((a, b) => b.access_count - a.access_count).slice(0, limit);
};

// Evolução temporal do TOTAL de acessos. Usa geo_level='city' para não triplicar
// (cada evento gera 1 linha por nível; city cobre todo evento sem sobreposição).
export const fetchAccessEvolution = async (days = 30): Promise<EvolutionPoint[]> => {
  const { data } = await db
    .from("geo_access_daily")
    .select("day, access_count")
    .eq("geo_level", "city")
    .gte("day", sinceDate(days));
  const byDay = new Map<string, number>();
  (data ?? []).forEach((r: { day: string; access_count: number }) => {
    byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.access_count);
  });
  return Array.from(byDay.entries())
    .map(([day, access_count]) => ({ day, access_count }))
    .sort((a, b) => a.day.localeCompare(b.day));
};

// ── VISÃO INDIVIDUAL (usuário) ───────────────────────────────
export const fetchUserTopProperties = async (userId: string, limit = 6): Promise<RankedProperty[]> => {
  const { data } = await db
    .from("user_property_stats")
    .select("property_id, access_count, view_count, last_access_at")
    .eq("user_id", userId)
    .order("access_count", { ascending: false })
    .limit(limit);
  return attachPropertyMeta(data ?? []);
};

export const fetchUserRegionAffinity = async (
  userId: string,
  level: GeoLevel = "region",
  limit = 5,
): Promise<GeoRank[]> => {
  const { data } = await db
    .from("user_geo_affinity")
    .select("geo_key, geo_label, access_count")
    .eq("user_id", userId)
    .eq("geo_level", level)
    .order("access_count", { ascending: false })
    .limit(limit);
  return (data ?? []).map((r: { geo_key: string; geo_label: string | null; access_count: number }) => ({
    geo_key: r.geo_key,
    geo_label: r.geo_label ?? r.geo_key,
    access_count: r.access_count,
  }));
};
