import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import PasswordRequirements from "@/components/PasswordRequirements";
import { isStrongPassword, PASSWORD_ERROR_MESSAGE, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/passwordPolicy";

/**
 * Criar (ou trocar) a própria senha, para quem já está logado.
 *
 * Usado no aviso de quem entrou com a senha padrão da equipe e em Minha conta ›
 * Segurança. O site nunca conhece a senha padrão: quem confere se a senha nova
 * é igual a ela é o banco (gatilho mafuz_senha_padrao_marca), que devolve a
 * marca `senha_padrao` na conta. Se continuar marcada, a pessoa escolheu a
 * própria senha padrão e o formulário pede outra.
 */
export function senhaPadraoAtiva(meta: Record<string, unknown> | undefined | null) {
  return meta?.senha_padrao === true;
}

type Props = {
  onPronto?: () => void;
  rotuloBotao?: string;
  className?: string;
};

export default function CriarSenhaPropria({ onPronto, rotuloBotao = "Salvar minha senha", className = "" }: Props) {
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [ver, setVer] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState(false);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!isStrongPassword(senha)) return setErro(PASSWORD_ERROR_MESSAGE);
    if (senha !== confirma) return setErro("As duas senhas não são iguais.");
    setSalvando(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) {
        const m = String(error.message || "");
        if (/same|different from the old/i.test(m)) throw new Error("A senha nova precisa ser diferente da atual.");
        if (/reauth|recent/i.test(m)) throw new Error("Por segurança, saia e entre de novo antes de trocar a senha.");
        throw new Error("Não foi possível salvar a senha. Tente de novo.");
      }
      // Busca a conta de novo para ler a marca que o banco recalculou.
      const { data } = await supabase.auth.refreshSession();
      if (senhaPadraoAtiva(data.session?.user?.user_metadata)) {
        throw new Error("Essa é a senha padrão da equipe. Escolha uma senha só sua.");
      }
      setFeito(true);
      setSenha("");
      setConfirma("");
      onPronto?.();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  };

  if (feito && !onPronto) {
    return <p className={`text-sm text-ok ${className}`}>Senha salva. Use a nova senha no próximo acesso.</p>;
  }

  return (
    <form onSubmit={salvar} className={`space-y-4 ${className}`} noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="senha-nova">Nova senha</Label>
        <div className="relative">
          <Input
            id="senha-nova"
            type={ver ? "text" : "password"}
            autoComplete="new-password"
            value={senha}
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            onChange={(e) => setSenha(e.target.value)}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setVer((v) => !v)}
            className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
            aria-label={ver ? "Esconder senha" : "Mostrar senha"}
          >
            {ver ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <PasswordRequirements password={senha} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="senha-confirma">Repita a nova senha</Label>
        <Input
          id="senha-confirma"
          type={ver ? "text" : "password"}
          autoComplete="new-password"
          value={confirma}
          maxLength={PASSWORD_MAX_LENGTH}
          onChange={(e) => setConfirma(e.target.value)}
        />
      </div>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      <button
        type="submit"
        disabled={salvando}
        className="inline-flex h-11 items-center bg-foreground px-5 font-display text-[11px] uppercase tracking-[0.24em] text-background disabled:opacity-60"
      >
        {salvando ? "Salvando…" : rotuloBotao}
      </button>
    </form>
  );
}
