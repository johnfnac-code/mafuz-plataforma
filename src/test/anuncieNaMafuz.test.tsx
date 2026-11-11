/**
 * "Anuncie na Mafuz" (/venda-seu-imovel) usa o fluxo completo de anúncio:
 * dados, localização, detalhes, diferenciais, fotos e revisão.
 * Sem login mostra a entrada com Criar conta / Já tenho conta.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const auth = { user: null as null | { id: string; email: string }, profile: null, roles: [] as string[], loading: false };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/components/Navbar", () => ({ default: () => <nav /> }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ insert: () => ({ select: () => ({ single: async () => ({ data: { id: "x" }, error: null }) }) }) }),
    functions: { invoke: async () => ({}) },
    storage: { from: () => ({ upload: async () => ({}), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
  },
}));

import ListPropertyPage from "@/pages/ListPropertyPage";

const abrir = () =>
  render(
    <MemoryRouter initialEntries={["/venda-seu-imovel"]}>
      <ListPropertyPage />
    </MemoryRouter>,
  );

describe("Anuncie na Mafuz", () => {
  beforeEach(() => {
    auth.user = null;
    localStorage.clear();
    sessionStorage.clear();
  });

  it("sem login mostra as etapas e os caminhos de conta", () => {
    abrir();
    expect(screen.getByText(/Anuncie na/i)).toBeTruthy();
    expect(screen.getByText("Fotos")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Criar conta e anunciar/i }).getAttribute("href")).toContain("modo=signup");
    expect(screen.getByRole("link", { name: /Já tenho conta/i }).getAttribute("href")).toContain("redirect=/venda-seu-imovel");
  });

  it("logado abre o formulário no primeiro passo, sem etapa de tour 3D", () => {
    auth.user = { id: "u1", email: "dono@exemplo.com" };
    abrir();
    expect(screen.getAllByText(/Seus Dados/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Tour 3D/i)).toBeNull();
    expect(screen.queryByText(/tokens/i)).toBeNull();
  });
});
