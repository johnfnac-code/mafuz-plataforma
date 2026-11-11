import { describe, it, expect } from "vitest";
import {
  buildBriefing,
  buildBriefingNotes,
  parseBriefingTag,
  stripBriefingTag,
} from "@/lib/searchBriefing";
import { extractPropertyIds, hasPropertySearchIntent } from "@/lib/aiPropertyRecommendations";

// Conversa real do chat da WS IA: o cliente pede Coração Eucarístico, aceita a
// busca personalizada e só depois solta as specs ("ah esqueci de informar").
const CONVERSA = [
  { role: "user", content: "Olá" },
  { role: "assistant", content: "Olá! Sou a Gabi IA..." },
  { role: "user", content: "Procuro imoveis no coração eucarístico luxuosos" },
  { role: "assistant", content: "Não tenho imóveis listados publicamente nesse bairro..." },
  { role: "user", content: "Faça a busca personalizada, por favor" },
  { role: "assistant", content: "Iniciei a busca personalizada..." },
  {
    role: "user",
    content:
      "Ah esqueci de informar, gostaria de um apartamento na cobertura, com 4 quartos, " +
      "piscina, área da churrasqueira e academia no predio pq eu sou dessas",
  },
];

describe("parseBriefingTag", () => {
  it("lê o JSON emitido pelo modelo e normaliza os tipos", () => {
    const tag = parseBriefingTag(
      'Segue o formulário abaixo. [BRIEFING:{"property_type":"penthouse","transaction":"buy",' +
        '"neighborhood":"Coração Eucarístico","city":"Belo Horizonte","price_min":null,' +
        '"price_max":8000000,"bedrooms":4,"bathrooms":null,"area_min":null,' +
        '"amenities":["piscina","academia"],"notes":"cobertura com piscina privativa"}]',
    );
    expect(tag).toMatchObject({
      propertyType: "penthouse",
      transaction: "buy",
      neighborhood: "Coração Eucarístico",
      priceMax: 8_000_000,
      bedrooms: 4,
      amenities: ["Piscina", "Academia"], // canonizado para o vocabulário dos chips
    });
    expect(tag).not.toHaveProperty("bathrooms"); // null não vira campo preenchido
  });

  it("abre o formulário mesmo sem payload ou com JSON quebrado", () => {
    expect(parseBriefingTag("texto [BRIEFING]")).toEqual({});
    expect(parseBriefingTag("texto [BRIEFING:{quebrado]")).toBeNull();
    expect(parseBriefingTag('[BRIEFING:{"bedrooms": 4,}]')).toEqual({});
  });

  it("ignora resposta ainda em streaming (tag incompleta)", () => {
    expect(parseBriefingTag('Segue abaixo. [BRIEFING:{"property_type":"pent')).toBeNull();
  });

  it("some do texto renderizado", () => {
    const raw = 'O formulário está abaixo. [BRIEFING:{"bedrooms":4}]';
    expect(stripBriefingTag(raw)).toBe("O formulário está abaixo.");
  });
});

describe("buildBriefing", () => {
  it("extrai as specs da conversa quando o modelo não manda payload", () => {
    const b = buildBriefing(CONVERSA, {});
    expect(b.propertyType).toBe("penthouse"); // "cobertura" ganha de "apartamento"
    expect(b.bedrooms).toBe(4);
    expect(b.neighborhood).toBe("Coração Eucarístico");
    expect(b.city).toBe("Belo Horizonte");
    expect(b.transaction).toBe("buy");
    expect(b.amenities).toEqual(
      expect.arrayContaining(["Piscina", "Academia", "Churrasqueira"]),
    );
  });

  it("dá precedência ao que o modelo afirmou na tag", () => {
    const b = buildBriefing(CONVERSA, { neighborhood: "Gutierrez", bathrooms: 3 });
    expect(b.neighborhood).toBe("Gutierrez");
    expect(b.bathrooms).toBe(3);
    expect(b.bedrooms).toBe(4); // heurística preenche o que a tag não trouxe
  });

  it("mensagem mais recente sobrescreve a anterior", () => {
    const b = buildBriefing(
      [
        { role: "user", content: "quero uma casa com 3 quartos" },
        { role: "user", content: "na verdade uma cobertura com 5 quartos" },
      ],
      null,
    );
    expect(b.propertyType).toBe("penthouse");
    expect(b.bedrooms).toBe(5);
  });

  it("entende faixa de preço em escala brasileira", () => {
    expect(buildBriefing([{ role: "user", content: "orçamento de até 8 milhões" }], null).priceMax)
      .toBe(8_000_000);
    expect(buildBriefing([{ role: "user", content: "apto até R$ 950 mil" }], null).priceMax)
      .toBe(950_000);
    expect(buildBriefing([{ role: "user", content: "a partir de 1,5 mi" }], null).priceMin)
      .toBe(1_500_000);
    expect(buildBriefing([{ role: "user", content: "casa de R$ 4.500.000" }], null).priceMax)
      .toBe(4_500_000);
  });

  it("não confunde contagem de quartos com preço", () => {
    const b = buildBriefing([{ role: "user", content: "apartamento com 4 quartos" }], null);
    expect(b.bedrooms).toBe(4);
    expect(b.priceMax).toBeNull();
    expect(b.priceMin).toBeNull();
  });

  it("pega locação e metragem", () => {
    const b = buildBriefing(
      [{ role: "user", content: "quero alugar uma casa a partir de 300 m2 no Vale dos Cristais" }],
      null,
    );
    expect(b.transaction).toBe("rent");
    expect(b.areaMin).toBe(300);
    expect(b.neighborhood).toBe("Vale dos Cristais");
    expect(b.city).toBe("Nova Lima");
  });
});

// Caso real: o modelo ignorou a tag e devolveu prosa perguntando tipo e faixa de
// preço. O gatilho determinístico do cliente (intenção de busca + resposta sem
// nenhum [ID:]) tem que abrir o formulário assim mesmo.
describe("gatilho determinístico — resposta sem tag e sem imóvel", () => {
  const SEM_TAG = [
    { role: "user", content: "Procuro imoveis no coração eucarístico luxuosos" },
    {
      role: "assistant",
      content:
        "Não tenho nenhuma opção disponível em nosso portfólio LIVE no Coração Eucarístico. " +
        "Posso iniciar uma busca especializada e discreta. Você busca um apartamento ou uma " +
        "casa, e qual seria a faixa de preço ideal?",
    },
    { role: "user", content: "Casa" },
    {
      role: "assistant",
      content:
        "Entendido, você busca uma casa no Coração Eucarístico. Vou iniciar uma busca " +
        "direcionada. Poderia me informar a faixa de preço e o número de quartos?",
    },
  ];

  it("a resposta em prosa não traz tag nem imóvel — o cliente precisa suprir", () => {
    const ultima = SEM_TAG[SEM_TAG.length - 1].content;
    expect(parseBriefingTag(ultima)).toBeNull();
    expect(extractPropertyIds(ultima)).toHaveLength(0);
    expect(hasPropertySearchIntent(SEM_TAG[0].content)).toBe(true);
  });

  it("o formulário ainda abre preenchido com o que a conversa deu", () => {
    const b = buildBriefing(SEM_TAG, null);
    expect(b.propertyType).toBe("house"); // veio do "Casa" isolado
    expect(b.neighborhood).toBe("Coração Eucarístico");
    expect(b.city).toBe("Belo Horizonte");
  });
});

describe("buildBriefingNotes", () => {
  it("serializa o briefing no formato que o time lê no Kanban", () => {
    const notes = buildBriefingNotes(buildBriefing(CONVERSA, { priceMax: 8_000_000 }));
    expect(notes).toContain("[Briefing IA · busca personalizada]");
    expect(notes).toContain("Tipo: Cobertura");
    expect(notes).toContain("Local: Coração Eucarístico · Belo Horizonte");
    expect(notes).toContain("Faixa: até R$ 8 mi");
    expect(notes).toContain("4 quartos");
    expect(notes).toContain("Diferenciais:");
  });
});
