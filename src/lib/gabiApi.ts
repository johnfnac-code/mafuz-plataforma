import { supabase } from "@/integrations/supabase/client";

/**
 * Endereço do servidor da Gabi (Railway) e chamadas autenticadas do painel.
 * O servidor confere o token de login do Supabase e o papel de quem chama.
 */
export const GABI_BASE = (() => {
  const u = (import.meta.env.VITE_GABI_API_URL as string | undefined) || (import.meta.env.VITE_GABI_CHAT_URL as string | undefined) || "";
  try {
    return u ? new URL(u).origin : "";
  } catch {
    return "";
  }
})();

export class ErroGabi extends Error {
  status: number;
  constructor(mensagem: string, status = 0) {
    super(mensagem);
    this.status = status;
  }
}

export async function chamarPainel<T = unknown>(caminho: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  if (!GABI_BASE) throw new ErroGabi("Servidor da Gabi não configurado", 0);
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ErroGabi("Sessão expirada", 401);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 30000);
  try {
    const res = await fetch(`${GABI_BASE}${caminho}`, {
      ...init,
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers || {}) },
    });
    const corpo = await res.json().catch(() => ({}));
    if (!res.ok) throw new ErroGabi((corpo as { erro?: string }).erro || `Erro ${res.status}`, res.status);
    return corpo as T;
  } catch (e) {
    if (e instanceof ErroGabi) throw e;
    throw new ErroGabi(e instanceof Error && e.name === "AbortError" ? "O servidor demorou para responder" : "Sem conexão com o servidor da Gabi", 0);
  } finally {
    clearTimeout(timer);
  }
}
