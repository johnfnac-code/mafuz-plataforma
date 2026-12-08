import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/g3Studio", () => ({
  fetchMyStudioProperties: vi.fn(async () => []),
  enhanceStudioPhoto: vi.fn(),
  publicarNoAnuncio: vi.fn(),
}));
vi.mock("@/lib/studio/biblioteca", () => ({ listarCriacoes: async () => [], salvarCriacao: vi.fn(), apagarCriacao: vi.fn() }));

import MafuzStudio from "@/components/studio/MafuzStudio";

describe("MAFUZ Studio (WS Studio adaptado)", () => {
  it("abre com a marca MAFUZ, os quatro formatos e sem créditos", async () => {
    render(<MemoryRouter><MafuzStudio /></MemoryRouter>);
    expect(screen.getByText("MAFUZ STUDIO")).toBeTruthy();
    for (const l of ["Imagem", "Vídeo", "Tour 360", "Tour 3D"]) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    expect(screen.queryByText(/créditos/i)).toBeNull();
    expect(document.body.textContent).not.toMatch(/Windoor|WS STUDIO/);
  });

  it("biblioteca vazia explica como salvar", async () => {
    render(<MemoryRouter><MafuzStudio /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Biblioteca/ }));
    expect(await screen.findByText(/Salvar na biblioteca/)).toBeTruthy();
  });
});
