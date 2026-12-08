import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { aceitesPendentes, registrarAceites, type DocumentoAceito } from "@/lib/consentimento";
import { senhaPadraoAtiva } from "@/components/auth/CriarSenhaPropria";

/**
 * Aviso de aceite dos Termos de Uso e da Política de Privacidade.
 * Aparece no painel e na área do cliente para a conta que ainda não aceitou a
 * versão vigente: contas antigas (anteriores à prova de aceite), entradas pelo
 * Google e quem já aceitou uma versão anterior do texto.
 * Espera a troca da senha padrão, para não abrir dois avisos ao mesmo tempo.
 */
const NOMES: Record<DocumentoAceito, { nome: string; href: string }> = {
  termos: { nome: "Termos de Uso", href: "/institucional/termos" },
  privacidade: { nome: "Política de Privacidade", href: "/institucional/privacidade" },
};

export default function AvisoAceite() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [pendentes, setPendentes] = useState<DocumentoAceito[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const area = pathname.startsWith("/painel") || pathname.startsWith("/minha-area");
  const esperaSenha = senhaPadraoAtiva(user?.user_metadata);

  useEffect(() => {
    if (!user || !area) return setPendentes([]);
    let vivo = true;
    aceitesPendentes().then((p) => vivo && setPendentes(p));
    return () => { vivo = false; };
  }, [user, area]);

  const aceitar = async () => {
    setSalvando(true);
    setErro(null);
    try {
      await registrarAceites("aviso-painel", pendentes);
      setPendentes([]);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  };

  const aberto = pendentes.length > 0 && !esperaSenha;
  return (
    <Dialog open={aberto}>
      <DialogContent className="max-w-md [&>button]:hidden" onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Termos e privacidade</DialogTitle>
          <DialogDescription>
            Para continuar usando a plataforma da MAFUZ, leia e aceite{" "}
            {pendentes.map((d, i) => (
              <span key={d}>
                {i > 0 && " e "}
                <a href={NOMES[d].href} target="_blank" rel="noopener" className="text-foreground underline underline-offset-4">{NOMES[d].nome}</a>
              </span>
            ))}
            . Registramos a versão do texto que você aceitou.
          </DialogDescription>
        </DialogHeader>
        {erro && <p className="text-xs text-destructive">{erro}</p>}
        <Button onClick={aceitar} disabled={salvando} className="rounded-none">
          {salvando ? "Registrando..." : "Li e aceito"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
