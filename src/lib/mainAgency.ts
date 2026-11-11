import { supabase } from "@/integrations/supabase/client";

// Resolve o id da agência principal (destinatária das capturas públicas de lead)
// a partir da fonte canônica no banco (RPC de agência principal lê app_settings),
// em vez de constantes hardcoded espalhadas pelo front que saem de sincronia a
// cada troca de admin. O resultado é cacheado por sessão.
let cached: string | null | undefined;

export async function getMainAgencyId(): Promise<string | null> {
  if (cached !== undefined) return cached;
  const { data, error } = await supabase.rpc("mafuz_main_agency_id");
  cached = error ? null : ((data as string | null) ?? null);
  return cached;
}
