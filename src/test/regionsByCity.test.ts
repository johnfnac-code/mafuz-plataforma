/**
 * Regiões preferidas × cidade do comprador.
 *
 * Os chips eram uma lista fixa mostrada a todo mundo: quem informava "Rio de
 * Janeiro" no passo anterior continuava vendo Belvedere, Savassi e Mangabeiras
 * como sugestão de bairro. Além de inútil, ensina que o sistema não leu a
 * cidade que a pessoa acabou de escolher — e uma região de outro estado
 * gravada em `preferred_neighborhoods` estraga a recomendação por região daí
 * em diante.
 */

import { describe, expect, it } from "vitest";
import {
  FEATURED_REGIONS,
  FEATURED_REGION_PLACES,
  featuredRegionsFor,
} from "@/lib/regions";

const nomes = (city?: string | null, uf?: string | null) =>
  featuredRegionsFor(city, uf).map(r => r.name);

describe("featuredRegionsFor", () => {
  it("Rio de Janeiro não recebe bairro de BH — o caso relatado", () => {
    const r = nomes("Rio de Janeiro", "RJ");
    expect(r).toEqual(expect.arrayContaining(["Leblon", "Ipanema", "Barra da Tijuca"]));
    for (const bh of ["Belvedere", "Savassi", "Mangabeiras", "Lourdes", "Sion"]) {
      expect(r).not.toContain(bh);
    }
  });

  it("São Paulo recebe só os de São Paulo", () => {
    expect(nomes("São Paulo", "SP").sort()).toEqual(["Itaim Bibi", "Jardins"]);
  });

  it("BH vê os de BH primeiro e os do estado depois", () => {
    const r = nomes("Belo Horizonte", "MG");
    expect(r[0]).toBe("Belvedere");
    // Nova Lima é mesma UF: entra, mas depois de todos os de BH.
    const primeiroNovaLima = r.indexOf("Vila da Serra");
    const ultimoBH = r.indexOf("Mangabeiras");
    expect(primeiroNovaLima).toBeGreaterThan(ultimoBH);
  });

  it("Nova Lima vê os de Nova Lima primeiro — a praça vizinha não some", () => {
    const r = nomes("Nova Lima", "MG");
    expect(r.slice(0, 3)).toEqual(expect.arrayContaining(["Vila da Serra", "Vale do Sereno", "Alphaville"]));
    expect(r).toContain("Belvedere");
  });

  it("ignora acento e caixa na comparação de cidade", () => {
    expect(nomes("são paulo", "SP").sort()).toEqual(["Itaim Bibi", "Jardins"]);
    expect(nomes("SAO PAULO", "SP").sort()).toEqual(["Itaim Bibi", "Jardins"]);
  });

  it("cidade fora das praças não recebe sugestão nenhuma", () => {
    // Melhor nenhum chip do que sugerir bairro de outro estado como "preferido".
    expect(nomes("Manaus", "AM")).toEqual([]);
    expect(nomes("Curitiba", "PR")).toEqual([]);
  });

  it("sem cidade informada devolve tudo — é o melhor palpite", () => {
    expect(nomes("", "")).toHaveLength(FEATURED_REGION_PLACES.length);
    expect(nomes(null, null)).toHaveLength(FEATURED_REGION_PLACES.length);
  });

  it("só a UF já filtra por estado", () => {
    expect(nomes("", "RJ").sort()).toEqual(["Barra da Tijuca", "Ipanema", "Leblon"]);
  });
});

describe("FEATURED_REGION_PLACES", () => {
  it("toda região tem cidade e UF — é o que permite o filtro", () => {
    for (const r of FEATURED_REGION_PLACES) {
      expect(r.name.trim()).not.toBe("");
      expect(r.city.trim()).not.toBe("");
      expect(r.uf).toMatch(/^[A-Z]{2}$/);
    }
  });

  it("mantém a lista de nomes que o restante do sistema consome", () => {
    expect(FEATURED_REGIONS).toHaveLength(FEATURED_REGION_PLACES.length);
    expect(FEATURED_REGIONS).toContain("Belvedere");
    expect(FEATURED_REGIONS).toContain("Leblon");
  });

  it("não repete região", () => {
    const chaves = FEATURED_REGION_PLACES.map(r => `${r.name}|${r.city}`);
    expect(new Set(chaves).size).toBe(chaves.length);
  });
});
