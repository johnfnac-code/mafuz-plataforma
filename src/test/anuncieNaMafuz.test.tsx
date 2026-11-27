/**
 * "Anuncie na Mafuz" (/venda-seu-imovel) usa o fluxo completo de anúncio:
 * dados, localização, detalhes, diferenciais, fotos e revisão.
 * Quem não entrou preenche tudo primeiro; o login só é pedido no envio.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const auth = { user: null as null | { id: string; email: string }, profile: null, roles: [] as string[], loading: false, rolesLoading: false };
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
import { saveListingDraft, loadListingDraft, RASCUNHO_VISITANTE, envioPendente, marcarEnvioPendente, limparEnvioPendente } from "@/lib/listingDraft";
import { enviarFotos, ehFotoLocal } from "@/lib/fotosRascunho";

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

  it("sem login abre direto o formulário no primeiro passo, sem pedir conta", () => {
    abrir();
    expect(screen.getAllByText(/Seus Dados/i).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /Criar conta e anunciar/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Já tenho conta/i })).toBeNull();
  });

  it("logado abre o formulário no primeiro passo, sem etapa de tour 3D", () => {
    auth.user = { id: "u1", email: "dono@exemplo.com" };
    abrir();
    expect(screen.getAllByText(/Seus Dados/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Tour 3D/i)).toBeNull();
    expect(screen.queryByText(/tokens/i)).toBeNull();
  });

  it("sem login, o rascunho é guardado como visitante", async () => {
    abrir();
    await new Promise((r) => setTimeout(r, 30));
    expect(localStorage.getItem(`ws_listing_draft_v1_${RASCUNHO_VISITANTE}`)).not.toBeNull();
  });

  it("depois do login, o que foi preenchido como visitante passa para a conta", async () => {
    saveListingDraft(RASCUNHO_VISITANTE, "review", { neighborhood: "Vila da Serra", city: "Nova Lima", price: "R$ 3.000.000", photos: [] });
    auth.user = { id: "u9", email: "novo@exemplo.com" };
    abrir();
    await new Promise((r) => setTimeout(r, 30));
    expect(loadListingDraft(RASCUNHO_VISITANTE)).toBeNull();
    const daConta = loadListingDraft<{ neighborhood: string }>("u9");
    expect(daConta?.form.neighborhood).toBe("Vila da Serra");
    expect(screen.getByText(/Enviar anúncio/i)).toBeTruthy();
  });

  it("revisão sem login oferece entrar e enviar", async () => {
    saveListingDraft(RASCUNHO_VISITANTE, "review", { neighborhood: "Belvedere", city: "Belo Horizonte", photos: [] });
    abrir();
    expect(await screen.findByText(/Entrar e enviar anúncio/i)).toBeTruthy();
    expect(screen.getByText(/Entre ou crie sua conta e o anúncio é enviado na hora/i)).toBeTruthy();
  });
});

describe("Envio pendente e fotos guardadas", () => {
  beforeEach(() => localStorage.clear());

  it("marca, lê e limpa o envio pendente", () => {
    expect(envioPendente()).toBe(false);
    marcarEnvioPendente();
    expect(envioPendente()).toBe(true);
    limparEnvioPendente();
    expect(envioPendente()).toBe(false);
  });

  it("endereços públicos passam direto; foto local que sumiu conta como falha", async () => {
    const subir = vi.fn(async () => "https://x/nova.jpg");
    const r = await enviarFotos(["https://cdn/a.jpg", "local:inexistente", "https://cdn/b.jpg"], subir, "imovel-1");
    expect(r.urls).toEqual(["https://cdn/a.jpg", "https://cdn/b.jpg"]);
    expect(r.falhas).toBe(1);
    expect(subir).not.toHaveBeenCalled();
    expect(ehFotoLocal("local:abc")).toBe(true);
    expect(ehFotoLocal("https://cdn/a.jpg")).toBe(false);
  });
});
