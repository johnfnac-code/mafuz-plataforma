import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const navigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const real = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...real, useNavigate: () => navigate };
});

const useAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => useAuth() }));

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }), toast }));

const getSession = vi.fn().mockResolvedValue({ data: { session: null } });
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: () => getSession() } },
}));

/**
 * A página lê o erro da URL pelo módulo `authRedirect`, que fotografa a barra
 * de endereços na carga. Reimportar depois de posicionar a URL é o que faz o
 * caso "provedor devolveu erro" ser diferente do caso "provedor devolveu sessão".
 */
const montar = async (url: string) => {
  window.history.replaceState({}, "", url);
  vi.resetModules();
  const { default: AuthCallbackPage } = await import("@/pages/AuthCallbackPage");
  render(
    <MemoryRouter>
      <AuthCallbackPage />
    </MemoryRouter>,
  );
};

describe("AuthCallbackPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    useAuth.mockReturnValue({ user: null, loading: true });
    getSession.mockResolvedValue({ data: { session: null } });
  });

  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState({}, "", "/");
  });

  it("leva ao destino guardado quando a sessão chega", async () => {
    const { rememberPostLoginDest } = await import("@/lib/authRedirect");
    rememberPostLoginDest("/anunciar");
    useAuth.mockReturnValue({ user: { id: "u1" }, loading: false });

    await montar("/auth/callback#access_token=abc");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/anunciar", { replace: true }));
  });

  it("cai no dashboard quando não havia destino guardado", async () => {
    useAuth.mockReturnValue({ user: { id: "u1" }, loading: false });

    await montar("/auth/callback#access_token=abc");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/painel", { replace: true }));
  });

  it("volta ao login sem esperar quando o provedor devolveu erro", async () => {
    await montar("/auth/callback?error=access_denied");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/login", { replace: true }));
    // O toast é do AuthErrorWatcher (global); aqui não pode haver duplicata.
    expect(toast).not.toHaveBeenCalled();
  });

  it("mostra estado de espera enquanto a sessão não chega", async () => {
    await montar("/auth/callback#access_token=abc");

    expect(screen.getByText(/Concluindo seu login/i)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("não gira para sempre: avisa e volta ao login se a sessão não vier", async () => {
    vi.useFakeTimers();
    window.history.replaceState({}, "", "/auth/callback#access_token=abc");
    vi.resetModules();
    const { default: AuthCallbackPage } = await import("@/pages/AuthCallbackPage");
    render(
      <MemoryRouter>
        <AuthCallbackPage />
      </MemoryRouter>,
    );

    await act(async () => { await vi.advanceTimersByTimeAsync(8100); });

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
    expect(navigate).toHaveBeenCalledWith("/login", { replace: true });
  });
});
