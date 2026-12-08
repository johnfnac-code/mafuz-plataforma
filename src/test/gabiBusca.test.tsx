/**
 * Busca da Gabi IA do site: % de combinação, semântica, refinos e a tela.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  lerCriterios, pontuar, ranquear, montarRefinos, entendido, normalizarSemantica, semCidadeDeReferencia, textoSemantico,
  separarLocais, valorCurto, redondo, CRITERIOS_VAZIOS, type Linha, type Criterios,
} from "../../netlify/shared/gabiBusca";

vi.mock("@/lib/dbProperty", () => ({ fetchPropertiesByCodigos: async () => [] }));
import RefinosGabi from "@/components/ai/RefinosGabi";
import ResultadosGabi from "@/components/ai/ResultadosGabi";

let seq = 0;
const imovel = (o: Partial<Linha>): Linha => ({
  id: String(++seq), external_id: String(seq), title: "", property_type: "house", listing_type: "sale", neighborhood: "Vila da Serra",
  city: "Nova Lima", price: 3_000_000, bedrooms: 4, suites: 3, parking_spots: 3, area_total: 400, area_built: 300, amenities: [], condo_name: null, ...o,
});
const crit = (o: Partial<Criterios>): Criterios => ({ ...CRITERIOS_VAZIOS, quer_imoveis: true, ...o });

describe("% de combinação", () => {
  it("bairro pedido manda; o título citando a cidade não conta como bairro", () => {
    const c = crit({ locais: ["Nova Lima", "Vale do Sereno"] });
    const certo = pontuar(imovel({ neighborhood: "Vale do Sereno" }), c, ["nova lima"]);
    const errado = pontuar(imovel({ neighborhood: "Alphaville Lagoa dos Ingleses", title: "Casa em Nova Lima perto do Vale do Sereno" }), c, ["nova lima"]);
    expect(certo.match).toBe(100);
    expect(errado.match).toBe(50);
  });

  it("BH vale como Belo Horizonte", () => {
    const c = crit({ locais: ["BH"] });
    expect(pontuar(imovel({ city: "Belo Horizonte", neighborhood: "Sion" }), c).match).toBe(100);
    expect(pontuar(imovel({ city: "Nova Lima" }), c).match).toBe(0);
    expect(separarLocais(["BH", "Sion"]).cidades).toEqual(["belo horizonte"]);
  });

  it("crédito parcial: um pouco acima do valor e um quarto a menos", () => {
    const c = crit({ preco_max: 4_000_000, quartos_min: 4 });
    const dentro = pontuar(imovel({ price: 3_900_000, bedrooms: 4 }), c).match;
    const acima = pontuar(imovel({ price: 4_400_000, bedrooms: 4 }), c).match;
    const quarto = pontuar(imovel({ price: 3_900_000, bedrooms: 3 }), c).match;
    const longe = pontuar(imovel({ price: 6_000_000, bedrooms: 2 }), c).match;
    expect(dentro).toBe(100);
    expect(acima).toBeGreaterThan(50);
    expect(acima).toBeLessThan(100);
    expect(quarto).toBeLessThan(100);
    expect(longe).toBe(0);
  });

  it("casa aceita sítio pela metade; diferenciais contam", () => {
    const c = crit({ tipos: ["house"], desejos: ["piscina"] });
    expect(pontuar(imovel({ property_type: "rural", amenities: ["Piscina"] }), c).match).toBe(70);
    expect(pontuar(imovel({ property_type: "house", amenities: [] }), c).match).toBe(60);
  });

  it("sem critério nenhum não inventa porcentagem", () => {
    expect(pontuar(imovel({}), crit({})).match).toBe(0);
  });

  it("ranquear filtra a finalidade e devolve só os 5 melhores", () => {
    const lista = [
      ...Array.from({ length: 8 }, (_, i) => imovel({ price: 2_000_000 + i * 100_000 })),
      imovel({ listing_type: "rent", price: 15_000 }),
    ];
    const r = ranquear(lista, crit({ finalidade: "venda", preco_max: 2_500_000 }), 5);
    expect(r).toHaveLength(5);
    expect(r.every((a) => a.l.listing_type === "sale")).toBe(true);
    expect(r[0].match).toBe(100);
  });

  it("semântica desempata e decide quando o pedido é só descrição", () => {
    const a = imovel({ title: "Casa moderna" });
    const b = imovel({ title: "Sítio com pomar" });
    const sem = normalizarSemantica(new Map([[a.id, 0.40], [b.id, 0.60]]));
    expect(sem.get(b.id)).toBe(1);
    expect(sem.get(a.id)).toBeCloseTo(0);
    const r = ranquear([a, b], crit({ termos_livres: "cara de fazenda" }), 2, sem);
    expect(r[0].l.id).toBe(b.id);
    expect(r[0].match).toBe(100);
  });
});

describe("leitura do pedido", () => {
  it("valor alto sem dizer comprar vira compra; 'tanto faz' não é local", () => {
    const c = lerCriterios({ quer_imoveis: true, preco_max: 5_000_000, locais: ["Tanto faz", "Sion"], desejos: ["Piscina", "jacuzzi"], termos_livres: "  pé-direito   alto " });
    expect(c.finalidade).toBe("venda");
    expect(c.locais).toEqual(["Sion"]);
    expect(c.desejos).toEqual(["piscina"]);
    expect(c.termos_livres).toBe("pé-direito alto");
  });

  it("'perto de BH' sai do vetor da busca; 'perto da lagoa' fica", () => {
    expect(semCidadeDeReferencia("cara de fazenda, bastante verde, perto de BH")).toBe("cara de fazenda, bastante verde");
    expect(semCidadeDeReferencia("a 30 minutos de Belo Horizonte, com lago")).toBe("com lago");
    expect(semCidadeDeReferencia("perto da Lagoa dos Ingleses")).toBe("perto da Lagoa dos Ingleses");
    expect(textoSemantico(crit({ tipos: ["house"], termos_livres: "cara de fazenda, perto de BH" }), [])).toBe("casa cara de fazenda");
    expect(textoSemantico(crit({}), ["oi", "quero casa no Sion"])).toBe("oi. quero casa no Sion");
  });

  it("o que a Gabi entendeu vira etiquetas", () => {
    expect(entendido(crit({ finalidade: "venda", tipos: ["house"], locais: ["Alphaville"], preco_max: 5_000_000, suites_min: 4, desejos: ["piscina"] })))
      .toEqual(["Compra", "Casa", "Alphaville", "Até R$ 5 mi", "4+ suítes", "Piscina"]);
  });

  it("valores redondos de mercado", () => {
    expect(valorCurto(2_500_000)).toBe("R$ 2,5 mi");
    expect(valorCurto(15_000)).toBe("R$ 15 mil");
    expect(redondo(2_340_000)).toBe(2_500_000);
  });
});

describe("refinos", () => {
  const carteira = [
    imovel({ neighborhood: "Vila da Serra", price: 1_500_000 }), imovel({ neighborhood: "Vila da Serra", price: 2_500_000 }),
    imovel({ neighborhood: "Belvedere", city: "Belo Horizonte", price: 4_000_000, amenities: ["Piscina"] }),
    imovel({ neighborhood: "Sion", city: "Belo Horizonte", price: 6_000_000, amenities: ["Piscina"] }),
    imovel({ neighborhood: "Sion", city: "Belo Horizonte", price: 9_000_000, property_type: "apartment" }),
    imovel({ listing_type: "rent", price: 20_000 }),
  ];

  it("pedido vago: finalidade, região e valor, com opções que existem", () => {
    const r = montarRefinos(crit({}), carteira);
    expect(r.map((x) => x.id)).toEqual(["finalidade", "regiao", "valor"]);
    expect(r[1].opcoes.map((o) => o.rotulo)).toContain("Vila da Serra");
    expect(r[1].opcoes.at(-1)?.mensagem).toBe("Tanto faz a região");
    expect(r[2].opcoes[0].rotulo).toMatch(/^Até R\$/);
  });

  it("só a cidade dita: oferece bairros daquela cidade", () => {
    const r = montarRefinos(crit({ finalidade: "venda", locais: ["BH"] }), carteira);
    const regiao = r.find((x) => x.id === "regiao");
    expect(regiao?.opcoes.map((o) => o.rotulo)).toEqual(expect.arrayContaining(["Sion", "Belvedere"]));
    expect(regiao?.opcoes.map((o) => o.rotulo)).not.toContain("Vila da Serra");
  });

  it("quem já pediu suítes não ouve a pergunta de quartos; no máximo 3", () => {
    const r = montarRefinos(crit({ finalidade: "venda", locais: ["Sion"], preco_max: 5_000_000, suites_min: 3 }), carteira);
    expect(r.length).toBeLessThanOrEqual(3);
    expect(r.some((x) => x.id === "quartos")).toBe(false);
    expect(r.every((x) => x.opcoes.length >= 2)).toBe(true);
  });
});

describe("tela", () => {
  const REFINOS = [
    { id: "regiao", pergunta: "Qual região?", opcoes: [{ rotulo: "Sion", mensagem: "Prefiro no Sion" }, { rotulo: "Tanto faz", mensagem: "Tanto faz a região" }] },
    { id: "desejos", pergunta: "Diferencial?", opcoes: [{ rotulo: "Piscina", mensagem: "Com piscina" }, { rotulo: "Vista", mensagem: "Com vista" }] },
  ];

  it("refino fecha por padrão e não envia a cada clique", () => {
    const escolher = vi.fn();
    render(<RefinosGabi refinos={REFINOS} onEscolher={escolher} pausa={0} />);
    expect(screen.queryByRole("button", { name: "Sion" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Refinar a busca/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sion" }));
    expect(escolher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Aplicar/ }));
    expect(escolher).toHaveBeenCalledWith("Prefiro no Sion");
  });

  it("diferenciais aceitam várias opções e tudo respondido envia sozinho", () => {
    vi.useFakeTimers();
    const escolher = vi.fn();
    render(<RefinosGabi refinos={REFINOS} onEscolher={escolher} aberto pausa={500} />);
    fireEvent.click(screen.getByRole("button", { name: "Sion" }));
    fireEvent.click(screen.getByRole("button", { name: "Piscina" }));
    fireEvent.click(screen.getByRole("button", { name: "Vista" }));
    expect(escolher).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(600); });
    expect(escolher).toHaveBeenCalledTimes(1);
    expect(escolher).toHaveBeenCalledWith("Prefiro no Sion. Com piscina e com vista");
    vi.useRealTimers();
  });

  it("resultados mostram o % e o que a Gabi entendeu", () => {
    render(
      <MemoryRouter>
        <ResultadosGabi imoveis={[{ codigo: "17045", bairro: "Alphaville", cidade: "Nova Lima", preco: "R$ 6.800.000", match: 96 }]} entendido={["Casa", "Alphaville"]} />
      </MemoryRouter>,
    );
    expect(screen.getByText("96%")).toBeInTheDocument();
    expect(screen.getByText("Entendi")).toBeInTheDocument();
    expect(screen.getByLabelText("96% de combinação")).toBeInTheDocument();
  });
});
