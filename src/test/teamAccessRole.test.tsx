/**
 * "Convidar membro" tinha um select fechado em Corretor / Assistente /
 * Financeiro / Marketing. Quem nomeia cargo é a imobiliária — "captador",
 * "gerente de locação", "estagiário de marketing" não cabiam em nenhuma das
 * quatro, e a lista de funções possíveis é, na prática, infinita.
 *
 * O campo virou texto livre (com as antigas como sugestão) e o valor passou a
 * ser gravado em `agency_brokers.role`.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

/** O que o insert recebeu na última chamada. */
let inserido: Record<string, unknown> | null = null;
let membros: Record<string, unknown>[] = [];

const USUARIO = { id: "agencia-1" };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: USUARIO }) }));
vi.mock("@/hooks/useAgencyId", () => ({
  useAgencyId: () => ({ agencyId: "agencia-1", loading: false }),
}));

const toastSpy = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: toastSpy }) }));

/** Erro que o insert deve devolver na próxima chamada (null = sucesso). */
let erroDoInsert: unknown = null;
/** Todos os payloads que o insert recebeu, na ordem. */
let inserts: Record<string, unknown>[] = [];
/** Erro que o select deve devolver (para simular coluna ausente). */
let erroDoSelect: unknown = null;
/** Colunas pedidas em cada select, na ordem. */
let selects: string[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: (colunas: string) => {
        selects.push(colunas);
        // Só a consulta que pede `role` falha, como faz o Postgres real.
        const falha = erroDoSelect && colunas.includes("role") ? erroDoSelect : null;
        return {
          eq: () => ({
            order: async () => ({ data: falha ? null : membros, error: falha }),
          }),
        };
      },
      insert: async (valores: Record<string, unknown>) => {
        inserts.push(valores);
        inserido = valores;
        // Só a tentativa que manda `role` falha.
        const falha = erroDoInsert && "role" in valores ? erroDoInsert : null;
        return { error: falha };
      },
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

import TeamAccessManager from "@/components/dashboard/TeamAccessManager";

const abrirFormulario = async () => {
  render(<TeamAccessManager />);
  await waitFor(() => expect(screen.getByText("Convidar membro")).toBeInTheDocument());
  fireEvent.click(screen.getByText("Convidar membro"));
};

const preencher = () => {
  fireEvent.change(screen.getByPlaceholderText("Nome completo"), { target: { value: "Ana Lima" } });
  fireEvent.change(screen.getByPlaceholderText("email@dominio.com"), { target: { value: "Ana@Exemplo.COM" } });
};

const campoFuncao = () => screen.getByPlaceholderText(/Ex: Corretor, Captador/);

describe("Função do membro da equipe", () => {
  beforeEach(() => {
    inserido = null;
    inserts = [];
    selects = [];
    erroDoInsert = null;
    erroDoSelect = null;
    membros = [];
    toastSpy.mockClear();
  });

  it("aceita uma função que não está na lista antiga", async () => {
    await abrirFormulario();
    preencher();
    fireEvent.change(campoFuncao(), { target: { value: "Gerente de locação" } });
    fireEvent.click(screen.getByText("Criar acesso"));

    await waitFor(() => expect(inserido).not.toBeNull());
    expect(inserido).toMatchObject({ role: "Gerente de locação" });
  });

  it("grava a função — antes o valor escolhido era descartado no insert", async () => {
    await abrirFormulario();
    preencher();
    fireEvent.change(campoFuncao(), { target: { value: "Financeiro" } });
    fireEvent.click(screen.getByText("Criar acesso"));

    await waitFor(() => expect(inserido).not.toBeNull());
    expect(inserido).toHaveProperty("role", "Financeiro");
  });

  it("normaliza espaço sobrando antes de gravar", async () => {
    await abrirFormulario();
    preencher();
    fireEvent.change(campoFuncao(), { target: { value: "  Captador   Sênior  " } });
    fireEvent.click(screen.getByText("Criar acesso"));

    await waitFor(() => expect(inserido).not.toBeNull());
    expect(inserido).toMatchObject({ role: "Captador Sênior" });
  });

  it("recusa função vazia em vez de gravar lixo", async () => {
    await abrirFormulario();
    preencher();
    fireEvent.change(campoFuncao(), { target: { value: "  " } });
    fireEvent.click(screen.getByText("Criar acesso"));

    await waitFor(() => expect(toastSpy).toHaveBeenCalled());
    expect(inserido).toBeNull();
  });

  it("oferece as funções antigas como sugestão, sem fechar o campo", async () => {
    await abrirFormulario();
    const campo = campoFuncao();
    expect(campo.tagName).toBe("INPUT");
    expect(campo).toHaveAttribute("list", "team-role-suggestions");

    const sugestoes = Array.from(
      document.querySelectorAll("#team-role-suggestions option"),
    ).map(o => (o as HTMLOptionElement).value);
    expect(sugestoes).toEqual(
      expect.arrayContaining(["Corretor", "Assistente", "Financeiro", "Marketing"]),
    );
  });

  it("exibe na lista a função escrita pela imobiliária", async () => {
    membros = [{
      id: "m1", broker_name: "Ana Lima", broker_email: "ana@exemplo.com",
      creci: null, role: "captador", status: "active",
      invited_at: new Date().toISOString(), joined_at: null,
    }];
    render(<TeamAccessManager />);
    await waitFor(() => expect(screen.getByText(/Captador/)).toBeInTheDocument());
  });
});

/**
 * Erro que apareceu no teste de mesa: o toast dizia "Erro / [object Object]".
 *
 * Duas causas somadas — o erro do supabase-js é objeto simples (e o `catch`
 * fazia `String(err)`), e a coluna `role` ainda não existe no banco porque a
 * migration não rodou. Uma corrige o texto; a outra evita que a inclusão de
 * membro dependa de um campo acessório.
 */
describe("Migration de `role` pendente", () => {
  /** 42703 = undefined_column, como o PostgREST devolve: objeto simples. */
  const COLUNA_AUSENTE = {
    message: "column agency_brokers.role does not exist",
    details: null,
    hint: null,
    code: "42703",
  };

  beforeEach(() => {
    inserido = null;
    inserts = [];
    selects = [];
    erroDoInsert = null;
    erroDoSelect = null;
    membros = [];
    toastSpy.mockClear();
  });

  it("cria o acesso mesmo sem a coluna — regrava sem `role`", async () => {
    erroDoInsert = COLUNA_AUSENTE;
    await abrirFormulario();
    preencher();
    fireEvent.change(campoFuncao(), { target: { value: "Corretor" } });
    fireEvent.click(screen.getByText("Criar acesso"));

    await waitFor(() => expect(inserts).toHaveLength(2));
    // Primeira tentativa com role, segunda sem — e o resto do cadastro intacto.
    expect(inserts[0]).toHaveProperty("role");
    expect(inserts[1]).not.toHaveProperty("role");
    expect(inserts[1]).toMatchObject({ broker_name: "Ana Lima", broker_email: "ana@exemplo.com" });
  });

  it("avisa que a função não foi gravada, em vez de dizer que deu tudo certo", async () => {
    erroDoInsert = COLUNA_AUSENTE;
    await abrirFormulario();
    preencher();
    fireEvent.change(campoFuncao(), { target: { value: "Corretor" } });
    fireEvent.click(screen.getByText("Criar acesso"));

    await waitFor(() => expect(toastSpy).toHaveBeenCalled());
    const chamada = toastSpy.mock.calls.at(-1)?.[0];
    expect(chamada.title).toBe("Acesso criado");
    expect(chamada.description).toMatch(/função ainda não é gravada/i);
  });

  it("a lista de membros não some quando o select com `role` falha", async () => {
    erroDoSelect = COLUNA_AUSENTE;
    membros = [{
      id: "m1", broker_name: "Ana Lima", broker_email: "ana@exemplo.com",
      creci: null, role: null, status: "active",
      invited_at: new Date().toISOString(), joined_at: null,
    }];
    render(<TeamAccessManager />);

    // Cai para a consulta sem `role` e mostra a equipe.
    await waitFor(() => expect(screen.getByText("Ana Lima")).toBeInTheDocument());
    expect(selects.some(c => !c.includes("role"))).toBe(true);
  });

  it("nenhum erro chega ao usuário como '[object Object]'", async () => {
    // RLS: erro que NÃO é coluna ausente — tem de aparecer com texto legível.
    erroDoInsert = {
      message: "new row violates row-level security policy for table \"agency_brokers\"",
      details: null, hint: null, code: "42501",
    };
    await abrirFormulario();
    preencher();
    fireEvent.change(campoFuncao(), { target: { value: "Corretor" } });
    fireEvent.click(screen.getByText("Criar acesso"));

    await waitFor(() => expect(toastSpy).toHaveBeenCalled());
    const chamada = toastSpy.mock.calls.at(-1)?.[0];
    expect(chamada.variant).toBe("destructive");
    expect(chamada.description).not.toContain("[object Object]");
    expect(chamada.description).toMatch(/não administra uma imobiliária/i);
  });
});
