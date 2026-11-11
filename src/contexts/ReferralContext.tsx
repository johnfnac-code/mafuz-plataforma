// Atribuição por link de corretor.
//
// Lê `?corretor=<token>` em QUALQUER rota, resolve o token no servidor uma única
// vez e guarda o resultado em sessionStorage. A partir daí a atribuição vale pela
// SESSÃO INTEIRA — inclusive depois de o visitante pular para /contato ou navegar
// para outro imóvel. É isso que garante que todo lead da sessão vá para o corretor
// que encaminhou o link.
//
// A URL é limpa depois de capturar (mesmo padrão do Index.tsx com `?ref`), para o
// cliente não sair repassando um link com token embutido.
import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { storageKey } from "@/lib/brand";
import { REFERRAL_PARAM, resolveReferral } from "@/lib/dbReferral";

export interface ReferralBroker {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  creci: string;
  creci_uf: string;
  specialty: string | null;
  bio: string | null;
  areas_of_operation: string[] | null;
  years_experience: string | null;
  avg_rating: number;
  review_count: number;
  total_visits: number;
}

interface ReferralState {
  token: string;
  brokerUserId: string;
  propertyId: string;
}

interface ReferralContextValue {
  /** Token válido em vigor nesta sessão (null se não há atribuição). */
  token: string | null;
  brokerUserId: string | null;
  /** Imóvel de onde o link foi gerado — só para contexto/métrica. */
  originPropertyId: string | null;
  /** Card do corretor, para exibir no lugar da vitrine. */
  broker: ReferralBroker | null;
  /** true enquanto o token da URL está sendo resolvido. */
  loading: boolean;
  clear: () => void;
}

const STORAGE_KEY = storageKey("broker-referral");

const ReferralContext = createContext<ReferralContextValue>({
  token: null, brokerUserId: null, originPropertyId: null, broker: null, loading: false, clear: () => {},
});

const readStored = (): ReferralState | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReferralState;
    return parsed?.token && parsed?.brokerUserId ? parsed : null;
  } catch {
    return null;
  }
};

export const ReferralProvider = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  const [state, setState] = useState<ReferralState | null>(readStored);
  const [broker, setBroker] = useState<ReferralBroker | null>(null);
  const [loading, setLoading] = useState(false);

  const clear = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY);
    setState(null);
    setBroker(null);
  }, []);

  // Captura o token da URL. Roda em qualquer rota — o link aponta para o imóvel,
  // mas nada impede que ele seja colado noutra página.
  useEffect(() => {
    const token = new URLSearchParams(location.search).get(REFERRAL_PARAM);
    if (!token) return;

    // Já é o token em vigor → só limpa a URL, sem re-resolver (não conta 2 cliques).
    if (state?.token === token) {
      window.history.replaceState({}, "", location.pathname);
      return;
    }

    let cancelled = false;
    setLoading(true);
    (async () => {
      const resolved = await resolveReferral(token);
      if (cancelled) return;
      if (resolved) {
        const next: ReferralState = {
          token,
          brokerUserId: resolved.brokerUserId,
          propertyId: resolved.propertyId,
        };
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setState(next);
      }
      // Token inválido/expirado → segue sem atribuição, silenciosamente.
      setLoading(false);
      window.history.replaceState({}, "", location.pathname);
    })();
    return () => { cancelled = true; };
  }, [location.search, location.pathname, state?.token]);

  // Card do corretor atribuído (view pública, legível por anon).
  useEffect(() => {
    if (!state?.brokerUserId) { setBroker(null); return; }
    let cancelled = false;
    (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase as any)
        .from("broker_vitrine_cards")
        .select("*")
        .eq("user_id", state.brokerUserId)
        .maybeSingle();
      if (cancelled) return;
      // Corretor desaprovado/removido depois do link gerado → derruba a atribuição.
      if (!data) { clear(); return; }
      setBroker(data as ReferralBroker);
    })();
    return () => { cancelled = true; };
  }, [state?.brokerUserId, clear]);

  return (
    <ReferralContext.Provider
      value={{
        token: state?.token ?? null,
        brokerUserId: state?.brokerUserId ?? null,
        originPropertyId: state?.propertyId ?? null,
        broker,
        loading,
        clear,
      }}
    >
      {children}
    </ReferralContext.Provider>
  );
};

export const useReferral = () => useContext(ReferralContext);
