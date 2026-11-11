/**
 * Dois defeitos apontados no teste da calculadora:
 *
 *  1. a área era só um slider de 20 a 1500 m². Acima disso o cursor encostava
 *     no fim e ficava lá — e o recado que isso dava era o pior: que a
 *     calculadora não avalia imóvel grande. Avalia: a conta é preço/m² × área.
 *  2. faltavam Lote/Terreno e Loja na lista de tipos.
 *
 * Os dois se cruzam: lote é justamente o tipo cuja área não cabe em 1500.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/components/Navbar", () => ({ default: () => null }));
vi.mock("@/lib/dbProperty", () => ({ fetchAreaBaseline: async () => null }));
vi.mock("@/lib/cep", () => ({
  lookupCep: async () => null,
  maskCep: (v: string) => v,
  onlyDigits: (v: string) => v.replace(/\D/g, ""),
}));

import CalculatorPage from "@/pages/CalculatorPage";
import { valuateProperty } from "@/lib/propertyValuation";

const abrir = () => render(<MemoryRouter><CalculatorPage /></MemoryRouter>);

const campoArea = () => screen.getByLabelText(/Área \(m²\)/i) as HTMLInputElement;

/** Vai do passo "Tipo & Local" para "Dimensões". */
const irParaDimensoes = async () => {
  fireEvent.change(screen.getByPlaceholderText(/Belo Horizonte/i), { target: { value: "Belo Horizonte" } });
  fireEvent.change(screen.getByPlaceholderText(/Vila da Serra/i), { target: { value: "Belvedere" } });
  fireEvent.click(screen.getByRole("button", { name: /Continuar/i }));
  await waitFor(() => expect(campoArea()).toBeInTheDocument());
};

describe("Tipos de imóvel da calculadora", () => {
  it("oferece Lote/Terreno e Loja", () => {
    abrir();
    expect(screen.getByRole("button", { name: /Lote\/Terreno/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Loja$/i })).toBeInTheDocument();
  });

  it("mantém os tipos que já existiam", () => {
    abrir();
    for (const t of [/Apartamento/, /Casa/, /Cobertura/, /Comercial/]) {
      expect(screen.getByRole("button", { name: t })).toBeInTheDocument();
    }
  });

  it("lote não pede cômodos — e não é avaliado com quartos que não existem", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /Lote\/Terreno/i }));
    await irParaDimensoes();
    fireEvent.click(screen.getByRole("button", { name: /Continuar/i }));

    await waitFor(() =>
      expect(screen.getByText(/não há cômodos nem vagas a\s+informar/i)).toBeInTheDocument(),
    );
    expect(screen.queryByText("Quartos")).not.toBeInTheDocument();
    expect(screen.queryByText("Suítes")).not.toBeInTheDocument();
  });
});

describe("Área", () => {
  beforeEach(() => abrir());

  it("é digitável — não só arrastável", async () => {
    await irParaDimensoes();
    fireEvent.change(campoArea(), { target: { value: "3200" } });
    expect(campoArea().value).toBe("3200");
  });

  it("aceita área acima do antigo teto de 1500 e deixa avançar", async () => {
    await irParaDimensoes();
    fireEvent.change(campoArea(), { target: { value: "4800" } });
    expect(screen.getByRole("button", { name: /Continuar/i })).not.toBeDisabled();
  });

  it("expande a régua para caber o que foi digitado", async () => {
    await irParaDimensoes();
    // Régua de apartamento: 1.000 m².
    expect(screen.getByText("1.000 m²")).toBeInTheDocument();

    fireEvent.change(campoArea(), { target: { value: "3200" } });
    await waitFor(() => expect(screen.getByText("5.000 m²")).toBeInTheDocument());
  });

  it("lote abre já com régua de outra ordem de grandeza", async () => {
    fireEvent.click(screen.getByRole("button", { name: /Lote\/Terreno/i }));
    await irParaDimensoes();
    expect(screen.getByText("10.000 m²")).toBeInTheDocument();
  });

  it("descarta o que não é número e corta o exagero", async () => {
    await irParaDimensoes();
    fireEvent.change(campoArea(), { target: { value: "12a3b" } });
    expect(campoArea().value).toBe("123");

    fireEvent.change(campoArea(), { target: { value: "9".repeat(20) } });
    expect(campoArea().value).toHaveLength(6);
  });

  it("campo vazio trava o avanço em vez de calcular com nada", async () => {
    await irParaDimensoes();
    fireEvent.change(campoArea(), { target: { value: "" } });
    expect(screen.getByRole("button", { name: /Continuar/i })).toBeDisabled();
  });

  it("sair do campo vazio devolve um valor utilizável", async () => {
    await irParaDimensoes();
    fireEvent.change(campoArea(), { target: { value: "" } });
    fireEvent.blur(campoArea());
    expect(Number(campoArea().value)).toBeGreaterThan(0);
  });
});

describe("Motor de avaliação com os tipos novos", () => {
  const base = {
    neighborhood: "Belvedere", city: "Belo Horizonte", area: 200,
    bedrooms: 0, suites: 0, bathrooms: 0, parking: 0,
  };

  it("avalia área grande — não havia teto no cálculo, só no controle", () => {
    const grande = valuateProperty({ ...base, propertyType: "land", area: 5000 });
    const pequeno = valuateProperty({ ...base, propertyType: "land", area: 500 });
    expect(grande.mid).toBeGreaterThan(pequeno.mid);
    expect(Number.isFinite(grande.mid)).toBe(true);
    expect(grande.mid).toBe(grande.pricePerM2 * 5000);
  });

  it("loja tem ajuste próprio, entre residencial e sala comercial", () => {
    const loja = valuateProperty({ ...base, propertyType: "store" });
    const comercial = valuateProperty({ ...base, propertyType: "commercial" });
    const apto = valuateProperty({ ...base, propertyType: "apartment" });

    expect(loja.pricePerM2).toBeGreaterThan(comercial.pricePerM2);
    expect(loja.pricePerM2).toBeLessThan(apto.pricePerM2);
  });

  it("lote vale menos por m² que o construído do mesmo bairro", () => {
    const lote = valuateProperty({ ...base, propertyType: "land" });
    const apto = valuateProperty({ ...base, propertyType: "apartment" });
    expect(lote.pricePerM2).toBeLessThan(apto.pricePerM2);
  });
});
