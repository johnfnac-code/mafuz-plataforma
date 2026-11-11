import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { aoMudarArea, areaDisponivel, favoritarNaArea, minhaArea, tokenArea } from "@/lib/areaCliente";

/**
 * Favoritos da ficha do imóvel.
 * - Com conta no site: tabela `favorites` do Supabase (como antes).
 * - Sem conta: área do cliente com login pelo WhatsApp (favoritos guardados
 *   pela Gabi, que passa a conhecer o gosto do cliente). Sem acesso ainda,
 *   leva para o login (aba Cliente) e salva o imóvel logo depois de entrar.
 */
export const useFavorites = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [area, setArea] = useState<boolean>(() => !!tokenArea());

  useEffect(() => aoMudarArea(() => setArea(!!tokenArea())), []);

  useEffect(() => {
    if (user) {
      supabase
        .from("favorites")
        .select("property_id")
        .eq("user_id", user.id)
        .then(({ data }) => {
          setFavoriteIds((data || []).map((f: { property_id: string }) => f.property_id));
        });
      return;
    }
    if (area) {
      minhaArea()
        .then((d) => setFavoriteIds(d.favoritos))
        .catch(() => setFavoriteIds([]));
    }
  }, [user, area]);

  const toggleFavorite = useCallback(
    async (propertyId: string, codigo?: string | null) => {
      if (!user) {
        const chave = codigo || propertyId;
        if (!area || !areaDisponivel()) {
          if (areaDisponivel()) {
            navigate(`/login?perfil=cliente&salvar=${encodeURIComponent(chave)}`);
            return;
          }
          toast({ title: "Entre para salvar", description: "Entre na sua conta para salvar favoritos.", variant: "destructive" });
          return;
        }
        setLoading(true);
        try {
          const jaSalvo = favoriteIds.includes(chave) || favoriteIds.includes(propertyId);
          const lista = await favoritarNaArea(chave, jaSalvo ? "remover" : "adicionar");
          setFavoriteIds(lista);
          toast({ title: jaSalvo ? "Removido dos favoritos" : "Salvo na sua área" });
        } catch {
          toast({ title: "Não foi possível salvar", description: "Tente novamente.", variant: "destructive" });
        } finally {
          setLoading(false);
        }
        return;
      }
      setLoading(true);
      try {
        const isFav = favoriteIds.includes(propertyId);
        if (isFav) {
          await supabase.from("favorites").delete().eq("user_id", user.id).eq("property_id", propertyId);
          setFavoriteIds((prev) => prev.filter((id) => id !== propertyId));
          toast({ title: "Removido dos favoritos" });
        } else {
          await supabase.from("favorites").insert({ user_id: user.id, property_id: propertyId });
          setFavoriteIds((prev) => [...prev, propertyId]);
          toast({ title: "Adicionado aos favoritos" });
        }
      } catch {
        toast({ title: "Erro", description: "Tente novamente.", variant: "destructive" });
      } finally {
        setLoading(false);
      }
    },
    [user, area, favoriteIds, toast, navigate],
  );

  const isFavorite = useCallback(
    (propertyId: string, codigo?: string | null) => favoriteIds.includes(propertyId) || (!!codigo && favoriteIds.includes(codigo)),
    [favoriteIds],
  );

  return { favoriteIds, toggleFavorite, isFavorite, loading };
};
