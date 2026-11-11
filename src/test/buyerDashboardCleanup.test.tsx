/**
 * Painel do comprador — dois ajustes do teste geral:
 *
 *  (33) "Imóveis que você mais visitou" era uma lista de texto puro. Ninguém
 *       reconhece o imóvel que visitou por títulos como "CASA COM 4 SUITES,
 *       COM 403m² DE AREA CONSTRUIDA" — a foto é o que faz lembrar qual era.
 *
 *  (34) O card "Alertas de Novos Imóveis" anunciava notificações e não tinha
 *       controle nenhum: nada para ligar, desligar ou abrir. Era aviso sobre um
 *       recurso inexistente ocupando espaço no painel.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const USUARIO = { id: "comprador-1" };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: USUARIO }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

const PERFIL = {
  interest: "buy",
  preferred_neighborhoods: ["Belvedere"],
  typology: "apartment",
  min_bedrooms: 3,
  price_range_min: 1_000_000,
  price_range_max: 5_000_000,
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (tabela: string) => ({
      select: () => ({
        eq: (_c: string, _v: string) => ({
          maybeSingle: async () => ({ data: tabela === "buyer_profiles" ? PERFIL : null }),
          order: () => ({ limit: async () => ({ data: [] }) }),
          then: (r: (v: { data: unknown[] }) => unknown) => r({ data: [] }),
        }),
      }),
    }),
  },
}));

const MAIS_VISITADOS = [
  {
    property_id: "p1",
    title: "CASA COM 4 SUITES, COM 403m² DE AREA CONSTRUIDA",
    neighborhood: "Alphaville Lagoa dos Ingleses",
    city: "Nova Lima",
    access_count: 3,
    view_count: 3,
    last_access_at: "2026-09-05T12:00:00Z",
  },
];

vi.mock("@/lib/accessAudit", () => ({
  fetchUserTopProperties: async () => MAIS_VISITADOS,
  fetchUserRegionAffinity: async () => [],
}));

vi.mock("@/lib/recommendations", () => ({
  fetchRegionRecommendations: async () => ({ recommendations: [], summary: "" }),
}));

/** Quais ids a hidratação de fotos pediu. */
let idsPedidos: string[] = [];
vi.mock("@/lib/dbProperty", () => ({
  fetchPropertiesByIds: async (ids: string[]) => {
    idsPedidos = ids;
    return ids.map(id => ({ id, image: `https://cdn.exemplo/${id}.jpg` }));
  },
}));

vi.mock("@/lib/imagePreload", () => ({ preloadImages: vi.fn() }));

import BuyerDashboard from "@/components/dashboard/BuyerDashboard";

const abrir = () => render(<MemoryRouter><BuyerDashboard /></MemoryRouter>);

describe("Imóveis que você mais visitou", () => {
  beforeEach(() => { idsPedidos = []; });

  it("busca a foto dos imóveis visitados", async () => {
    abrir();
    await waitFor(() => expect(idsPedidos).toContain("p1"));
  });

  it("mostra a foto ao lado do título", async () => {
    abrir();
    const foto = await screen.findByAltText(MAIS_VISITADOS[0].title);
    expect(foto).toHaveAttribute("src", "https://cdn.exemplo/p1.jpg");
    expect(foto).toHaveAttribute("loading", "lazy");
  });

  it("continua clicável para o imóvel", async () => {
    abrir();
    const foto = await screen.findByAltText(MAIS_VISITADOS[0].title);
    expect(foto.closest("a")).toHaveAttribute("href", "/imovel/p1");
  });
});

describe("Alertas de Novos Imóveis", () => {
  it("não aparece mais no painel", async () => {
    abrir();
    // Espera o painel carregar antes de afirmar a ausência.
    await screen.findByText(/Imóveis que você mais visitou/);
    expect(screen.queryByText(/Alertas de Novos Imóveis/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Receba notificações quando novos imóveis compatíveis/),
    ).not.toBeInTheDocument();
  });
});
