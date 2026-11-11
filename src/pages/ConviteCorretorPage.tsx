import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { MafuzMonogram } from "@/components/BrandLogo";
import { useAuth } from "@/contexts/AuthContext";
import { assinaturaConvite, finalizarConvite, normalizarCodigo } from "@/lib/conviteCorretor";

/**
 * Cadastro do corretor convidado: e-mail (do convite), senha e o código de 6
 * caracteres que a administração gerou ao clicar em Convidar.
 */
const ConviteCorretorPage = () => {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { refreshRoles } = useAuth();
  const email = (sp.get("e") || "").trim().toLowerCase();
  const agencia = sp.get("a") || "";
  const assinatura = sp.get("h") || "";
  const linkValido = useMemo(() => !!email && !!agencia && assinatura.length === 16, [email, agencia, assinatura]);

  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [creci, setCreci] = useState("");
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [confirmarEmail, setConfirmarEmail] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    if (nome.trim().length < 3) return setErro("Informe seu nome completo.");
    if (senha.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    if (senha !== senha2) return setErro("As senhas não conferem.");
    if (normalizarCodigo(codigo).length !== 6) return setErro("O código tem 6 caracteres. Ele veio junto com o link do convite.");
    if ((await assinaturaConvite(email, codigo, agencia)) !== assinatura) return setErro("Código inválido para este convite. Confira com a administração da MAFUZ.");
    setEnviando(true);
    const dados = { a: agencia, codigo: normalizarCodigo(codigo), nome: nome.trim(), telefone, creci };
    try {
      const r = await supabase.auth.signUp({
        email,
        password: senha,
        options: { data: { full_name: nome.trim(), phone: telefone, convite_mafuz: dados }, emailRedirectTo: `${window.location.origin}/painel` },
      });
      let user = r.data.user;
      let sessao = r.data.session;
      if (r.error) {
        // Já tem conta com este e-mail: entra e vincula o convite.
        if (!/registered|already/i.test(r.error.message)) throw r.error;
        const s = await supabase.auth.signInWithPassword({ email, password: senha });
        if (s.error) throw new Error("Este e-mail já tem conta. Use a senha dessa conta para aceitar o convite.");
        user = s.data.user;
        sessao = s.data.session;
        await supabase.auth.updateUser({ data: { convite_mafuz: dados } });
      }
      if (!sessao || !user) {
        setConfirmarEmail(true);
        return;
      }
      await finalizarConvite(user, dados);
      await refreshRoles();
      navigate("/painel");
    } catch (e2) {
      setErro(e2 instanceof Error ? e2.message : "Não foi possível concluir o cadastro.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[hsl(var(--paper))] px-4 py-12 text-[hsl(var(--ink))] dark:bg-[hsl(var(--ink))] dark:text-[hsl(var(--paper))]">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <MafuzMonogram className="h-10 w-10" strokeWidth={2.4} />
          <p className="mt-5 font-display text-[13px] font-light uppercase tracking-[0.42em]">MAFUZ</p>
          <h1 className="mt-6 font-italico text-3xl italic">Bem-vindo à equipe.</h1>
          <p className="mt-2 text-sm opacity-70">Crie sua senha e digite o código do convite.</p>
        </div>

        {!linkValido ? (
          <p className="mt-10 border border-current/20 px-5 py-4 text-sm">
            Este link de convite está incompleto. Peça à administração da MAFUZ para reenviar o convite.
          </p>
        ) : confirmarEmail ? (
          <div className="mt-10 border border-current/20 px-5 py-5 text-sm leading-relaxed">
            Quase lá. Enviamos um e-mail de confirmação para <strong>{email}</strong>. Confirme e depois{" "}
            <Link to="/login" className="underline">
              entre com seu e-mail e senha
            </Link>
            : o acesso é liberado no primeiro login.
          </div>
        ) : (
          <form onSubmit={enviar} className="mt-10 space-y-4" noValidate>
            <label className="block">
              <span className="text-xs opacity-70">E-mail do convite</span>
              <input id="convite-email" value={email} readOnly className="mt-1 h-12 w-full border border-current/20 bg-transparent px-3 text-sm opacity-70" />
            </label>
            {[
              ["convite-nome", "Nome completo", nome, setNome, "text", "name"],
              ["convite-telefone", "WhatsApp", telefone, setTelefone, "tel", "tel"],
              ["convite-creci", "CRECI (opcional)", creci, setCreci, "text", "off"],
              ["convite-senha", "Senha (mínimo 8 caracteres)", senha, setSenha, "password", "new-password"],
              ["convite-senha2", "Repita a senha", senha2, setSenha2, "password", "new-password"],
            ].map(([id, rotulo, valor, set, tipo, auto]) => (
              <label key={id as string} className="block">
                <span className="text-xs opacity-70">{rotulo as string}</span>
                <input
                  id={id as string}
                  type={tipo as string}
                  autoComplete={auto as string}
                  value={valor as string}
                  onChange={(e) => (set as (v: string) => void)(e.target.value)}
                  className="mt-1 h-12 w-full border border-current/20 bg-transparent px-3 text-sm focus:border-current focus:outline-none"
                />
              </label>
            ))}
            <label className="block">
              <span className="text-xs opacity-70">Código do convite</span>
              <input
                id="convite-codigo"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                maxLength={8}
                autoComplete="one-time-code"
                className="mt-1 h-14 w-full border border-current/20 bg-transparent px-3 text-center font-display text-2xl tracking-[0.5em] focus:border-current focus:outline-none"
              />
            </label>
            {erro && <p className="border border-red-500/40 bg-red-500/5 px-3 py-2 text-sm">{erro}</p>}
            <button type="submit" disabled={enviando} className="h-12 w-full bg-[hsl(var(--ink))] font-display text-[10px] uppercase tracking-[0.26em] text-[hsl(var(--paper))] disabled:opacity-40 dark:bg-[hsl(var(--paper))] dark:text-[hsl(var(--ink))]">
              {enviando ? "Criando acesso" : "Criar meu acesso"}
            </button>
            <p className="text-center text-xs opacity-60">
              Já criou? <Link to="/login" className="underline">Entrar</Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
};

export default ConviteCorretorPage;
