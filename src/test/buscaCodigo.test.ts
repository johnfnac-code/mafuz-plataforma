import { describe, expect, it } from "vitest";
import { codigoDaBusca, limparBusca, filtroBuscaImoveis, combinaCodigo } from "@/lib/buscaCodigo";

describe("busca por código", () => {
  it("reconhece as formas comuns", () => {
    expect(codigoDaBusca("4521")).toBe("4521");
    expect(codigoDaBusca("cód 4521")).toBe("4521");
    expect(codigoDaBusca("Código: 4521")).toBe("4521");
    expect(codigoDaBusca("#4521")).toBe("4521");
    expect(codigoDaBusca("ref 4521")).toBe("4521");
    expect(codigoDaBusca("ap-4521")).toBe("AP-4521");
  });
  it("não confunde texto com código", () => {
    expect(codigoDaBusca("Vila da Serra")).toBeNull();
    expect(codigoDaBusca("3 quartos")).toBeNull();
    expect(codigoDaBusca("")).toBeNull();
  });
  it("limpa caracteres que quebram o filtro", () => {
    expect(limparBusca("a,b),id.eq.(x")).toBe("a b id.eq. x");
    expect(limparBusca("100%")).toBe("100");
  });
  it("monta o filtro de código exato", () => {
    expect(filtroBuscaImoveis("cód 4521", ["title"])).toBe("external_id.eq.4521");
    expect(filtroBuscaImoveis("AP-4521", ["title"])).toBe("external_id.eq.AP-4521,external_id.eq.4521");
    expect(filtroBuscaImoveis("Belvedere", ["title", "neighborhood"])).toBe("title.ilike.%Belvedere%,neighborhood.ilike.%Belvedere%,external_id.ilike.%Belvedere%");
    expect(filtroBuscaImoveis(" , ", ["title"])).toBeNull();
  });
  it("compara código em listas carregadas", () => {
    expect(combinaCodigo("#4521", "4521")).toBe(true);
    expect(combinaCodigo("4521", "4522")).toBe(false);
  });
});
