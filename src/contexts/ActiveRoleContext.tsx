/**
 * Perfil ATIVO — qual chapéu o usuário está usando agora.
 *
 * ── O PROBLEMA ─────────────────────────────────────────────────────────────
 * Uma conta acumula papéis: a mesma pessoa é proprietária de um imóvel e
 * corretora, ou corretora e administradora da imobiliária. O painel já tinha um
 * seletor de perfil ("PERFIL: Proprietário"), mas o `activeRole` era estado
 * LOCAL do DashboardPage — não existia em lugar nenhum fora dele.
 *
 * Consequência, relatada no teste de mesa: no perfil Proprietário a pessoa
 * conseguia entrar numa vaga de CORRETOR na vitrine do imóvel. A tela do imóvel
 * não tinha como saber qual perfil estava ativo, então perguntava `roles`, que
 * é o CONJUNTO de papéis da conta — e quem tem o papel de corretor via a oferta
 * mesmo atuando como proprietário.
 *
 * Efeito colateral igualmente ruim: trocar de perfil no painel e navegar para
 * outra página perdia a escolha, porque ela morria com o componente.
 *
 * ── O QUE ISTO NÃO É ───────────────────────────────────────────────────────
 * Não é segurança. Quem pode o quê continua sendo decidido pela RLS no banco,
 * a partir de `user_roles`. Isto governa o que a INTERFACE oferece — que é
 * justamente onde estava o defeito: oferecer ação de um papel a quem escolheu
 * atuar com outro.
 */

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

/** Chave do perfil escolhido. Sobrevive a navegação e a recarga da aba. */
const STORAGE_KEY = "ws_active_role";

/**
 * Ordem de precedência quando não há escolha gravada. É a mesma que o painel
 * já usava: o papel mais "operacional" primeiro, porque é o que a pessoa abriu
 * o sistema para fazer.
 */
const ROLE_PRIORITY = [
  "super_admin",
  "agency",
  "buyer_private",
  "seller_private",
  "broker",
] as const;

const defaultRole = (roles: string[]): string => {
  const encontrado = ROLE_PRIORITY.find(r => roles.includes(r));
  return encontrado ?? roles[0] ?? "";
};

const lerGravado = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    // localStorage indisponível (janela privada) — cai no padrão por papel.
    return null;
  }
};

interface ActiveRoleValue {
  /** Papel com que o usuário está atuando agora. "" enquanto não há papel. */
  activeRole: string;
  setActiveRole: (role: string) => void;
  /** Atalhos de leitura — evitam comparar string solta em cada tela. */
  isBroker: boolean;
  isAgency: boolean;
  isBuyer: boolean;
  isSeller: boolean;
  isSuperAdmin: boolean;
}

const ActiveRoleContext = createContext<ActiveRoleValue>({
  activeRole: "",
  setActiveRole: () => {},
  isBroker: false,
  isAgency: false,
  isBuyer: false,
  isSeller: false,
  isSuperAdmin: false,
});

export const useActiveRole = () => useContext(ActiveRoleContext);

export const ActiveRoleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { roles } = useAuth();
  const papeis = useMemo(() => (roles ?? []).map(String), [roles]);
  const [escolhido, setEscolhido] = useState<string | null>(lerGravado);

  /**
   * O papel gravado precisa continuar valendo. Se a conta perdeu aquele papel
   * (vínculo removido, aprovação revogada), a escolha antiga passaria a
   * liberar botões de um papel que a pessoa não tem mais.
   */
  const activeRole = useMemo(() => {
    if (papeis.length === 0) return "";
    if (escolhido && papeis.includes(escolhido)) return escolhido;
    return defaultRole(papeis);
  }, [papeis, escolhido]);

  // Mantém o gravado em dia — inclusive limpando o que ficou inválido.
  useEffect(() => {
    if (!activeRole) return;
    try {
      if (lerGravado() !== activeRole) localStorage.setItem(STORAGE_KEY, activeRole);
    } catch {
      // Sem persistência: a escolha vale só nesta navegação.
    }
  }, [activeRole]);

  const setActiveRole = (role: string) => {
    // Só aceita papel que a conta realmente tem.
    if (!papeis.includes(role)) return;
    setEscolhido(role);
  };

  const value = useMemo<ActiveRoleValue>(() => ({
    activeRole,
    setActiveRole,
    isBroker: activeRole === "broker",
    isAgency: activeRole === "agency",
    isBuyer: activeRole === "buyer_private",
    isSeller: activeRole === "seller_private",
    isSuperAdmin: activeRole === "super_admin",
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [activeRole, papeis]);

  return <ActiveRoleContext.Provider value={value}>{children}</ActiveRoleContext.Provider>;
};
