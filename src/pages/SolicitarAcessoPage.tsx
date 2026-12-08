import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import BrandLogo from "@/components/BrandLogo";
import { formatPhoneBR, isValidPhoneBR, PHONE_PLACEHOLDER } from "@/lib/phone";

/**
 * Pedido de acesso da equipe: nome, WhatsApp e CRECI opcional.
 * Nunca pede CPF. Se o e-mail já foi pré-cadastrado pela administração,
 * o acesso entra na hora e a pessoa vai direto para o painel.
 */
const db = supabase as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };

const SolicitarAcessoPage = () => {
  const navigate = useNavigate();
  const { user, profile, roles, loading, refreshRoles } = useAuth();
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [creci, setCreci] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aguardando, setAguardando] = useState(false);

  useEffect(() => {
    if (!loading && !user) navigate("/login?perfil=equipe&redirect=/acesso-corretor", { replace: true });
  }, [loading, user, navigate]);
  useEffect(() => {
    if (roles.some((r) => r === "broker" || r === "agency" || r === "super_admin")) navigate("/painel", { replace: true });
  }, [roles, navigate]);
  useEffect(() => {
    if (profile) {
      setNome((n) => n || profile.full_name || "");
      setTelefone((t) => t || (profile.phone ? formatPhoneBR(profile.phone) : ""));
    }
  }, [profile]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    if (nome.trim().length < 3) return setErro("Informe seu nome completo.");
    if (!isValidPhoneBR(telefone)) return setErro("Informe um WhatsApp com DDD.");
    setEnviando(true);
    const { data, error } = await db.rpc("mafuz_solicitar_acesso", { _nome: nome.trim(), _telefone: telefone.replace(/\D/g, ""), _creci: creci.trim() || null });
    setEnviando(false);
    if (error) return setErro("Não foi possível liberar o acesso agora. Tente de novo.");
    if (data === "liberado") {
      await refreshRoles();
      navigate("/painel", { replace: true });
    } else setAguardando(true);
  };

  const campo = "mt-1 h-12 w-full border border-current/20 bg-transparent px-3 text-sm focus:border-current focus:outline-none";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <BrandLogo layout="stacked" className="h-[72px] w-32" />
          <h1 className="mt-6 font-italico text-3xl italic">{aguardando ? "Pedido enviado." : "Acesso da equipe."}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {aguardando ? "A administração da MAFUZ libera o seu acesso. Você recebe um aviso e entra com o mesmo e-mail e senha." : "Só o essencial: o painel abre na hora."}
          </p>
        </div>

        {aguardando ? (
          <div className="mt-10 flex flex-col gap-3">
            <Link to="/" className="h-12 border border-border text-center font-display text-[10px] uppercase leading-[3rem] tracking-[0.26em]">Voltar ao site</Link>
          </div>
        ) : (
          <form onSubmit={enviar} className="mt-10 space-y-4" noValidate>
            <label className="block">
              <span className="text-xs text-muted-foreground">E-mail</span>
              <input value={user?.email || ""} readOnly className={`${campo} opacity-70`} />
            </label>
            <label className="block">
              <span className="text-xs text-muted-foreground">Nome completo</span>
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" className={campo} />
            </label>
            <label className="block">
              <span className="text-xs text-muted-foreground">WhatsApp</span>
              <input type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(formatPhoneBR(e.target.value))} placeholder={PHONE_PLACEHOLDER} autoComplete="tel" className={campo} />
            </label>
            <label className="block">
              <span className="text-xs text-muted-foreground">CRECI (opcional)</span>
              <input value={creci} onChange={(e) => setCreci(e.target.value)} autoComplete="off" className={campo} />
            </label>
            {erro && <p className="border border-red-500/40 bg-red-500/5 px-3 py-2 text-sm">{erro}</p>}
            <button type="submit" disabled={enviando} className="h-12 w-full bg-foreground font-display text-[10px] uppercase tracking-[0.26em] text-background disabled:opacity-40">
              {enviando ? "Entrando" : "Entrar no painel"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
};

export default SolicitarAcessoPage;
