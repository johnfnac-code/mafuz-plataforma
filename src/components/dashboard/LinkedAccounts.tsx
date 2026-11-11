import { useCallback, useEffect, useState } from "react";
import type { UserIdentity } from "@supabase/supabase-js";
import { Loader2, Link2, Unlink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { mapAuthError, oauthRedirectTo, rememberPostLoginDest } from "@/lib/authRedirect";

/**
 * Vincula o Google a uma conta que já existe por e-mail e senha.
 *
 * O Supabase junta as duas automaticamente quando o e-mail devolvido pelo
 * provedor é verificado e bate com o de um cadastro existente. Quando não bate
 * — e-mail diferente do usado no cadastro manual, que é o caso comum de quem
 * tem um Gmail pessoal e se registrou com outro endereço — só a vinculação
 * manual resolve, e ela precisa partir de uma sessão já autenticada.
 *
 * Exige "Manual linking" ligado em Authentication → Providers no painel; sem
 * isso o servidor responde `manual_linking_disabled` e o botão avisa.
 */

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden>
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84z" />
    <path fill="#EA4335" d="M12 4.75c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.44 14.97.5 12 .5A11 11 0 0 0 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.14 6.16-4.14z" />
  </svg>
);

const LinkedAccounts = () => {
  const { toast } = useToast();
  const [identities, setIdentities] = useState<UserIdentity[] | null>(null);
  const [busy, setBusy] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.auth.getUserIdentities();
    // Sem identidades legíveis a seção some em vez de mostrar um estado falso.
    setIdentities(error ? [] : data?.identities ?? []);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const google = identities?.find((i) => i.provider === "google");
  const podeDesvincular = (identities?.length ?? 0) > 1;

  const vincular = async () => {
    setBusy(true);
    // A volta do Google cai em /auth/callback como no login; de lá o usuário
    // segue para o dashboard.
    rememberPostLoginDest("/painel");
    const { error } = await supabase.auth.linkIdentity({
      provider: "google",
      options: { redirectTo: oauthRedirectTo() },
    });
    if (error) {
      rememberPostLoginDest(null);
      setBusy(false);
      toast({
        title: "Não foi possível vincular",
        description: mapAuthError(error.message),
        variant: "destructive",
      });
    }
  };

  const desvincular = async () => {
    if (!google) return;
    setBusy(true);
    const { error } = await supabase.auth.unlinkIdentity(google);
    setBusy(false);
    if (error) {
      toast({
        title: "Não foi possível desvincular",
        description: mapAuthError(error.message),
        variant: "destructive",
      });
      return;
    }
    toast({ title: "Conta Google desvinculada" });
    carregar();
  };

  if (identities === null) {
    return (
      <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> Verificando contas conectadas…
      </div>
    );
  }

  return (
    <div className="mt-5 pt-5 border-t border-border/50">
      <p className="text-xs font-medium text-foreground mb-3">Contas conectadas</p>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <GoogleMark />
          <div>
            <p className="text-sm text-foreground">Google</p>
            <p className="text-xs text-muted-foreground break-all">
              {google ? google.identity_data?.email || "Conectado" : "Não conectado"}
            </p>
          </div>
        </div>

        {google ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !podeDesvincular}
            onClick={desvincular}
            className="rounded-xl"
            // Desvincular a última identidade deixaria a conta sem forma de
            // entrar; o servidor recusa, então o botão já avisa antes.
            title={podeDesvincular ? undefined : "É o único acesso da conta — cadastre uma senha antes de desvincular."}
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlink className="w-3.5 h-3.5" />}
            <span className="ml-2">Desvincular</span>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={busy} onClick={vincular} className="rounded-xl">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
            <span className="ml-2">Conectar Google</span>
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground mt-3">
        Conectando o Google você passa a entrar pelos dois caminhos — pelo botão do Google ou
        por e-mail e senha — sempre na mesma conta.
      </p>
    </div>
  );
};

export default LinkedAccounts;
