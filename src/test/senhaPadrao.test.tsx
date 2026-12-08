/**
 * Senha padrão da equipe: formulário "Crie a sua senha" e o aviso do primeiro acesso.
 * O site nunca conhece a senha padrão; quem diz se a conta ainda usa a padrão é a
 * marca `senha_padrao` que o banco grava na conta.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const estado = { updateErro: null as null | { message: string }, marcaDepois: false };
const updateUser = vi.fn(async () => ({ data: {}, error: estado.updateErro }));
const refreshSession = vi.fn(async () => ({ data: { session: { user: { user_metadata: { senha_padrao: estado.marcaDepois } } } }, error: null }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { updateUser: (...a: unknown[]) => updateUser(...(a as [])), refreshSession: () => refreshSession() } },
}));

const usuario = { current: null as null | { id: string; user_metadata: Record<string, unknown> } };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: usuario.current }) }));
const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import CriarSenhaPropria, { senhaPadraoAtiva } from "@/components/auth/CriarSenhaPropria";
import AvisoSenhaPadrao from "@/components/auth/AvisoSenhaPadrao";

const preencher = (senha: string, confirma = senha) => {
  fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: senha } });
  fireEvent.change(screen.getByLabelText("Repita a nova senha"), { target: { value: confirma } });
  fireEvent.click(screen.getByRole("button", { name: /salvar minha senha/i }));
};

beforeEach(() => {
  estado.updateErro = null;
  estado.marcaDepois = false;
  updateUser.mockClear();
  refreshSession.mockClear();
  toast.mockClear();
  sessionStorage.clear();
});

describe("CriarSenhaPropria", () => {
  it("lê a marca só quando é true de verdade", () => {
    expect(senhaPadraoAtiva({ senha_padrao: true })).toBe(true);
    expect(senhaPadraoAtiva({ senha_padrao: "true" })).toBe(false);
    expect(senhaPadraoAtiva(undefined)).toBe(false);
  });

  it("recusa senha fraca e senhas diferentes sem chamar o servidor", async () => {
    render(<CriarSenhaPropria />);
    preencher("123");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    preencher("Casa-Nova-2027", "Casa-Nova-2028");
    expect(await screen.findByText("As duas senhas não são iguais.")).toBeInTheDocument();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("salva a senha nova e confere a marca que o banco recalculou", async () => {
    const pronto = vi.fn();
    render(<CriarSenhaPropria onPronto={pronto} />);
    preencher("Casa-Nova-2027");
    await waitFor(() => expect(pronto).toHaveBeenCalled());
    expect(updateUser).toHaveBeenCalledWith({ password: "Casa-Nova-2027" });
    expect(refreshSession).toHaveBeenCalled();
  });

  it("se a pessoa digitou a própria senha padrão, pede outra", async () => {
    estado.marcaDepois = true;
    const pronto = vi.fn();
    render(<CriarSenhaPropria onPronto={pronto} />);
    preencher("Qualquer-Coisa-1");
    expect(await screen.findByText(/senha padrão da equipe\. Escolha uma senha só sua/)).toBeInTheDocument();
    expect(pronto).not.toHaveBeenCalled();
  });

  it("traduz o erro de senha igual à atual", async () => {
    estado.updateErro = { message: "New password should be different from the old password." };
    render(<CriarSenhaPropria />);
    preencher("Casa-Nova-2027");
    expect(await screen.findByText("A senha nova precisa ser diferente da atual.")).toBeInTheDocument();
  });
});

describe("AvisoSenhaPadrao", () => {
  const abrir = (rota: string) => render(<MemoryRouter initialEntries={[rota]}><AvisoSenhaPadrao /></MemoryRouter>);

  it("aparece no painel para quem está com a senha padrão", async () => {
    usuario.current = { id: "u1", user_metadata: { senha_padrao: true } };
    abrir("/painel");
    expect(await screen.findByText("Crie a sua senha")).toBeInTheDocument();
  });

  it("não aparece no site público nem para quem já tem senha própria", () => {
    usuario.current = { id: "u1", user_metadata: { senha_padrao: true } };
    const { unmount } = abrir("/imoveis");
    expect(screen.queryByText("Crie a sua senha")).toBeNull();
    unmount();
    usuario.current = { id: "u2", user_metadata: { senha_padrao: false } };
    abrir("/painel");
    expect(screen.queryByText("Crie a sua senha")).toBeNull();
  });

  it("'Agora não' adia até o próximo acesso", async () => {
    usuario.current = { id: "u1", user_metadata: { senha_padrao: true } };
    const { unmount } = abrir("/painel");
    fireEvent.click(await screen.findByText("Agora não"));
    await waitFor(() => expect(screen.queryByText("Crie a sua senha")).toBeNull());
    unmount();
    abrir("/painel");
    expect(screen.queryByText("Crie a sua senha")).toBeNull();
  });
});
