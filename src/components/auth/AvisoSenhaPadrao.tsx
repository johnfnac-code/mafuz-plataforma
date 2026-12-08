import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CriarSenhaPropria, { senhaPadraoAtiva } from "@/components/auth/CriarSenhaPropria";
import { useToast } from "@/hooks/use-toast";

/**
 * Quem entrou com a senha padrão da equipe é convidado a criar a própria senha.
 * Pode adiar ("Agora não"): o convite volta no próximo acesso, e a senha padrão
 * continua valendo para essa pessoa até ela criar a dela.
 * Só aparece no painel e na área do cliente, nunca no meio do site público.
 */
const ADIADO = "mafuz-senha-padrao-adiada";

export default function AvisoSenhaPadrao() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { toast } = useToast();
  const [aberto, setAberto] = useState(false);

  const marcado = senhaPadraoAtiva(user?.user_metadata);
  const area = pathname.startsWith("/painel") || pathname.startsWith("/minha-area");

  useEffect(() => {
    if (!marcado || !area || !user) return setAberto(false);
    let adiado = false;
    try { adiado = sessionStorage.getItem(ADIADO) === user.id; } catch { /* navegação privada */ }
    setAberto(!adiado);
  }, [marcado, area, user]);

  const adiar = () => {
    try { if (user) sessionStorage.setItem(ADIADO, user.id); } catch { /* navegação privada */ }
    setAberto(false);
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? setAberto(true) : adiar())}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Crie a sua senha</DialogTitle>
          <DialogDescription>
            Você entrou com a senha padrão da equipe. Ela continua funcionando até você criar uma senha só sua, e a partir daí
            só a sua senha abre a sua conta.
          </DialogDescription>
        </DialogHeader>
        <CriarSenhaPropria
          onPronto={() => {
            setAberto(false);
            toast({ title: "Senha criada", description: "Use a sua nova senha nos próximos acessos." });
          }}
        />
        <button onClick={adiar} className="mt-1 self-start text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Agora não
        </button>
      </DialogContent>
    </Dialog>
  );
}
