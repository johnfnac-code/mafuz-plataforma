/**
 * Perfil ativo × conjunto de papéis da conta.
 *
 * Relato do teste de mesa: "eu no Perfil de Proprietário consigo entrar em uma
 * vaga de CORRETOR". A conta acumulava os dois papéis, e as telas públicas
 * perguntavam `roles` — o CONJUNTO de papéis — em vez do perfil que a pessoa
 * escolheu usar. Resultado: a interface oferecia a ação de um chapéu enquanto
 * a pessoa vestia o outro.
 *
 * Isto NÃO é a camada de segurança: quem pode o quê continua sendo a RLS. É a
 * camada que decide o que a interface OFERECE — que era onde estava o defeito.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";

let papeis: string[] = [];
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ roles: papeis }),
}));

import { ActiveRoleProvider, useActiveRole } from "@/contexts/ActiveRoleContext";

/** Sonda: expõe o estado do contexto e permite trocar de perfil. */
const Sonda = () => {
  const { activeRole, setActiveRole, isBroker, isSeller } = useActiveRole();
  return (
    <div>
      <span data-testid="ativo">{activeRole || "(nenhum)"}</span>
      <span data-testid="flags">{`${isBroker ? "broker" : ""}|${isSeller ? "seller" : ""}`}</span>
      <button onClick={() => setActiveRole("broker")}>ser corretor</button>
      <button onClick={() => setActiveRole("seller_private")}>ser proprietário</button>
      <button onClick={() => setActiveRole("super_admin")}>ser admin</button>
    </div>
  );
};

const montar = () => render(<ActiveRoleProvider><Sonda /></ActiveRoleProvider>);
const ativo = () => screen.getByTestId("ativo").textContent;

beforeEach(() => {
  papeis = [];
  try { localStorage.clear(); } catch { /* jsdom sem storage */ }
});

describe("Perfil ativo", () => {
  it("sem papel nenhum, não ativa nada — visitante não recebe ação de ninguém", () => {
    montar();
    expect(ativo()).toBe("(nenhum)");
  });

  it("com um papel só, é ele o ativo", () => {
    papeis = ["seller_private"];
    montar();
    expect(ativo()).toBe("seller_private");
  });

  it("troca de perfil e a escolha vale", async () => {
    papeis = ["seller_private", "broker"];
    montar();

    act(() => { screen.getByText("ser corretor").click(); });
    await waitFor(() => expect(ativo()).toBe("broker"));

    act(() => { screen.getByText("ser proprietário").click(); });
    await waitFor(() => expect(ativo()).toBe("seller_private"));
  });

  it("a escolha sobrevive à navegação — antes morria com o painel", async () => {
    papeis = ["seller_private", "broker"];
    const { unmount } = montar();
    act(() => { screen.getByText("ser corretor").click(); });
    await waitFor(() => expect(ativo()).toBe("broker"));

    // Sai da página e volta: o perfil escolhido continua valendo.
    unmount();
    montar();
    expect(ativo()).toBe("broker");
  });

  it("recusa perfil que a conta não tem", () => {
    papeis = ["seller_private"];
    montar();
    act(() => { screen.getByText("ser admin").click(); });
    expect(ativo()).toBe("seller_private");
  });

  it("ignora escolha gravada que deixou de valer", () => {
    // A conta perdeu o papel de corretor (vínculo removido). O que ficou no
    // localStorage não pode continuar liberando as ações daquele papel.
    try { localStorage.setItem("ws_active_role", "broker"); } catch { /* ok */ }
    papeis = ["seller_private"];
    montar();
    expect(ativo()).toBe("seller_private");
  });

  it("os atalhos refletem só o perfil ativo, não o conjunto", async () => {
    papeis = ["seller_private", "broker"];
    montar();
    // Atuando como proprietário: isBroker é falso mesmo tendo o papel.
    act(() => { screen.getByText("ser proprietário").click(); });
    await waitFor(() => expect(screen.getByTestId("flags").textContent).toBe("|seller"));
  });
});
