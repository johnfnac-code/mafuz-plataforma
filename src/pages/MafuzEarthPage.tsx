import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { chaveDoEarth, montarConfigEarth } from "@/lib/earthConfig";

/**
 * MAFUZ Earth (acesso demo). O simulador 3D do mundo real da Windoor, adaptado
 * à MAFUZ e ligado ao estoque real: cada imóvel publicado com coordenadas vira
 * um pin. Aba privada da equipe: só abre para administradores, imobiliária e
 * corretores logados (nunca para clientes nem visitantes); o app em /earth/ não inicia sozinho
 * (a chave do Google, o catálogo e a sessão vêm desta página).
 *
 * É uma demonstração: a versão completa (passeio pelos imóveis, agenda e
 * tráfego ao vivo integrados à operação) fica para uma próxima etapa.
 */
declare global {
  interface Window { __MAFUZ_EARTH__?: Record<string, unknown> }
}

export default function MafuzEarthPage() {
  const { user, loading, roles, rolesLoading } = useAuth();
  const equipe = ["super_admin", "agency", "broker"].some((r) => roles.includes(r as never));
  const { pathname } = useLocation();
  const token = useRef<string>("");
  const [pronto, setPronto] = useState(false);
  const chave = chaveDoEarth();

  useEffect(() => {
    if (!user || !equipe) return;
    let vivo = true;
    supabase.auth.getSession().then(({ data }) => { token.current = data.session?.access_token || ""; if (vivo) setPronto(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { token.current = s?.access_token || ""; });
    window.__MAFUZ_EARTH__ = montarConfigEarth(() => token.current);
    return () => { vivo = false; sub.subscription.unsubscribe(); delete window.__MAFUZ_EARTH__; };
  }, [user, equipe, chave]);

  if (loading || (user && rolesLoading && roles.length === 0)) return <div className="grid h-screen place-items-center bg-black text-xs uppercase tracking-[0.3em] text-white/60">Carregando</div>;
  if (!user) return <Navigate to={`/login?redirect=${encodeURIComponent(pathname)}`} replace />;
  if (!equipe) return <Navigate to="/painel" replace />;

  return (
    <div className="fixed inset-0 bg-black">
      <div className="pointer-events-none absolute left-0 right-0 top-0 z-10 flex items-center justify-between p-3">
        <Link to="/painel" className="pointer-events-auto border border-white/25 bg-black/60 px-3 py-2 font-display text-[10px] uppercase tracking-[0.24em] text-white backdrop-blur hover:border-white">
          Voltar ao painel
        </Link>
        <span className="border border-white/40 bg-black/70 px-3 py-2 font-display text-[10px] uppercase tracking-[0.28em] text-white backdrop-blur" title="Versão de demonstração. A versão completa fica para a próxima etapa.">
          MAFUZ Earth · acesso demo
        </span>
      </div>
      {!chave ? (
        <p className="grid h-full place-items-center px-6 text-center text-sm text-white/70">A chave do Google para o MAFUZ Earth não está configurada neste ambiente.</p>
      ) : pronto ? (
        <iframe src="/earth/index.html" title="MAFUZ Earth" className="h-full w-full border-0" allow="fullscreen; geolocation; xr-spatial-tracking" />
      ) : null}
    </div>
  );
}
