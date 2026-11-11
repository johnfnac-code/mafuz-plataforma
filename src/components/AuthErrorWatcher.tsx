import { useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { clearAuthUrlError, mapAuthError, readAuthUrlError } from "@/lib/authRedirect";

/**
 * Mostra o erro que o provedor de login devolveu na URL — em QUALQUER rota.
 *
 * A leitura vivia só dentro da tela de login. Só que o Supabase, quando o
 * `redirect_to` não está na allowlist, devolve o usuário no Site URL (a home) —
 * uma rota que não lia nada. O login falhava em silêncio absoluto, que é o
 * "volta pro site sem nada" relatado. Montado na raiz, o aviso aparece onde
 * quer que o provedor tenha deixado o usuário.
 */
const AuthErrorWatcher = () => {
  const { toast } = useToast();

  useEffect(() => {
    const err = readAuthUrlError();
    if (!err) return;
    toast({
      title: "Não foi possível entrar com o Google",
      description: mapAuthError(err),
      variant: "destructive",
    });
    clearAuthUrlError();
  }, [toast]);

  return null;
};

export default AuthErrorWatcher;
