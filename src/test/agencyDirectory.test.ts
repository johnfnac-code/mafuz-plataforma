import { describe, it, expect } from "vitest";
import {
  agencyLabel,
  filterAgencies,
  normalizeManualAgency,
  rankAgencies,
  recommendedAgencies,
  usableAgencies,
  MANUAL_AGENCY_MAX_LENGTH,
  type AgencyOption,
} from "@/lib/agencyDirectory";

const MAFUZ: AgencyOption = { user_id: "1", company_name: "Mafuz Imóveis de Luxo", city: "Belo Horizonte", city_uf: "MG" };
const ZENITE: AgencyOption = { user_id: "2", company_name: "Zênite Negócios", city: "Nova Lima", city_uf: "MG" };
const ALPHA: AgencyOption = { user_id: "3", company_name: "Alpha Prime", city: "São Paulo", city_uf: "SP" };
const BH2: AgencyOption = { user_id: "4", company_name: "Belvedere Casas", city: "Belo Horizonte", city_uf: "MG" };

/** As linhas sem nome que o teste geral viu como "— Belo Horizonte". */
const SEM_NOME: AgencyOption = { user_id: "5", company_name: "", city: "Belo Horizonte", city_uf: "MG" };
const SO_ESPACO: AgencyOption = { user_id: "6", company_name: "   ", city: "Belo Horizonte", city_uf: "MG" };

const TODAS = [MAFUZ, ZENITE, ALPHA, BH2, SEM_NOME, SO_ESPACO];

describe("usableAgencies", () => {
  it("descarta cadastro sem nome — a opção '— Belo Horizonte'", () => {
    const r = usableAgencies(TODAS);
    expect(r).toHaveLength(4);
    expect(r.map(a => a.user_id)).not.toContain("5");
    expect(r.map(a => a.user_id)).not.toContain("6");
  });
});

describe("rankAgencies", () => {
  it("põe a mesma cidade primeiro, depois a mesma UF, depois o resto", () => {
    const r = rankAgencies(TODAS, { city: "Belo Horizonte", uf: "MG" });
    // As duas de BH (em ordem alfabética), depois Nova Lima/MG, depois SP.
    expect(r.map(a => a.company_name)).toEqual([
      "Belvedere Casas",
      "Mafuz Imóveis de Luxo",
      "Zênite Negócios",
      "Alpha Prime",
    ]);
  });

  it("sem localização, ordena por nome", () => {
    const r = rankAgencies(TODAS, {});
    expect(r.map(a => a.company_name)).toEqual([
      "Alpha Prime",
      "Belvedere Casas",
      "Mafuz Imóveis de Luxo",
      "Zênite Negócios",
    ]);
  });

  it("nunca devolve linha sem nome", () => {
    for (const local of [{}, { city: "Belo Horizonte", uf: "MG" }, { uf: "SP" }]) {
      expect(rankAgencies(TODAS, local).every(a => a.company_name.trim())).toBe(true);
    }
  });
});

describe("recommendedAgencies", () => {
  it("sugere as da praça do corretor", () => {
    const r = recommendedAgencies(TODAS, { city: "Belo Horizonte", uf: "MG" });
    expect(r.map(a => a.company_name)).toEqual([
      "Belvedere Casas",
      "Mafuz Imóveis de Luxo",
      "Zênite Negócios", // mesma UF
    ]);
  });

  it("não sugere nada quando não há relação com a praça", () => {
    expect(recommendedAgencies(TODAS, { city: "Manaus", uf: "AM" })).toEqual([]);
  });

  it("não sugere nada quando a localização é desconhecida", () => {
    expect(recommendedAgencies(TODAS, {})).toEqual([]);
    expect(recommendedAgencies(TODAS, { city: "", uf: "" })).toEqual([]);
  });

  it("respeita o limite", () => {
    expect(recommendedAgencies(TODAS, { city: "Belo Horizonte", uf: "MG" }, 1)).toHaveLength(1);
  });
});

describe("filterAgencies", () => {
  it("busca por nome, sem acento e sem caixa", () => {
    expect(filterAgencies(TODAS, "mafuz").map(a => a.user_id)).toEqual(["1"]);
    expect(filterAgencies(TODAS, "ZENITE").map(a => a.user_id)).toEqual(["2"]);
  });

  it("busca por cidade", () => {
    expect(filterAgencies(TODAS, "nova lima").map(a => a.user_id)).toEqual(["2"]);
  });

  it("consulta vazia devolve a lista utilizável inteira", () => {
    expect(filterAgencies(TODAS, "  ")).toHaveLength(4);
  });

  it("não encontra a linha sem nome nem buscando pela cidade dela", () => {
    const r = filterAgencies(TODAS, "belo horizonte");
    expect(r.map(a => a.user_id).sort()).toEqual(["1", "4"]);
  });
});

describe("normalizeManualAgency", () => {
  it("aceita nome digitado quando a imobiliária não está na lista", () => {
    expect(normalizeManualAgency("  Imobiliária   Central  ")).toBe("Imobiliária Central");
  });

  it("recusa o que é curto demais para ser nome", () => {
    expect(normalizeManualAgency("")).toBeNull();
    expect(normalizeManualAgency("  ")).toBeNull();
    expect(normalizeManualAgency("a")).toBeNull();
  });

  it("corta no limite da coluna", () => {
    expect(normalizeManualAgency("x".repeat(500))).toHaveLength(MANUAL_AGENCY_MAX_LENGTH);
  });
});

describe("agencyLabel", () => {
  it("mostra cidade e UF quando existem", () => {
    expect(agencyLabel(MAFUZ)).toBe("Mafuz Imóveis de Luxo — Belo Horizonte/MG");
  });

  it("não deixa sobrar traço solto sem localização", () => {
    expect(agencyLabel({ user_id: "9", company_name: "Sem Praça", city: null })).toBe("Sem Praça");
  });
});
