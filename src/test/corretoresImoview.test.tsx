/**
 * MAFUZ 2.11 · Corretores do Imoview, sino de lead novo e sitemap dos imóveis.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const chamadas: Array<{ fn: string; args?: Record<string, unknown> }> = [];
const respostas: Record<string, unknown> = {};

vi.mock("@/integrations/supabase/client", () => {
  const builder = () => {
    const b: Record<string, unknown> = {
      then: (r: (v: unknown) => unknown) =>
        Promise.resolve({
          data: [
            { id: "b1", broker_name: "Marcella Pinho", broker_email: "pinho4934@gmail.com" },
            { id: "b2", broker_name: "Raina", broker_email: "raina@mafuz.com.br" },
          ],
          error: null,
        }).then(r),
    };
    for (const m of ["select", "eq", "order"]) b[m] = () => b;
    return b;
  };
  return {
    supabase: {
      from: () => builder(),
      rpc: async (fn: string, args?: Record<string, unknown>) => {
        chamadas.push({ fn, args });
        const r = respostas[fn];
        if (r instanceof Error) return { data: null, error: { message: r.message } };
        return { data: typeof r === "function" ? (r as (a?: unknown) => unknown)(args) : r ?? null, error: null };
      },
    },
  };
});

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import CorretoresImoview, { lerEquipe } from "@/components/dashboard/CorretoresImoview";
import { abaDaNotificacao } from "@/components/dashboard/DashboardNotifications";
import { montarSitemap, escaparXml } from "../../netlify/functions/sitemap-imoveis.mts";

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CorretoresImoview />
    </QueryClientProvider>,
  );

beforeEach(() => {
  chamadas.length = 0;
  toast.mockReset();
  for (const k of Object.keys(respostas)) delete respostas[k];
  respostas.mafuz_main_agency_id = "ag-1";
  respostas.mafuz_config_leads = { rodizio: { padrao: ["Marcella", "Raina", "Thais", "Ana Flávia"] }, alertas: true };
  respostas.mafuz_corretores_imoview = [
    { nome_imoview: "Gerência Vila", leads: 12, abertos: 4, sem_corretor: 4, broker_id: null, broker_name: null, vinculo: "sem_vinculo" },
    { nome_imoview: "Marcella Pinho", leads: 30, abertos: 9, sem_corretor: 0, broker_id: "b1", broker_name: "Marcella Pinho", vinculo: "automatico" },
  ];
});

describe("Corretores do Imoview", () => {
  it("mostra os nomes do Imoview, o resumo e quem está sem vínculo", async () => {
    montar();
    expect(await screen.findByText("Gerência Vila")).toBeInTheDocument();
    const tabela = screen.getByRole("table");
    expect(within(tabela).getByText("Sem vínculo")).toBeInTheDocument();
    expect(within(tabela).getByText("Automático")).toBeInTheDocument();
    expect(screen.getByText("4 sem dono")).toBeInTheDocument();
    expect(screen.getByText("Marcella, Raina, Thais, Ana Flávia")).toBeInTheDocument();
  });

  it("vincular um nome chama o banco e avisa quantos leads passaram", async () => {
    respostas.mafuz_vincular_corretor_imoview = 4;
    montar();
    const select = await screen.findByLabelText("Corretor da equipe para Gerência Vila");
    await waitFor(() => expect(within(select).getByText("Raina")).toBeInTheDocument());
    fireEvent.change(select, { target: { value: "b2" } });
    await waitFor(() => expect(chamadas.some((c) => c.fn === "mafuz_vincular_corretor_imoview")).toBe(true));
    const c = chamadas.find((x) => x.fn === "mafuz_vincular_corretor_imoview")!;
    expect(c.args).toEqual({ _nome_imoview: "Gerência Vila", _broker_id: "b2", _ignorar: false });
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Corretor vinculado", description: "4 leads abertos passaram para o corretor." })));
  });

  it("reprocessar mostra o resultado do Imoview e do rodízio", async () => {
    respostas.mafuz_reprocessar_atribuicao = { pelo_imoview: 7, pelo_rodizio: 2 };
    montar();
    fireEvent.click(await screen.findByRole("button", { name: /Reprocessar leads sem corretor/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "7 pelo corretor do Imoview e 2 pelo rodízio." })));
    expect(chamadas.find((c) => c.fn === "mafuz_reprocessar_atribuicao")!.args).toEqual({ _rodizio: true });
  });

  it("editar o rodízio grava a lista nova", async () => {
    respostas.mafuz_config_leads = (a?: Record<string, unknown>) => ({ rodizio: (a && a._rodizio) || { padrao: ["Marcella"] }, alertas: true });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText("Equipe do rodízio"), { target: { value: "Marcella; Raina,  Cátia " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(chamadas.some((c) => c.fn === "mafuz_config_leads" && c.args && "_rodizio" in c.args)).toBe(true));
    const c = chamadas.find((x) => x.fn === "mafuz_config_leads" && x.args && "_rodizio" in x.args)!;
    expect((c.args!._rodizio as { padrao: string[] }).padrao).toEqual(["Marcella", "Raina", "Cátia"]);
  });

  it("banco sem a atualização 2.11 mostra um aviso claro", async () => {
    respostas.mafuz_corretores_imoview = new Error("Could not find the function public.mafuz_corretores_imoview");
    montar();
    expect(await screen.findByRole("alert")).toHaveTextContent("O banco ainda não tem a atualização 2.11");
  });

  it("quem não é da administração vê a mensagem certa", async () => {
    respostas.mafuz_corretores_imoview = new Error("sem_permissao");
    montar();
    expect(await screen.findByRole("alert")).toHaveTextContent("Só a administração da MAFUZ");
  });
});

describe("Apoios", () => {
  it("lerEquipe separa por vírgula, ponto e vírgula ou linha", () => {
    expect(lerEquipe("Marcella, Raina;\nThais ,, ")).toEqual(["Marcella", "Raina", "Thais"]);
  });

  it("notificação de lead abre a lista certa", () => {
    expect(abaDaNotificacao({ type: "lead", related_entity_type: "agency_lead", title: "Novo lead · Imoview" })).toBe("lead_registry");
    expect(abaDaNotificacao({ type: "lead", related_entity_type: "agency_lead", title: "Lead para você · Site" })).toBe("leads");
    expect(abaDaNotificacao({ type: "info", related_entity_type: null, title: "Outro" })).toBeNull();
  });

  it("sitemap dos imóveis usa o domínio principal e escapa o XML", () => {
    const xml = montarSitemap("https://mafuzimoveisdeluxo.com", [{ id: "a1", updated_at: "2026-11-20T10:00:00Z" }, { id: "b2", updated_at: null }]);
    expect(xml).toContain("<loc>https://mafuzimoveisdeluxo.com/imovel/a1</loc>");
    expect(xml).toContain("<lastmod>2026-11-20</lastmod>");
    expect(xml).not.toContain("mafuz.site");
    expect(escaparXml("a&b<c>")).toBe("a&amp;b&lt;c&gt;");
  });
});
