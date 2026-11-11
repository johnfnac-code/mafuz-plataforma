import { describe, it, expect, beforeEach } from "vitest";
import { pageWindow } from "@/components/PaginationBar";
import {
  buildListingPrefill, saveListingPrefill, readListingPrefill,
  clearListingPrefill, hasPrefillContent,
} from "@/lib/listingPrefill";
import type { ValuationInput, ValuationResult } from "@/lib/propertyValuation";

const input = (over: Partial<ValuationInput> = {}): ValuationInput => ({
  propertyType: "apartment",
  neighborhood: "Vila da Serra",
  city: "Nova Lima",
  state: "MG",
  cep: "34006-055",
  street: "Alameda Oscar Niemeyer",
  number: "132",
  area: 220,
  bedrooms: 4,
  suites: 2,
  bathrooms: 3,
  parking: 2,
  ...over,
});

const valuation = (mid: number): ValuationResult => ({
  min: mid * 0.9, mid, max: mid * 1.1,
  pricePerM2: 18000, baseline: 18000,
  comparables: [], confidence: "high", rationale: [],
});

describe("pageWindow", () => {
  it("lista tudo enquanto cabe na barra", () => {
    expect(pageWindow(0, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(pageWindow(3, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("mantém primeira, última e atual visíveis em catálogos longos", () => {
    for (const current of [0, 1, 5, 56, 112, 113]) {
      const slots = pageWindow(current, 114);
      expect(slots).toContain(0);
      expect(slots).toContain(113);
      expect(slots).toContain(current);
      // nunca estoura a largura da barra
      expect(slots.length).toBeLessThanOrEqual(7);
    }
  });

  it("põe reticências só onde há buraco", () => {
    expect(pageWindow(0, 114)).toEqual([0, 1, 2, 3, "gap", 113]);
    expect(pageWindow(56, 114)).toEqual([0, "gap", 55, 56, 57, "gap", 113]);
    expect(pageWindow(113, 114)).toEqual([0, "gap", 110, 111, 112, 113]);
  });
});

describe("buildListingPrefill", () => {
  it("mapeia a avaliação para os campos do formulário de anúncio", () => {
    const p = buildListingPrefill(input(), ["piscina", "churrasqueira"], valuation(4_690_000));
    expect(p).toMatchObject({
      cep: "34006-055",
      address: "Alameda Oscar Niemeyer",
      number: "132",
      city: "Nova Lima",
      neighborhood: "Vila da Serra",
      propertyType: "Apartamento",
      area: "220",
      bedrooms: "4",
      suites: "2",
      bathrooms: "3",
      parking: "2",
      estimatedPrice: 4_690_000,
      amenities: ["piscina", "churrasqueira"],
    });
    expect(p.price).toContain("4.690.000");
  });

  it("clampa números acima do último <option> do select", () => {
    const p = buildListingPrefill(input({ bedrooms: 8, suites: 7, bathrooms: 9, parking: 6 }), [], null);
    expect(p).toMatchObject({ bedrooms: "6+", suites: "6+", bathrooms: "6+", parking: "5+" });
  });

  it("deixa em branco o que o select não representa", () => {
    // "Comercial" na calculadora é guarda-chuva: o tipo exato é escolha do usuário.
    expect(buildListingPrefill(input({ propertyType: "commercial" }), [], null).propertyType).toBe("");
    // bedrooms/bathrooms começam em 1 no formulário
    expect(buildListingPrefill(input({ bedrooms: 0, bathrooms: 0 }), [], null)).toMatchObject({
      bedrooms: "", bathrooms: "",
    });
    // sem estimativa, nenhum preço é sugerido
    expect(buildListingPrefill(input(), [], null).price).toBe("");
  });
});

describe("rascunho em sessionStorage", () => {
  beforeEach(() => clearListingPrefill());

  it("sobrevive à ida ao login e volta igual", () => {
    const p = buildListingPrefill(input(), ["piscina"], valuation(1_000_000));
    saveListingPrefill(p);
    expect(readListingPrefill()).toMatchObject({ neighborhood: "Vila da Serra", amenities: ["piscina"] });
  });

  it("expira rascunho velho em vez de aplicá-lo num anúncio novo", () => {
    sessionStorage.setItem(
      "ws:listing-prefill",
      JSON.stringify({ city: "Nova Lima", savedAt: Date.now() - 3 * 60 * 60 * 1000 })
    );
    expect(readListingPrefill()).toBeNull();
  });

  it("ignora rascunho sem conteúdo aproveitável", () => {
    expect(hasPrefillContent(null)).toBe(false);
    expect(hasPrefillContent({ amenities: [] })).toBe(false);
    expect(hasPrefillContent({ neighborhood: "Belvedere" })).toBe(true);
  });
});
