/**
 * O usuário anuncia alguma coisa? (imóvel ou móvel, sob qualquer perfil)
 *
 * ── O PROBLEMA QUE ISTO RESOLVE ────────────────────────────────────────────
 * O menu do painel era montado a partir do PERFIL, e "Meus Imóveis" só existia
 * para proprietário, corretor e imobiliária. Só que `/anunciar` exige apenas
 * estar logado: um comprador anuncia normalmente, o imóvel é gravado com o
 * `user_id` dele — e depois some. A tela de sucesso ainda promete "acompanhe
 * pelo seu painel de controle", e no painel dele não há aba nenhuma que mostre
 * aquilo. O anúncio existe, recebe visita, e o dono não tem por onde ver.
 *
 * ── A CORREÇÃO ─────────────────────────────────────────────────────────────
 * Ser dono de um anúncio é FATO, não papel. Quem tem imóvel ou móvel anunciado
 * recebe as abas de gestão, seja qual for o perfil ativo. O comprador que
 * anuncia continua comprador — e passa a enxergar o que anunciou.
 *
 * A contagem usa `head: true` + `count: exact`: só o número volta, sem trazer
 * linha nenhuma. É consulta de menu, roda em toda abertura do painel.
 */

import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";

// `furniture` ainda não está no types.ts gerado (UTF-16, não se edita à mão).
const db = supabase as unknown as SupabaseClient;

export interface OwnedListings {
  properties: number;
  furniture: number;
  /** Anuncia qualquer coisa — o que decide a aba aparecer. */
  hasAny: boolean;
  loading: boolean;
}

const contar = async (tabela: string, userId: string): Promise<number> => {
  const { count, error } = await db
    .from(tabela)
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  // Erro aqui (RLS, tabela ausente) não pode derrubar o painel: sem contagem,
  // o menu só fica sem a aba — o mesmo estado de quem não anuncia nada.
  return error ? 0 : count ?? 0;
};

export const useOwnedListings = (user: User | null): OwnedListings => {
  const [state, setState] = useState<OwnedListings>({
    properties: 0,
    furniture: 0,
    hasAny: false,
    loading: true,
  });

  useEffect(() => {
    if (!user) {
      setState({ properties: 0, furniture: 0, hasAny: false, loading: false });
      return;
    }
    let ativo = true;
    (async () => {
      const [properties, furniture] = await Promise.all([
        contar("properties", user.id),
        contar("furniture", user.id),
      ]);
      if (!ativo) return;
      setState({
        properties,
        furniture,
        hasAny: properties > 0 || furniture > 0,
        loading: false,
      });
    })();
    return () => { ativo = false; };
  }, [user]);

  return state;
};
