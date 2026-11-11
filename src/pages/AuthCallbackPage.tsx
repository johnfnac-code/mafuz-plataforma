import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { consumePostLoginDest, readAuthUrlError } from "@/lib/authRedirect";

/**
 * Ponto de pouso do login social — a única URL que precisa estar na allowlist
 * de Redirect URLs do Supabase.
 *
 * Antes o provedor devolvia o usuário direto no destino final (`/dashboard`,
 * `/anunciar`…). Como cada destino precisava estar liberado no painel, um que
 * não estivesse fazia o GoTrue jogar o usuário no Site URL — a home, deslogado
 * e sem aviso. Concentrar o retorno aqui deixa a allowlist com uma entrada só e
 * dá um lugar para o erro aparecer.
 */
const AuthCallbackPage = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [falhou, setFalhou] = useState(false);

  // Erro devolvido pelo provedor (?error= ou #error=): não há sessão a esperar.
  const urlError = readAuthUrlError();

  useEffect(() => {
    if (!urlError) return;
    // O toast quem dá é o AuthErrorWatcher, que roda em qualquer rota — aqui só
    // tiramos o usuário da tela de espera.
    navigate("/login", { replace: true });
  }, [urlError, navigate]);

  useEffect(() => {
    if (urlError || !user) return;
    navigate(consumePostLoginDest(), { replace: true });
  }, [urlError, user, navigate]);

  /**
   * Rede de segurança. `loading` do AuthContext já espera o supabase-js ler os
   * tokens da URL, mas se a sessão não vier — token vencido, relógio fora de
   * hora, storage bloqueado — a tela não pode ficar girando para sempre.
   */
  useEffect(() => {
    if (urlError || user) return;
    const timer = window.setTimeout(async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) return; // chegou no fim da janela; o efeito acima navega.
      setFalhou(true);
      toast({
        title: "Não foi possível concluir o login",
        description:
          "O Google autorizou, mas a sessão não chegou. Tente de novo ou entre com e-mail e senha.",
        variant: "destructive",
      });
      navigate("/login", { replace: true });
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [urlError, user, toast, navigate]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
      <p className="text-sm text-muted-foreground">
        {falhou || urlError ? "Redirecionando…" : "Concluindo seu login…"}
      </p>
      <span className="sr-only" role="status">
        {loading ? "Verificando sua sessão" : "Sessão verificada"}
      </span>
    </div>
  );
};

export default AuthCallbackPage;
