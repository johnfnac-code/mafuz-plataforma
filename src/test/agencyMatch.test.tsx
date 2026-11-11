/**
 * Item 85 — o Match de Imóveis da imobiliária, na tela.
 *
 * A imobiliária recebe créditos pelo plano e usa o Match para colocar corretores
 * DA EQUIPE na vitrine dos imóveis DA CARTEIRA. Três coisas decidem se a tela
 * serve, e é o que este arquivo fixa:
 *
 *   1. o pedido vai ao servidor COMO imobiliária — é lá que a carteira é
 *      aplicada, e a mesma conta pode ser corretor também;
 *   2. a IA sugere o corretor, mas a imobiliária pode trocar — ela conhece a
 *      agenda da própria equipe;
 *   3. "Ocupar vaga" usa a conta DA IMOBILIÁRIA para o corretor ESCOLHIDO, e não
 *      o fluxo do corretor ocupando para si.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const USUARIO = { id: "11111111-1111-4111-8111-111111111111" };
const AGENCIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ANA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const BIA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const invoke = vi.fn();
const ocuparComoImobiliaria = vi.fn();
const ocuparComoCorretor = vi.fn();
const toast = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: USUARIO }) }));
vi.mock("@/hooks/useAgencyId", () => ({ useAgencyId: () => ({ agencyId: AGENCIA, loading: false }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));
vi.mock("@/lib/dbCredits", () => ({
  fetchCreditBalance: async () => 900,
  fetchMeritCreditBalance: async () => 0,
  fetchMyBrokerApproval: async () => "approved",
  fetchAgencyApproval: async () => "approved",
  occupyVitrineSlot: (...a: unknown[]) => ocuparComoCorretor(...a),
  occupyMeritVitrineSlot: async () => ({ ok: true }),
  occupyVitrineSlotAsAgency: (...a: unknown[]) => ocuparComoImobiliaria(...a),
}));

import BrokerPropertyMatches from "@/components/dashboard/BrokerPropertyMatches";

const RESPOSTA_DA_IMOBILIARIA = {
  summary: "Duas oportunidades na carteira.",
  escopo: "carteira",
  equipe: [
    { user_id: ANA, full_name: "Ana Souza" },
    { user_id: BIA, full_name: "Bia Lima" },
  ],
  recommendations: [
    {
      property_id: "p1",
      match_score: 91,
      justification: "Cobertura no Belvedere, área de atuação da Ana.",
      vitrine_cost: 40,
      free_slots: 3,
      broker_user_id: ANA,
      broker_name: "Ana Souza",
      ocupantes: [],
      property: {
        id: "p1", title: "Cobertura Belvedere", neighborhood: "Belvedere", city: "Belo Horizonte",
        price: 5_000_000, bedrooms: 4, bathrooms: 5, area_total: 400, property_type: "penthouse",
      },
    },
  ],
};

const abrir = (perfil: "agency" | "broker") =>
  render(
    <MemoryRouter>
      <BrokerPropertyMatches perfil={perfil} />
    </MemoryRouter>,
  );

beforeEach(() => {
  try { localStorage.clear(); } catch { /* jsdom sem storage */ }
  invoke.mockReset();
  ocuparComoImobiliaria.mockReset();
  ocuparComoCorretor.mockReset();
  toast.mockReset();
  invoke.mockResolvedValue({ data: RESPOSTA_DA_IMOBILIARIA, error: null });
  ocuparComoImobiliaria.mockResolvedValue({ ok: true });
  ocuparComoCorretor.mockResolvedValue({ ok: true });
});

describe("Match de Imóveis — imobiliária", () => {
  it("pede o match ao servidor COMO imobiliária", async () => {
    abrir("agency");
    await screen.findByText("Cobertura Belvedere");
    expect(invoke).toHaveBeenCalledWith("recommend-broker-matches", { body: { perfil: "agency" } });
  });

  it("mostra o corretor sugerido e deixa a imobiliária trocar", async () => {
    abrir("agency");
    const select = (await screen.findByLabelText(/Corretor na vitrine/i)) as HTMLSelectElement;
    expect(select.value).toBe(ANA);
    expect(screen.getByRole("option", { name: "Bia Lima" })).toBeInTheDocument();
  });

  it("ocupar usa a conta da imobiliária para o corretor ESCOLHIDO", async () => {
    abrir("agency");
    const select = await screen.findByLabelText(/Corretor na vitrine/i);
    fireEvent.change(select, { target: { value: BIA } });
    fireEvent.click(screen.getByRole("button", { name: "Ocupar vaga" }));

    await waitFor(() => expect(ocuparComoImobiliaria).toHaveBeenCalledWith("p1", BIA));
    expect(ocuparComoCorretor).not.toHaveBeenCalled();
  });

  it("depois de ocupar, o imóvel sai da lista e o aviso nomeia o corretor", async () => {
    abrir("agency");
    fireEvent.click(await screen.findByRole("button", { name: "Ocupar vaga" }));
    await waitFor(() => expect(screen.queryByText("Cobertura Belvedere")).not.toBeInTheDocument());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      description: expect.stringContaining("Ana Souza"),
    }));
  });

  it("não oferece crédito de mérito — ele é do corretor, não da imobiliária", async () => {
    abrir("agency");
    await screen.findByText("Cobertura Belvedere");
    expect(screen.queryByRole("button", { name: "Mérito" })).not.toBeInTheDocument();
  });

  it("não deixa escolher quem já está na vitrine daquele imóvel", async () => {
    invoke.mockResolvedValue({
      data: {
        ...RESPOSTA_DA_IMOBILIARIA,
        recommendations: [{ ...RESPOSTA_DA_IMOBILIARIA.recommendations[0], broker_user_id: BIA, ocupantes: [ANA] }],
      },
      error: null,
    });
    abrir("agency");
    await screen.findByLabelText(/Corretor na vitrine/i);
    expect(screen.queryByRole("option", { name: "Ana Souza" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Bia Lima" })).toBeInTheDocument();
  });

  it("guarda o cache separado por perfil — a mesma conta pode ser corretor também", async () => {
    abrir("agency");
    await screen.findByText("Cobertura Belvedere");
    expect(localStorage.getItem(`broker-matches:v2:agency:${AGENCIA}`)).not.toBeNull();
    expect(localStorage.getItem(`broker-matches:v2:broker:${USUARIO.id}`)).toBeNull();
  });
});

describe("Match de Imóveis — corretor (sem regressão)", () => {
  beforeEach(() => {
    invoke.mockResolvedValue({
      data: {
        summary: "",
        escopo: "mercado",
        recommendations: [{ ...RESPOSTA_DA_IMOBILIARIA.recommendations[0], broker_user_id: undefined, broker_name: undefined }],
      },
      error: null,
    });
  });

  it("pede como corretor e ocupa para si mesmo", async () => {
    abrir("broker");
    fireEvent.click(await screen.findByRole("button", { name: "Ocupar vaga" }));
    await waitFor(() => expect(ocuparComoCorretor).toHaveBeenCalledWith("p1"));
    expect(invoke).toHaveBeenCalledWith("recommend-broker-matches", { body: { perfil: "broker" } });
    expect(ocuparComoImobiliaria).not.toHaveBeenCalled();
  });

  it("não mostra escolha de corretor e mantém o crédito de mérito", async () => {
    abrir("broker");
    await screen.findByText("Cobertura Belvedere");
    expect(screen.queryByLabelText(/Corretor na vitrine/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mérito" })).toBeInTheDocument();
  });
});
