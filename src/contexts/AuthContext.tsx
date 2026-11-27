import React, { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { acceptAgencyInvites } from "@/lib/agency";
import type { User, Session } from "@supabase/supabase-js";

type AppRole = "buyer_private" | "seller_private" | "broker" | "agency" | "super_admin";

interface Profile {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  city: string;
  lgpd_consent: boolean;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  roles: AppRole[];
  loading: boolean;
  /** true enquanto os papéis do usuário logado ainda estão sendo lidos. */
  rolesLoading?: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshRoles: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  profile: null,
  roles: [],
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
  refreshRoles: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [rolesLoading, setRolesLoading] = useState(false);

  const fetchProfile = async (userId: string) => {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    setProfile(data as Profile | null);
  };

  const fetchRoles = async (userId: string) => {
    setRolesLoading(true);
    try {
      // Aceita convites de admin de agência pendentes (por uid ou e-mail) ANTES de
      // ler as roles, para que a role 'agency' recém-concedida já apareça nesta
      // sessão. Idempotente e barato; no-op quando não há convites. Uma falha
      // aqui não pode impedir a leitura dos papéis.
      await acceptAgencyInvites().catch(() => {});
      // Equipe pré-cadastrada pela administração (aba Pessoas): o acesso entra
      // no primeiro login, sem código nem formulário. Idempotente.
      await Promise.resolve((supabase as unknown as { rpc: (f: string) => PromiseLike<unknown> }).rpc("mafuz_reivindicar_pre_cadastro")).catch(() => {});
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);
      setRoles((data || []).map((r: { role: AppRole }) => r.role));
    } finally {
      setRolesLoading(false);
    }
  };

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id);
  };

  const refreshRoles = async () => {
    if (user) await fetchRoles(user.id);
  };

  useEffect(() => {
    // Set up auth listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        if (session?.user) {
          // Use setTimeout to avoid Supabase deadlock
          setTimeout(() => {
            fetchProfile(session.user.id);
            fetchRoles(session.user.id);
          }, 0);
        } else {
          setProfile(null);
          setRoles([]);
        }
        setLoading(false);
      }
    );

    // THEN check existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        setRolesLoading(true);
        fetchProfile(session.user.id);
        fetchRoles(session.user.id);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setProfile(null);
    setRoles([]);
  };

  return (
    <AuthContext.Provider value={{ user, session, profile, roles, loading, rolesLoading, signOut, refreshProfile, refreshRoles }}>
      {children}
    </AuthContext.Provider>
  );
};
