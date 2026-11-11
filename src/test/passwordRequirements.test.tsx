/**
 * A checklist de senha do cadastro.
 *
 * O que interessa aqui não é o visual: é que o usuário consiga ver, enquanto
 * digita, exatamente qual requisito ainda falta. Antes a única sinalização
 * vinha depois do submit ("Senha muito fraca"), sem dizer o que corrigir — e a
 * conta de teste que motivou o ajuste passou com senha trivial.
 */

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import PasswordRequirements from "@/components/PasswordRequirements";
import { PASSWORD_RULES } from "@/lib/passwordPolicy";

const regra = (id: string) => screen.getByTestId(`password-rule-${id}`);
const atendida = (id: string) => regra(id).getAttribute("data-ok") === "true";

describe("PasswordRequirements", () => {
  it("fica oculta enquanto o campo está vazio", () => {
    render(<PasswordRequirements password="" />);
    expect(screen.queryByTestId("password-requirements")).toBeNull();
  });

  it("aparece assim que o usuário digita o primeiro caractere", () => {
    render(<PasswordRequirements password="a" />);
    expect(screen.getByTestId("password-requirements")).toBeInTheDocument();
  });

  it("lista todas as regras da política", () => {
    render(<PasswordRequirements password="a" />);
    for (const r of PASSWORD_RULES) {
      expect(regra(r.id)).toBeInTheDocument();
      expect(screen.getByText(r.label)).toBeInTheDocument();
    }
  });

  it("marca só o que já foi atendido — senha só de minúsculas", () => {
    render(<PasswordRequirements password="senhasenha" />);
    expect(atendida("length")).toBe(true);
    expect(atendida("lowercase")).toBe(true);
    expect(atendida("uppercase")).toBe(false);
    expect(atendida("number")).toBe(false);
    expect(atendida("symbol")).toBe(false);
  });

  it("marca tudo quando a senha cumpre a política", () => {
    render(<PasswordRequirements password="Senha@2026" />);
    for (const r of PASSWORD_RULES) {
      expect(atendida(r.id)).toBe(true);
    }
  });

  it("classifica a senha trivial do teste de mesa como fraca", () => {
    render(<PasswordRequirements password="123456" />);
    expect(screen.getByText("Fraca")).toBeInTheDocument();
  });

  it("sobe para forte quando a senha é válida e longa", () => {
    render(<PasswordRequirements password="Minha@Senha2026" />);
    expect(screen.getByText("Forte")).toBeInTheDocument();
  });

  it("mostra 'Boa' na senha válida porém no tamanho mínimo", () => {
    render(<PasswordRequirements password="Senha@26" />);
    expect(screen.getByText("Boa")).toBeInTheDocument();
  });

  it("respeita show=false mesmo com senha preenchida", () => {
    render(<PasswordRequirements password="Senha@2026" show={false} />);
    expect(screen.queryByTestId("password-requirements")).toBeNull();
  });
});
