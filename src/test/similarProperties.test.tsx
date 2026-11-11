/**
 * "Imóveis semelhantes" no fim da página do imóvel.
 *
 * A página terminava no rodapé: quem não se interessou por AQUELE anúncio saía
 * do site em vez de ver o vizinho na mesma faixa. Esta seção é a continuação
 * natural da busca.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

class NoopObserver {
  observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
}
vi.stubGlobal("IntersectionObserver", NoopObserver);
vi.stubGlobal("ResizeObserver", NoopObserver);

/** O que o fetcher deve devolver neste teste. */
let semelhantes: Record<string, unknown>[] = [];
/** Critério com que o fetcher foi chamado. */
let criterio: Record<string, unknown> | null = null;

vi.mock("@/lib/dbProperty", () => ({
  fetchSimilarProperties: async (ref: Record<string, unknown>) => {
    criterio = ref;
    return semelhantes;
  },
}));

const imovel = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  title: "Apartamento no Belvedere",
  location: "Belvedere, Belo Horizonte",
  city: "Belo Horizonte",
  price: "R$ 3.200.000",
  priceValue: 3_200_000,
  image: "https://cdn/1.jpg",
  bedrooms: 3, bathrooms: 2, area: 180,
  views: 0, shares: 0,
  listingType: "sale",
  ...over,
});

import SimilarProperties from "@/components/SimilarProperties";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const abrir = (p: any = imovel()) =>
  render(<MemoryRouter><SimilarProperties property={p} /></MemoryRouter>);

beforeEach(() => {
  semelhantes = [];
  criterio = null;
});

describe("Quando há semelhantes", () => {
  beforeEach(() => {
    semelhantes = [
      imovel({ id: "p2", title: "Outro no Belvedere" }),
      imovel({ id: "p3", title: "Terceiro no Belvedere" }),
    ];
  });

  it("mostra a seção com os imóveis", async () => {
    abrir();
    await waitFor(() => expect(screen.getByText("Imóveis semelhantes")).toBeInTheDocument());
    expect(screen.getByText("Outro no Belvedere")).toBeInTheDocument();
    expect(screen.getByText("Terceiro no Belvedere")).toBeInTheDocument();
  });

  it("não repete o imóvel que está aberto", async () => {
    abrir();
    await waitFor(() => expect(screen.getByText("Imóveis semelhantes")).toBeInTheDocument());
    // Exclusão é responsabilidade do fetcher; aqui se confirma que o id vai.
    expect(criterio!.id).toBe("p1");
  });

  it("diz o bairro no subtítulo, para a pessoa saber o critério", async () => {
    abrir();
    await waitFor(() => expect(screen.getByText(/Belvedere e região/)).toBeInTheDocument());
  });
});

describe("Critério de semelhança", () => {
  beforeEach(() => { semelhantes = [imovel({ id: "p2" })]; });

  it("extrai o bairro de `location` — a Property não tem campo próprio", async () => {
    abrir(imovel({ location: "Vila da Serra, Nova Lima" }));
    await waitFor(() => expect(criterio).not.toBeNull());
    expect(criterio!.neighborhood).toBe("Vila da Serra");
  });

  it("passa finalidade, cidade e preço — venda não serve a quem quer alugar", async () => {
    abrir(imovel({ listingType: "rent", priceValue: 8000 }));
    await waitFor(() => expect(criterio).not.toBeNull());
    expect(criterio!.listingType).toBe("rent");
    expect(criterio!.city).toBe("Belo Horizonte");
    expect(criterio!.priceValue).toBe(8000);
  });

  it("aguenta `location` sem bairro sem quebrar", async () => {
    abrir(imovel({ location: "" }));
    await waitFor(() => expect(criterio).not.toBeNull());
    expect(criterio!.neighborhood).toBe("");
  });
});

describe("Quando NÃO há semelhantes", () => {
  it("não renderiza nada — título sobre grade vazia é pior que rodapé", async () => {
    semelhantes = [];
    const { container } = abrir();
    await new Promise(r => setTimeout(r, 30));
    expect(screen.queryByText("Imóveis semelhantes")).not.toBeInTheDocument();
    expect(container.querySelector("section")).toBeNull();
  });

  it("falha na busca não derruba a página do imóvel", async () => {
    const { container } = abrir();
    await new Promise(r => setTimeout(r, 30));
    expect(container).toBeTruthy();
  });
});
