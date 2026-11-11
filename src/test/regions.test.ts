import { describe, it, expect } from "vitest";
import {
  ALL_REGIONS,
  FEATURED_REGIONS,
  OTHER_REGION,
  addRegion,
  availableRegions,
  normalizeCustomRegion,
  regionLabel,
} from "@/lib/regions";

describe("ALL_REGIONS", () => {
  it("não tem duplicata (case-insensitive)", () => {
    const chaves = ALL_REGIONS.map((r) => r.toLocaleLowerCase("pt-BR"));
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it("inclui todos os chips destacados", () => {
    for (const chip of FEATURED_REGIONS) {
      expect(ALL_REGIONS).toContain(chip);
    }
  });

  it("não expõe o marcador de escape como se fosse região", () => {
    expect(ALL_REGIONS).not.toContain(OTHER_REGION);
    expect(ALL_REGIONS).not.toContain("Outra");
  });

  it("puxa regiões do catálogo que não estão nos chips", () => {
    // O ponto do ajuste: "Outro" abre mais do que os 16 chips.
    expect(ALL_REGIONS.length).toBeGreaterThan(FEATURED_REGIONS.length);
    expect(ALL_REGIONS).toContain("Vale dos Cristais");
  });

  it("vem ordenada em pt-BR", () => {
    const ordenada = [...ALL_REGIONS].sort((a, b) => a.localeCompare(b, "pt-BR"));
    expect(ALL_REGIONS).toEqual(ordenada);
  });
});

describe("regionLabel", () => {
  it("anexa a cidade quando conhecida", () => {
    expect(regionLabel("Vila da Serra")).toBe("Vila da Serra (Nova Lima)");
  });

  it("devolve o nome puro quando a cidade é desconhecida", () => {
    expect(regionLabel("Bairro Inventado")).toBe("Bairro Inventado");
  });
});

describe("availableRegions", () => {
  it("esconde o que já foi escolhido", () => {
    const disponiveis = availableRegions(["Savassi"]);
    expect(disponiveis).not.toContain("Savassi");
    expect(disponiveis).toContain("Lourdes");
  });

  it("compara sem diferenciar caixa", () => {
    expect(availableRegions(["savassi"])).not.toContain("Savassi");
  });
});

describe("normalizeCustomRegion", () => {
  it("limpa espaços redundantes", () => {
    expect(normalizeCustomRegion("  Cidade   Jardim ")).toBe("Cidade Jardim");
  });

  it("rejeita entrada curta demais para ser bairro", () => {
    expect(normalizeCustomRegion("")).toBeNull();
    expect(normalizeCustomRegion(" a ")).toBeNull();
  });

  it("rejeita digitar literalmente o marcador de escape", () => {
    expect(normalizeCustomRegion("Outro")).toBeNull();
    expect(normalizeCustomRegion("outro")).toBeNull();
  });

  it("corta texto exagerado", () => {
    expect(normalizeCustomRegion("x".repeat(200))).toHaveLength(60);
  });
});

describe("addRegion", () => {
  const MAX = 3;

  it("adiciona respeitando o limite", () => {
    expect(addRegion([], "Savassi", MAX)).toEqual(["Savassi"]);
    expect(addRegion(["A", "B", "C"], "Savassi", MAX)).toEqual(["A", "B", "C"]);
  });

  it("ignora repetição, inclusive digitada com outra caixa", () => {
    expect(addRegion(["Savassi"], "savassi", MAX)).toEqual(["Savassi"]);
    expect(addRegion(["Savassi"], " SAVASSI ", MAX)).toEqual(["Savassi"]);
  });

  it("ignora string vazia", () => {
    expect(addRegion(["Savassi"], "   ", MAX)).toEqual(["Savassi"]);
  });

  it("preserva a ordem de escolha", () => {
    let sel: string[] = [];
    sel = addRegion(sel, "Sion", MAX);
    sel = addRegion(sel, "Lourdes", MAX);
    expect(sel).toEqual(["Sion", "Lourdes"]);
  });
});
