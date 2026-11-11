/**
 * Item 108 — "Agendar Visita" da navbar tem dois caminhos.
 *
 * O botão abria direto as três formas de contato sem nunca perguntar QUAL imóvel.
 * Na ficha do imóvel isso está certo — o imóvel é o contexto da página. Na navbar
 * não há contexto, e o corretor recebia "quer visitar" sem saber o quê.
 *
 * Os dois caminhos reais de quem clica ali:
 *
 *   • já escolheu → busca o imóvel → conecta com um corretor;
 *   • ainda não escolheu → conecta com um corretor para ajudar a escolher.
 *
 * O teste cobre a decisão pura (qual tela abre, para onde vai cada resposta) e o
 * comportamento na tela — inclusive o caso que passa despercebido: a pergunta NÃO
 * pode aparecer quando o modal abre da ficha de um imóvel.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import {
  filterPickerProperties,
  initialScheduleStep,
  optionsSubtitle,
  pickerSubtitle,
  stepForIntent,
  type PickerProperty,
} from "@/lib/scheduleVisit";

describe("qual tela abre", () => {
  it("com imóvel no contexto vai direto ao contato", () => {
    /* Perguntar "você já escolheu?" na ficha do imóvel é perguntar o que a
       página já responde. */
    expect(initialScheduleStep("abc")).toBe("options");
  });

  it("sem imóvel (navbar) começa na pergunta", () => {
    expect(initialScheduleStep(undefined)).toBe("intent");
    expect(initialScheduleStep(null)).toBe("intent");
    expect(initialScheduleStep("")).toBe("intent");
  });
});

describe("para onde vai cada resposta", () => {
  it("quem já escolheu passa pela busca", () => {
    expect(stepForIntent("chosen")).toBe("pick");
  });

  it("quem não escolheu vai direto ao corretor", () => {
    /* Exigir um imóvel de quem acabou de dizer que não tem um é a contradição
       que o item aponta. */
    expect(stepForIntent("undecided")).toBe("options");
  });
});

describe("subtítulo da tela de contato", () => {
  it("confirma o imóvel escolhido", () => {
    expect(optionsSubtitle("Cobertura Vila da Serra", "chosen")).toContain("Cobertura Vila da Serra");
  });

  it("quem não escolheu lê que o corretor vai ajudar", () => {
    expect(optionsSubtitle(null, "undecided")).toMatch(/ajudar/i);
  });

  it("sem caminho declarado (ficha do imóvel) mantém o texto neutro", () => {
    expect(optionsSubtitle(null, null)).toBe("Escolha como deseja prosseguir");
  });
});

describe("busca de imóvel", () => {
  const lista: PickerProperty[] = [
    { id: "1", title: "Cobertura Belvedere", neighborhood: "Belvedere", city: "Belo Horizonte", price: 4_500_000 },
    { id: "2", title: "Casa moderna", neighborhood: "Belvedere", city: "Belo Horizonte", price: 3_000_000 },
    { id: "3", title: "Apartamento", neighborhood: "São Bento", city: "Belo Horizonte", price: 1_800_000 },
    { id: "4", title: "Mansão", neighborhood: "Vila da Serra", city: "Nova Lima", price: 9_000_000 },
  ];

  it("ignora acento — o ilike do Postgres não ignora", () => {
    /* Quem digita "sao bento" no celular (sem acento, como quase todo mundo)
       tem que achar "São Bento". */
    expect(filterPickerProperties(lista, "sao bento").map((p) => p.id)).toEqual(["3"]);
  });

  it("ignora caixa", () => {
    expect(filterPickerProperties(lista, "MANSÃO").map((p) => p.id)).toEqual(["4"]);
  });

  it("título vem antes de bairro", () => {
    /* Quem digita "Belvedere" quase sempre quer o imóvel com isso no nome, não
       os quarenta do bairro. */
    expect(filterPickerProperties(lista, "belvedere").map((p) => p.id)).toEqual(["1", "2"]);
  });

  it("acha por cidade", () => {
    expect(filterPickerProperties(lista, "nova lima").map((p) => p.id)).toEqual(["4"]);
  });

  it("busca vazia devolve a lista, cortada no limite", () => {
    expect(filterPickerProperties(lista, "")).toHaveLength(4);
    expect(filterPickerProperties(lista, "", 2)).toHaveLength(2);
  });

  it("sem resultado devolve vazio, não a lista toda", () => {
    /* O erro clássico do filtro tolerante: não achar nada e mostrar tudo, o que
       faz a pessoa escolher um imóvel que não é o dela. */
    expect(filterPickerProperties(lista, "xyzabc")).toEqual([]);
  });

  it("o subtítulo não deixa separador solto quando falta dado", () => {
    expect(pickerSubtitle(lista[0])).toContain("Belvedere, Belo Horizonte");
    expect(pickerSubtitle({ id: "x", title: "T" })).toBe("");
    expect(pickerSubtitle({ id: "x", title: "T", city: "Nova Lima" })).toBe("Nova Lima");
    expect(pickerSubtitle({ id: "x", title: "T", city: "Nova Lima", price: 0 })).toBe("Nova Lima");
  });
});

/* ---------------------------------------------------------------------------
   Comportamento na tela
   ------------------------------------------------------------------------ */

class NoopObserver {
  observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
}
vi.stubGlobal("IntersectionObserver", NoopObserver);
vi.stubGlobal("ResizeObserver", NoopObserver);

const IMOVEIS = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    title: "Cobertura Vila da Serra",
    location: "Vila da Serra, Nova Lima",
    city: "Nova Lima",
    priceValue: 4_500_000,
    image: "",
  },
];

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, profile: null, roles: [], loading: false }),
}));

vi.mock("@/contexts/ReferralContext", () => ({
  useReferral: () => ({ token: null, brokerUserId: null, broker: null }),
}));

vi.mock("@/lib/dbProperty", () => ({
  isUuid: (v: string) => /^[0-9a-f-]{36}$/i.test(v),
  fetchPublishedProperties: async () => ({ items: IMOVEIS, count: IMOVEIS.length }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: async () => ({ error: null }) }) },
}));

vi.mock("@/lib/dbReferral", () => ({ createAttributedLead: async () => ({}) }));
vi.mock("@/lib/analytics", () => ({ trackConversion: () => {} }));
vi.mock("@/components/BrokerScheduler", () => ({
  BrokerSchedulerContent: () => <div data-testid="agenda-do-corretor" />,
}));

import ScheduleVisitModal from "@/components/ScheduleVisitModal";

const abrir = (props: { propertyId?: string; propertyTitle?: string } = {}) =>
  render(
    <MemoryRouter>
      <ScheduleVisitModal isOpen onClose={() => {}} {...props} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.useRealTimers();
});

describe("modal de agendamento", () => {
  it("aberto pela navbar, pergunta antes de oferecer contato", () => {
    abrir();
    expect(screen.getByText("Você já tem um imóvel em mente?")).toBeInTheDocument();
    expect(screen.getByText("Já escolhi um imóvel")).toBeInTheDocument();
    expect(screen.getByText("Ainda não escolhi")).toBeInTheDocument();
  });

  it("aberto da ficha do imóvel, NÃO pergunta", () => {
    /* O caso que passa despercebido: um passo extra onde a resposta já existe
       some no meio da animação e ninguém nota que ficou um clique a mais. */
    abrir({ propertyId: "abc", propertyTitle: "Cobertura Vila da Serra" });
    expect(screen.queryByText("Você já tem um imóvel em mente?")).not.toBeInTheDocument();
    expect(screen.getByText("Imóvel: Cobertura Vila da Serra")).toBeInTheDocument();
  });

  it("'ainda não escolhi' leva ao corretor sem exigir imóvel", async () => {
    abrir();
    fireEvent.click(screen.getByText("Ainda não escolhi"));

    /* `findBy`, não `getBy`: o modal usa `AnimatePresence mode="wait"` — a tela
       nova só monta depois de a antiga terminar de sair. */
    expect(await screen.findByText(/corretor da MAFUZ vai te ajudar/i)).toBeInTheDocument();
    /* Sem imóvel, "escolher dia e horário da visita" descreveria a coisa errada:
       a conversa é sobre encontrar o imóvel, não sobre a hora de visitar um. */
    expect(screen.getByText("Marcar uma conversa com a MAFUZ")).toBeInTheDocument();
  });

  it("'já escolhi' abre a busca e o imóvel escolhido chega ao contato", async () => {
    abrir();
    fireEvent.click(screen.getByText("Já escolhi um imóvel"));
    expect(await screen.findByLabelText("Buscar imóvel")).toBeInTheDocument();

    const item = await screen.findByText("Cobertura Vila da Serra", {}, { timeout: 3000 });
    fireEvent.click(item);

    /* O ponto do item: o agendamento nasce com o imóvel. Antes ele nascia sem. */
    expect(await screen.findByText("Imóvel: Cobertura Vila da Serra")).toBeInTheDocument();
  });

  it("a busca sem resultado oferece o corretor em vez de um beco sem saída", async () => {
    abrir();
    fireEvent.click(screen.getByText("Já escolhi um imóvel"));
    fireEvent.change(await screen.findByLabelText("Buscar imóvel"), { target: { value: "xyzabc" } });

    const saida = await screen.findByText("Falar com a MAFUZ", {}, { timeout: 3000 });
    fireEvent.click(saida);
    await waitFor(() => expect(screen.getByText(/corretor da MAFUZ vai te ajudar/i)).toBeInTheDocument());
  });
});
