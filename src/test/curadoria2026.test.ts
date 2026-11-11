import { describe, expect, it } from "vitest";
import { codigoParaSelecao, linkSelecao, linkWhatsApp, mensagemSelecao } from "@/lib/selecaoCliente";
import { etapasSemelhantes, precisaSemelhantes } from "@/lib/buscaSemelhante";
import { MAFUZ_UNITS } from "@/lib/brand";
import { INSTITUTIONAL_DOCS } from "@/data/institutional";

describe("seleção do corretor para o cliente", () => {
  it("usa o código do Imoview e cai no id quando não há código", () => {
    expect(codigoParaSelecao({ id: "abc-123", code: "4521" })).toBe("4521");
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    expect(codigoParaSelecao({ id, code: id.slice(0, 8) })).toBe(id);
  });
  it("monta o link de /selecao com nome limpo", () => {
    const l = linkSelecao("https://mafuz.site/", [{ id: "a", code: "1" }, { id: "b", code: "2" }, { id: "c", code: "1" }], { nome: "Ana <b>" });
    expect(l).toBe("https://mafuz.site/selecao?c=1%2C2&n=Ana+b");
  });
  it("mensagem e WhatsApp", () => {
    expect(mensagemSelecao("L", "Ana Paula", 3)).toContain("Ana!");
    expect(linkWhatsApp("oi", "(31) 99999-0000")).toBe("https://wa.me/5531999990000?text=oi");
    expect(linkWhatsApp("oi")).toBe("https://wa.me/?text=oi");
  });
});

describe("semelhantes ao que o visitante buscou", () => {
  it("afrouxa em etapas sem mudar a finalidade", () => {
    const e = etapasSemelhantes({ purpose: "sale", neighborhood: "Belvedere", minPrice: 1000000, maxPrice: 2000000, minBedrooms: 4 });
    expect(e).toHaveLength(3);
    expect(e[0].filtros).toMatchObject({ neighborhood: "Belvedere", minPrice: 800000, maxPrice: 2400000, minBedrooms: 3, purpose: "sale" });
    expect(e.every((x) => x.filtros.purpose === "sale")).toBe(true);
  });
  it("só sugere quando houve filtro e voltou pouco", () => {
    expect(precisaSemelhantes(0, {})).toBe(false);
    expect(precisaSemelhantes(2, { neighborhood: "Sion" })).toBe(true);
    expect(precisaSemelhantes(10, { neighborhood: "Sion" })).toBe(false);
  });
});

describe("endereço da sede", () => {
  it("Torre B em todos os lugares", () => {
    expect(MAFUZ_UNITS[0].address).toBe("R. Min. Orozimbo Nonato, 102, Sala 1101, Torre B");
    expect(JSON.stringify(INSTITUTIONAL_DOCS)).toContain("Sala 1101, Torre B");
  });
});
