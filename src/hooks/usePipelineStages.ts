import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_STAGES, type PipelineStage, type PipelineStageRow } from "@/lib/pipelineStages";

// pipeline_stages ainda não está nos types gerados (types.ts é UTF-16 e não
// deve ser editado à mão). Acessamos via cast — o resto do app continua tipado.
const db = supabase as any;

interface UsePipelineStagesResult {
  stages: PipelineStage[];
  /** true quando a agência já materializou etapas próprias na tabela. */
  isCustom: boolean;
  loading: boolean;
  refetch: () => void;
}

/**
 * Lê as etapas do funil de uma agência. Cai no DEFAULT_STAGES quando a
 * agência ainda não customizou nada, de modo que o Kanban nunca fica vazio.
 *
 * @param agencyUserId id do dono da agência. Para corretores, passe o
 *        agency_user_id da agência onde ele atua (não o id do corretor).
 */
export function usePipelineStages(agencyUserId: string | null | undefined): UsePipelineStagesResult {
  const [stages, setStages] = useState<PipelineStage[]>(DEFAULT_STAGES);
  const [isCustom, setIsCustom] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!agencyUserId) { setStages(DEFAULT_STAGES); setIsCustom(false); setLoading(false); return; }
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data } = await db
        .from("pipeline_stages")
        .select("*")
        .eq("agency_user_id", agencyUserId)
        .order("sort_order", { ascending: true });
      if (cancelled) return;
      const rows = (data as PipelineStageRow[] | null) || [];
      if (rows.length > 0) {
        setStages(rows.map(r => ({ key: r.key, label: r.label, color: r.color, is_won: r.is_won, is_lost: r.is_lost })));
        setIsCustom(true);
      } else {
        setStages(DEFAULT_STAGES);
        setIsCustom(false);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [agencyUserId, tick]);

  const refetch = useCallback(() => setTick(t => t + 1), []);

  return { stages, isCustom, loading, refetch };
}

/**
 * Persiste a configuração de etapas de uma agência. Estratégia simples e
 * robusta: apaga as etapas atuais e reinsere a lista final na ordem dada.
 * As keys são preservadas, então os leads continuam apontando para a etapa
 * certa. Leads cuja etapa foi removida são reatribuídos à primeira etapa.
 */
export async function persistPipelineStages(
  agencyUserId: string,
  stages: PipelineStage[],
): Promise<{ error: string | null }> {
  if (stages.length === 0) return { error: "O funil precisa de ao menos uma etapa." };

  const keys = stages.map(s => s.key);
  const rows = stages.map((s, i) => ({
    agency_user_id: agencyUserId,
    key: s.key,
    label: s.label,
    color: s.color,
    sort_order: i,
    is_won: s.is_won,
    is_lost: s.is_lost,
  }));

  // Reatribui leads órfãos (etapas removidas) para a primeira etapa, evitando
  // cards que somem do board por ficarem numa coluna inexistente.
  const fallbackKey = keys[0];
  const { data: orphanLeads } = await db
    .from("agency_leads")
    .select("id, stage")
    .eq("agency_user_id", agencyUserId)
    .not("stage", "in", `(${keys.map(k => `"${k}"`).join(",")})`);
  if (orphanLeads && orphanLeads.length > 0) {
    const ids = (orphanLeads as { id: string }[]).map(o => o.id);
    await db.from("agency_leads").update({ stage: fallbackKey }).in("id", ids);
  }

  const del = await db.from("pipeline_stages").delete().eq("agency_user_id", agencyUserId);
  if (del.error) return { error: del.error.message };
  const ins = await db.from("pipeline_stages").insert(rows);
  if (ins.error) return { error: ins.error.message };
  return { error: null };
}
