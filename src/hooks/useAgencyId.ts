import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getMyAgencyId } from "@/lib/agency";

// Resolve o tenant de agência que o usuário logado administra.
//
// Antes do multi-admin, todo componente de agência usava `user.id` direto como
// agency_user_id — o que só funciona para o founder. Com agency_members, um
// co-admin administra o tenant do founder, então o id precisa ser resolvido via
// my_agency_ids(). O founder recebe o próprio uid pelo seed, então o valor é o
// mesmo de antes (back-compat).
//
// Fallback para user.id enquanto carrega evita um flash de "sem agência" e
// mantém o comportamento do founder caso a RPC falhe.
export const useAgencyId = (): { agencyId: string | null; loading: boolean } => {
  const { user } = useAuth();
  const [agencyId, setAgencyId] = useState<string | null>(user?.id ?? null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setAgencyId(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    getMyAgencyId().then((id) => {
      if (cancelled) return;
      // Se não houver vínculo resolvido, mantém user.id (founder/back-compat).
      setAgencyId(id ?? user.id);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [user]);

  return { agencyId, loading };
};
