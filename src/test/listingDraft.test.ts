/**
 * Rascunho do anúncio.
 *
 * O relato: abrir a demonstração 3D no meio do cadastro e fechá-la "fecha todo
 * o progresso do cadastro do imóvel e volta para o CRM". O wizard tem sete
 * passos e guardava tudo em estado de componente — qualquer desmontagem
 * apagava o trabalho inteiro. A demonstração é UM caminho para isso; Voltar do
 * navegador, recarregar sem querer e chunk recarregado após deploy são outros.
 */

import { describe, expect, it, beforeEach } from "vitest";
import {
  saveListingDraft,
  loadListingDraft,
  clearListingDraft,
  draftHasContent,
} from "@/lib/listingDraft";

const USER = "user-1";
const OUTRO = "user-2";

/** Formulário vazio, como `createEmptyForm()` do wizard. */
const VAZIO = {
  name: "", email: "", phone: "",
  address: "", city: "", neighborhood: "",
  propertyType: "", purpose: "sell", destination: "residencial",
  bedrooms: "", price: "",
  acceptsExchange: false,
  amenities: [] as string[],
  photos: [] as string[],
  verifiedDocs: [] as unknown[],
};

beforeEach(() => {
  localStorage.clear();
});

describe("Ida e volta", () => {
  it("guarda e devolve o preenchimento", () => {
    const form = { ...VAZIO, city: "Belo Horizonte", propertyType: "Casa", price: "R$ 1.500.000,00" };
    saveListingDraft(USER, "details", form);

    const draft = loadListingDraft<typeof form>(USER);
    expect(draft).not.toBeNull();
    expect(draft!.step).toBe("details");
    expect(draft!.form.city).toBe("Belo Horizonte");
    expect(draft!.form.propertyType).toBe("Casa");
  });

  it("guarda o passo em que a pessoa estava", () => {
    saveListingDraft(USER, "walkthrough", { ...VAZIO, city: "BH" });
    expect(loadListingDraft(USER)!.step).toBe("walkthrough");
  });

  it("sem rascunho, devolve null", () => {
    expect(loadListingDraft(USER)).toBeNull();
  });
});

describe("Isolamento e limpeza", () => {
  it("o rascunho é de quem preencheu — máquina compartilhada não mistura", () => {
    saveListingDraft(USER, "details", { ...VAZIO, city: "Belo Horizonte" });
    expect(loadListingDraft(OUTRO)).toBeNull();
  });

  it("apagar remove só o do usuário pedido", () => {
    saveListingDraft(USER, "details", { ...VAZIO, city: "BH" });
    saveListingDraft(OUTRO, "details", { ...VAZIO, city: "SP" });

    clearListingDraft(USER);
    expect(loadListingDraft(USER)).toBeNull();
    expect(loadListingDraft(OUTRO)).not.toBeNull();
  });

  it("sem usuário, não grava nem lê — anúncio exige login", () => {
    saveListingDraft("", "details", { ...VAZIO, city: "BH" });
    expect(loadListingDraft("")).toBeNull();
  });
});

describe("O que não é guardado", () => {
  it("descarta os documentos: são objetos File e não sobrevivem a JSON", () => {
    const form = {
      ...VAZIO,
      city: "BH",
      // Fingir que o upload continua lá seria pior que pedir de novo.
      verifiedDocs: [{ name: "matricula.pdf", type: "iptu" }],
    };
    saveListingDraft(USER, "details", form);

    const draft = loadListingDraft<typeof form>(USER);
    expect(draft!.form).not.toHaveProperty("verifiedDocs");
  });

  it("fotos ficam — já subiram e são URLs", () => {
    const form = { ...VAZIO, photos: ["https://cdn/1.jpg", "https://cdn/2.jpg"] };
    saveListingDraft(USER, "photos", form);
    expect(loadListingDraft<typeof form>(USER)!.form.photos).toHaveLength(2);
  });
});

describe("Rascunho que não vale", () => {
  it("ignora o que passou da validade", () => {
    saveListingDraft(USER, "details", { ...VAZIO, city: "BH" });

    // Envelhece o registro em 8 dias.
    const chave = Object.keys(localStorage).find(k => k.includes("listing_draft"))!;
    const guardado = JSON.parse(localStorage.getItem(chave)!);
    guardado.savedAt = Date.now() - 8 * 24 * 60 * 60 * 1000;
    localStorage.setItem(chave, JSON.stringify(guardado));

    expect(loadListingDraft(USER)).toBeNull();
  });

  it("ignora rascunho de outra versão do formulário", () => {
    saveListingDraft(USER, "details", { ...VAZIO, city: "BH" });
    const chave = Object.keys(localStorage).find(k => k.includes("listing_draft"))!;
    const guardado = JSON.parse(localStorage.getItem(chave)!);
    guardado.version = 999;
    localStorage.setItem(chave, JSON.stringify(guardado));

    expect(loadListingDraft(USER)).toBeNull();
  });

  it("ignora JSON corrompido em vez de estourar", () => {
    saveListingDraft(USER, "details", { ...VAZIO, city: "BH" });
    const chave = Object.keys(localStorage).find(k => k.includes("listing_draft"))!;
    localStorage.setItem(chave, "{isso não é json");

    expect(() => loadListingDraft(USER)).not.toThrow();
    expect(loadListingDraft(USER)).toBeNull();
  });
});

describe("draftHasContent", () => {
  it("formulário intocado não é progresso — nada de aviso falso", () => {
    // `purpose: "sell"` e `destination: "residencial"` são padrões, não trabalho.
    expect(draftHasContent({ ...VAZIO }, VAZIO)).toBe(false);
  });

  it("só nome, e-mail e telefone também não — quem preenche é o perfil", () => {
    const form = { ...VAZIO, name: "João", email: "j@x.com", phone: "(31) 99999-8888" };
    expect(draftHasContent(form, VAZIO)).toBe(false);
  });

  it("qualquer campo do imóvel conta como progresso", () => {
    expect(draftHasContent({ ...VAZIO, city: "Belo Horizonte" }, VAZIO)).toBe(true);
    expect(draftHasContent({ ...VAZIO, propertyType: "Casa" }, VAZIO)).toBe(true);
    expect(draftHasContent({ ...VAZIO, acceptsExchange: true }, VAZIO)).toBe(true);
    expect(draftHasContent({ ...VAZIO, amenities: ["piscina"] }, VAZIO)).toBe(true);
  });

  it("mudar um padrão conta — a pessoa escolheu", () => {
    expect(draftHasContent({ ...VAZIO, purpose: "rent" }, VAZIO)).toBe(true);
  });

  it("ignora os documentos, que nunca voltam do rascunho", () => {
    const form = { ...VAZIO, verifiedDocs: [{ name: "x.pdf" }] };
    expect(draftHasContent(form, VAZIO)).toBe(false);
  });
});
