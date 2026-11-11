import { describe, it, expect } from "vitest";
import {
  cityKey,
  cityLabel,
  findCity,
  isKnownCity,
  isPlaceholderCity,
  isUF,
  loadCities,
  locationAffinity,
  searchCities,
  UFS,
  type City,
} from "@/lib/cities";

/** Amostra estável para os testes puros de busca. */
const AMOSTRA: City[] = [
  { name: "Belo Horizonte", uf: "MG" },
  { name: "Belo Oriente", uf: "MG" },
  { name: "Monte Belo", uf: "MG" },
  { name: "Nova Lima", uf: "MG" },
  { name: "São João del Rei", uf: "MG" },
  { name: "São Paulo", uf: "SP" },
  { name: "Rio de Janeiro", uf: "RJ" },
  { name: "Bom Jesus", uf: "PB" },
  { name: "Bom Jesus", uf: "RS" },
  { name: "Vitória", uf: "ES" },
];

describe("cityKey", () => {
  it("ignora acento, caixa e espaço extra", () => {
    expect(cityKey("São Paulo")).toBe("sao paulo");
    expect(cityKey("  VITÓRIA  ")).toBe("vitoria");
    expect(cityKey("Belo   Horizonte")).toBe("belo horizonte");
  });

  it("é idempotente", () => {
    expect(cityKey(cityKey("Açucena"))).toBe(cityKey("Açucena"));
  });
});

describe("isPlaceholderCity", () => {
  it("reconhece o lixo que o select antigo gravava", () => {
    // Era isto que ia parar em profiles.city quando a pessoa não era de BH.
    expect(isPlaceholderCity("Outra")).toBe(true);
    expect(isPlaceholderCity("outro")).toBe(true);
    expect(isPlaceholderCity("")).toBe(true);
  });

  it("não confunde cidade de verdade com placeholder", () => {
    expect(isPlaceholderCity("Belo Horizonte")).toBe(false);
    expect(isPlaceholderCity("Ouro Preto")).toBe(false);
  });
});

describe("searchCities", () => {
  it("põe o match por prefixo antes do match no meio", () => {
    const r = searchCities(AMOSTRA, "belo");
    expect(r[0].name).toBe("Belo Horizonte");
    expect(r.map(c => c.name)).toContain("Monte Belo");
    expect(r.indexOf(r.find(c => c.name === "Monte Belo")!)).toBeGreaterThan(1);
  });

  it("acha sem acento e sem caixa", () => {
    expect(searchCities(AMOSTRA, "sao joao del rei")[0].name).toBe("São João del Rei");
    expect(searchCities(AMOSTRA, "VITORIA")[0].name).toBe("Vitória");
  });

  it("entende a UF colada no fim", () => {
    expect(searchCities(AMOSTRA, "São Paulo/SP")[0].uf).toBe("SP");
    expect(searchCities(AMOSTRA, "Vitória - ES")[0].name).toBe("Vitória");
  });

  it("não trata palavra de 2 letras que não é UF como estado", () => {
    // Digitando "Rio de" a caminho de "Rio de Janeiro": "de" não é UF, então a
    // busca continua achando a cidade em vez de zerar no meio da digitação.
    expect(searchCities(AMOSTRA, "Rio de")[0].name).toBe("Rio de Janeiro");
  });

  it("devolve vazio para consulta vazia", () => {
    expect(searchCities(AMOSTRA, "")).toEqual([]);
    expect(searchCities(AMOSTRA, "   ")).toEqual([]);
  });

  it("respeita o limite", () => {
    expect(searchCities(AMOSTRA, "b", 2)).toHaveLength(2);
  });
});

describe("findCity", () => {
  it("resolve o nome puro gravado no banco", () => {
    expect(findCity(AMOSTRA, "Belo Horizonte")).toEqual({ name: "Belo Horizonte", uf: "MG" });
  });

  it("resolve o rótulo com UF, em qualquer separador", () => {
    expect(findCity(AMOSTRA, "São Paulo — SP")?.uf).toBe("SP");
    expect(findCity(AMOSTRA, "sao paulo/sp")?.uf).toBe("SP");
  });

  it("recusa homônimo sem UF em vez de chutar", () => {
    // 5 municípios se chamam "Bom Jesus"; escolher um seria errar quase sempre.
    expect(findCity(AMOSTRA, "Bom Jesus")).toBeNull();
    expect(findCity(AMOSTRA, "Bom Jesus — RS")?.uf).toBe("RS");
  });

  it("trata o placeholder antigo como ausência de cidade", () => {
    expect(findCity(AMOSTRA, "Outra")).toBeNull();
  });

  it("recusa o que não existe", () => {
    expect(findCity(AMOSTRA, "Belo Horizontr")).toBeNull();
    expect(findCity(AMOSTRA, "bh")).toBeNull();
  });
});

describe("isKnownCity", () => {
  it("valida par cidade+UF", () => {
    expect(isKnownCity(AMOSTRA, "Nova Lima", "MG")).toBe(true);
    expect(isKnownCity(AMOSTRA, "Nova Lima", "SP")).toBe(false);
    expect(isKnownCity(AMOSTRA, "Outra")).toBe(false);
  });
});

describe("locationAffinity", () => {
  it("mesma cidade vale mais que mesma UF, que vale mais que nada", () => {
    const corretor = { city: "Belo Horizonte", uf: "MG" };
    expect(locationAffinity(corretor, { city: "Belo Horizonte", uf: "MG" })).toBe(2);
    expect(locationAffinity(corretor, { city: "Nova Lima", uf: "MG" })).toBe(1);
    expect(locationAffinity(corretor, { city: "São Paulo", uf: "SP" })).toBe(0);
  });

  it("ignora acento na comparação de cidade", () => {
    expect(locationAffinity({ city: "Vitória" }, { city: "vitoria" })).toBe(2);
  });

  it("não casa por cidade vazia dos dois lados", () => {
    expect(locationAffinity({ city: "", uf: "" }, { city: "", uf: "" })).toBe(0);
  });
});

describe("UFS", () => {
  it("tem as 27 unidades federativas", () => {
    expect(UFS).toHaveLength(27);
    expect(isUF("mg")).toBe(true);
    expect(isUF("XX")).toBe(false);
  });
});

describe("base do IBGE", () => {
  it("carrega os 5.5k municípios e casa com o que o formulário precisa", async () => {
    const cities = await loadCities();
    expect(cities.length).toBeGreaterThan(5500);

    // As praças da operação continuam lá, com a grafia que o banco já usa.
    expect(isKnownCity(cities, "Belo Horizonte", "MG")).toBe(true);
    expect(isKnownCity(cities, "Nova Lima", "MG")).toBe(true);

    // E as que o select antigo excluía — o motivo do ajuste.
    expect(isKnownCity(cities, "Manaus", "AM")).toBe(true);
    expect(isKnownCity(cities, "Rio Branco", "AC")).toBe(true);
    expect(isKnownCity(cities, "Florianópolis", "SC")).toBe(true);

    // Busca real, sem acento, sobre a base inteira.
    expect(searchCities(cities, "florianopolis")[0]).toEqual({ name: "Florianópolis", uf: "SC" });
  });

  it("cobre as 27 UFs", async () => {
    const cities = await loadCities();
    const ufs = new Set(cities.map(c => c.uf));
    expect(ufs.size).toBe(27);
    for (const uf of UFS) expect(ufs.has(uf)).toBe(true);
  });

  it("usa cache — a segunda carga devolve a mesma referência", async () => {
    const a = await loadCities();
    const b = await loadCities();
    expect(b).toBe(a);
  });
});

describe("cityLabel", () => {
  it("formata para exibição", () => {
    expect(cityLabel({ name: "Belo Horizonte", uf: "MG" })).toBe("Belo Horizonte — MG");
  });
});
