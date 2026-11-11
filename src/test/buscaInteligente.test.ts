import { describe, expect, it } from "vitest";
import { interpretarBusca } from "@/components/home/AdvancedSearch";

describe("Busca inteligente da home", () => {
  it("entende tipo, quartos, preço e região numa frase", () => {
    const r = interpretarBusca("casa 4 quartos no Alphaville até 5 milhões");
    expect(r.type).toBe("house");
    expect(r.bedrooms).toBe(4);
    expect(r.priceRange?.[1]).toBe(5_000_000);
    expect(r.regiao).toBe("alphaville");
  });

  it("entende aluguel, área e bairro", () => {
    const r = interpretarBusca("apartamento para alugar 150 m2 Vila da Serra até 12 mil");
    expect(r.purpose).toBe("rent");
    expect(r.type).toBe("apartment");
    expect(r.areaRange?.[0]).toBe(150);
    expect(r.priceRange?.[1]).toBe(12_000);
    expect(r.regiao).toBe("vila da serra");
  });

  it("cobertura tem prioridade sobre apartamento", () => {
    expect(interpretarBusca("cobertura em Lourdes").type).toBe("penthouse");
  });
});
