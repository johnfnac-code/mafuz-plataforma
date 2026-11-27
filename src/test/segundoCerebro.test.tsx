/**
 * 2º Cérebro dentro do painel da MAFUZ.
 *
 * A aba Inteligência › 2º Cérebro troca a antiga Gabi IA pública por um chat da
 * operação: responde com os números do painel e aceita anotações da equipe.
 * O painel tem cabeçalho próprio (não usa a navbar do site).
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

class NoopObserver {
  observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
}
vi.stubGlobal("IntersectionObserver", NoopObserver);
vi.stubGlobal("ResizeObserver", NoopObserver);

// Mesmo objeto a cada render, como no AuthContext de verdade (um objeto novo por
// render faria os efeitos que dependem de `user` rodarem sem parar).
vi.mock("@/contexts/AuthContext", () => {
  const auth = {
    user: { id: "u1", email: "u@exemplo.com" },
    profile: { full_name: "Clovis", city: "Belo Horizonte" },
    roles: ["agency"],
    loading: false,
    rolesLoading: false,
    signOut: vi.fn(),
    refreshRoles: vi.fn(),
  };
  return { useAuth: () => auth };
});

vi.mock("@/integrations/supabase/client", () => {
  const criarBuilder = (resultado: () => unknown) => {
    const b: Record<string, unknown> = {
      then: (r: (v: unknown) => unknown) => Promise.resolve(resultado()).then(r),
    };
    for (const m of ["select", "eq", "or", "order", "limit", "in", "gte", "lte"]) b[m] = () => b;
    b.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return b;
  };
  return {
    supabase: {
      from: () => {
        const b = criarBuilder(() => ({ data: [], error: null }));
        b.select = (_c: string, o?: { head?: boolean }) =>
          o?.head ? criarBuilder(() => ({ count: 0, error: null })) : b;
        return b;
      },
      channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
      removeChannel: vi.fn(),
      auth: { getSession: async () => ({ data: { session: null } }) },
      functions: { invoke: vi.fn() },
      rpc: async () => ({ data: null, error: null }),
    },
  };
});

vi.mock("@/components/Navbar", () => ({ default: () => <nav data-testid="navbar" /> }));
vi.mock("@/hooks/useAgencyId", () => ({ useAgencyId: () => ({ agencyId: "a1", loading: false }) }));
vi.mock("@/hooks/useRealtimeLeadAlerts", () => ({ useRealtimeLeadAlerts: () => {} }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/dashboard/BuyerDashboard", () => ({ default: () => null }));
vi.mock("@/components/dashboard/BrokerDashboard", () => ({ default: () => null }));
vi.mock("@/components/dashboard/DashboardMyProperties", () => ({ default: () => null }));
vi.mock("@/components/dashboard/DashboardMyFurniture", () => ({ default: () => null }));
vi.mock("@/components/dashboard/DashboardSettings", () => ({ default: () => null }));
vi.mock("@/components/dashboard/DashboardNotifications", () => ({ default: () => null }));
vi.mock("@/components/dashboard/DashboardCalendar", () => ({ default: () => null }));
vi.mock("@/components/dashboard/PendingListingsManager", () => ({ default: () => null }));
vi.mock("@/components/dashboard/ImoviewPanel", () => ({ default: () => null }));
vi.mock("@/components/dashboard/AgencyLeadsKanban", () => ({ default: () => null }));
vi.mock("@/integrations/imoview/hooks", () => ({
  useImoveisDisponiveis: () => ({ data: { quantidade: 1200 } }),
  useImoveisDisponiveisAll: () => ({ data: { quantidade: 2490 } }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardPage from "@/pages/DashboardPage";
import { ActiveRoleProvider } from "@/contexts/ActiveRoleContext";
import { montarFatos, responderLocal, PERGUNTAS_SUGERIDAS } from "@/lib/cerebro";
import { canalDoLead, campanhaDoLead, resumirSite } from "@/lib/dadosSite";

const abrir = (tab = "internal_ai") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/painel?tab=${tab}`]}>
        <ActiveRoleProvider>
          <DashboardPage />
        </ActiveRoleProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  try { localStorage.clear(); } catch { /* jsdom sem storage */ }
});

describe("2º Cérebro no painel", () => {
  it("abre o chat da operação com as perguntas de rotina", async () => {
    const { container } = abrir();
    await waitFor(() => expect(screen.getByPlaceholderText(/Pergunte sobre captações/i)).toBeInTheDocument(), { timeout: 5000 });
    expect(container.querySelector("iframe")).toBeNull();
    for (const p of PERGUNTAS_SUGERIDAS.slice(0, 3)) expect(screen.getByText(p)).toBeInTheDocument();
    // Histórico e projetos na lateral; a memória da equipe abre no painel da direita.
    expect(screen.getAllByText("Nova conversa").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Projetos").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /^Memória$/ })[0]);
    await waitFor(() => expect(screen.getByLabelText(/Ensinar ao cérebro/i)).toBeInTheDocument());
  });

  it("o painel tem cabeçalho e menu próprios, sem MFI e sem buscas ativas no menu", async () => {
    abrir("controle");
    await waitFor(() => expect(screen.getAllByText("2º Cérebro").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("navbar")).toBeNull();
    expect(screen.queryByText(/MFI/)).toBeNull();
    expect(screen.queryByText(/Buscas Ativas/)).toBeNull();
    expect(screen.queryByText(/Verifique sua imobiliária/i)).toBeNull();
    expect(screen.getAllByText("Minha conta").length).toBeGreaterThan(0);
    // Funil saiu (fica o Pipeline) e o Imoview virou o próprio painel de controle.
    expect(screen.queryByRole("button", { name: /^Funil$/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Pipeline/ })).toBeInTheDocument();
    expect(screen.getByText("Imoview · CRM")).toBeInTheDocument();
    expect(screen.getByText("Site · mafuzimoveisdeluxo.com")).toBeInTheDocument();
    expect(screen.getByText("2.490")).toBeInTheDocument();
  });
});

describe("dados do site, separados do Imoview", () => {
  it("classifica cada lead pelo canal em que nasceu", () => {
    expect(canalDoLead({ origin: "agendar_visita", origin_section: null, contact_type: "visit_request" })).toBe("Agendar visita");
    expect(canalDoLead({ origin: "calculadora", origin_section: null, contact_type: "valuation" })).toBe("Calculadora de valor");
    expect(canalDoLead({ origin: "site_anuncie", origin_section: null, contact_type: null })).toBe("Anuncie na Mafuz");
    expect(canalDoLead({ origin: "schedule_visit_modal", origin_section: "property_detail", contact_type: "callback_request" })).toBe("Agendar visita");
    expect(canalDoLead({ origin: "find_in_24h", origin_section: null, contact_type: "search_briefing" })).toBe("Curadoria 24h");
    expect(canalDoLead({ origin: null, origin_section: null, contact_type: "callback_request" })).toBe("Pedido de ligação");
    expect(canalDoLead({ origin: "contact_page", origin_section: null, contact_type: "contact" })).toBe("Contato");
    expect(canalDoLead({ origin: "xyz", origin_section: null, contact_type: null })).toBe("Outros");
  });

  it("agrupa campanhas e conta por período", () => {
    expect(campanhaDoLead({ utm_source: null, utm_medium: null })).toBe("Direto / orgânico");
    expect(campanhaDoLead({ utm_source: "whatsapp", utm_medium: "gabi" })).toBe("WhatsApp · Gabi");
    expect(campanhaDoLead({ utm_source: "google", utm_medium: "cpc" })).toBe("Google Ads");
    const agora = new Date("2026-09-26T15:00:00");
    const base = { name: "X", origin_section: null, utm_medium: null, utm_campaign: null, property_id: null, notes: null };
    const r = resumirSite(
      [
        { ...base, id: "1", origin: "agendar_visita", contact_type: "visit_request", utm_source: "instagram", created_at: "2026-09-26T10:00:00" },
        { ...base, id: "2", origin: "calculadora", contact_type: "valuation", utm_source: null, created_at: "2026-09-22T10:00:00" },
        { ...base, id: "3", origin: "calculadora", contact_type: "valuation", utm_source: null, created_at: "2026-08-01T10:00:00" },
      ],
      [{ id: "a", title: "Casa", neighborhood: "Sion", status: "pending_approval", source: "site_anuncie", created_at: "2026-09-25T10:00:00" }],
      agora,
    );
    expect(r.total30).toBe(2);
    expect(r.total7).toBe(2);
    expect(r.hoje).toBe(1);
    expect(r.porCanal).toEqual([["Agendar visita", 1], ["Calculadora de valor", 1]]);
    expect(r.porCampanha[0]).toEqual(["Instagram", 1]);
    expect(r.anuncios.pendentes).toBe(1);
    expect(r.porDia).toHaveLength(30);
  });
});

describe("respostas de rotina do 2º Cérebro", () => {
  // Quarta-feira, 23/09/2026, 15h (semana começa segunda, 21/09).
  const agora = new Date("2026-09-23T15:00:00");
  const f = montarFatos(
    {
      agencia: [
        { id: "l1", name: "Ana", source: "whatsapp", stage: "won", assigned_broker_id: "b1", created_at: "2026-09-22T10:00:00", last_contact_at: "2026-09-22T10:10:00" },
        { id: "l2", name: "Bia", source: "instagram", stage: "visit_done", assigned_broker_id: "b2", created_at: "2026-09-10T10:00:00", last_contact_at: "2026-09-10T12:00:00" },
        { id: "l3", name: "Caio", source: "site", stage: "new", assigned_broker_id: "b2", created_at: "2026-09-21T09:00:00", last_contact_at: null },
      ],
      site: [{ id: "s1", name: "Duda", origin: "calculadora", created_at: "2026-09-23T09:00:00" }],
      corretores: [
        { id: "b1", broker_name: "Marcella", broker_user_id: "u1" },
        { id: "b2", broker_name: "Thais", broker_user_id: "u2" },
      ],
      visitas: [
        { id: "v1", status: "completed", scheduled_date: "2026-09-22", scheduled_time: "10:00:00", buyer_name: "Ana", broker_id: "u1", property: { title: "Casa", neighborhood: "Alphaville" } },
        { id: "v2", status: "confirmed", scheduled_date: "2026-09-23", scheduled_time: "09:00:00", buyer_name: "Bia", broker_id: "u2", property: { title: "Cobertura", neighborhood: "Belvedere" } },
        { id: "v3", status: "pending", scheduled_date: "2026-09-25", scheduled_time: "16:00:00", buyer_name: "Caio", broker_id: "u2", property: null },
        { id: "v4", status: "cancelled", scheduled_date: "2026-09-24", scheduled_time: "11:00:00", buyer_name: "Edu", broker_id: "u2", property: null },
      ],
      anuncios: [
        { id: "p1", title: "Casa no Vila del Rey", neighborhood: "Vila del Rey", status: "pending_approval", owner_name: "Paulo", created_at: "2026-09-22T12:00:00" },
        { id: "p2", title: "Apto antigo", neighborhood: "Sion", status: "approved", created_at: "2026-09-01T12:00:00" },
      ],
      novosImoveis: [{ id: "i1", title: "Casa nova", neighborhood: "Alphaville", created_at: "2026-09-23T08:00:00", external_source: "imoview" }],
      publicados: [{ neighborhood: "Alphaville" }, { neighborhood: "Alphaville" }, { neighborhood: "Belvedere" }],
      buscas: [{ id: "q1", status: "queued", created_at: "2026-09-23T10:00:00" }, { id: "q2", status: "delivered", created_at: "2026-09-20T10:00:00" }],
    },
    agora,
  );

  it("conta captações da semana (anúncios + carteira)", () => {
    expect(f.captacoes.semana).toBe(2);
    const r = responderLocal("Quantas captações fiz essa semana?", f)!;
    expect(r).toMatch(/\*\*2 captações nesta semana\.\*\*/);
    expect(r).toMatch(/1 pelo Anuncie na Mafuz e 1 novos na carteira/);
  });

  it("aponta o melhor corretor pelos fechamentos", () => {
    const r = responderLocal("Quem é o melhor corretor em dados nos últimos meses?", f)!;
    expect(r).toMatch(/^\*\*Marcella\*\* lidera/);
    expect(r).toMatch(/\| Thais \|/);
  });

  it("lista visitas não concluídas da semana e as atrasadas", () => {
    const r = responderLocal("Quantas visitas não foram concluídas ainda essa semana?", f)!;
    expect(r).toMatch(/\*\*2 visitas ainda não concluídas nesta semana\*\*, de 4 marcadas \(1 concluída, 1 cancelada\)/);
    expect(r).toMatch(/1 já passou do horário/);
  });

  it("responde aprovações, buscas e carteira; devolve null para o que não sabe", () => {
    expect(responderLocal("Quais anúncios aguardam aprovação?", f)).toMatch(/Casa no Vila del Rey/);
    expect(responderLocal("quantas buscas ativas?", f)).toMatch(/\*\*1 busca ativa\*\*/);
    expect(responderLocal("quantos imóveis temos na carteira?", f)).toMatch(/\*\*3 imóveis publicados\.\*\*/);
    expect(responderLocal("qual a cor do logo?", f)).toBeNull();
  });
});
