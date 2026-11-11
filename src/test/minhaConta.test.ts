/**
 * Item 86 — "Minha Conta": um painel só para comprador e proprietário.
 *
 * Eram dois perfis excludentes para a MESMA pessoa, com menus que eram metades
 * complementares do que ela precisa:
 *
 *   • como Cliente: Painel, Favoritos, Visitas — e nenhum acesso ao imóvel dela;
 *   • como Proprietário: Meus Imóveis, Móveis, WSI — e nenhum acesso aos
 *     favoritos, à recomendação ou ao histórico.
 *
 * Quem vende o apartamento está comprando outro. Para ver o conjunto, tinha que
 * trocar de perfil no meio do trabalho e lembrar em qual estava. Corretor e
 * imobiliária seguem separados — ali o chapéu muda o que é PERMITIDO.
 *
 * O menu passa a se montar pelo que é VERDADE sobre a conta, e é isso que os
 * testes abaixo fixam.
 */

import { describe, expect, it } from "vitest";
import {
  PERSONAL_ROLES,
  PERSONAL_ROLE_LABEL,
  isPersonalRole,
  personalAccountTabs,
  personalDefaultTab,
  personalRoleKey,
} from "@/lib/dashboardTabs";

/* As listas reais do painel, reduzidas ao que a composição olha. */
const buyerTabs = [
  { key: "overview" },
  { key: "favorites" },
  { key: "calendar" },
  { key: "settings" },
];
const ownerTabs = [{ key: "properties" }, { key: "furniture" }];
const wsiTab = { key: "wsi" };

const chaves = (tabs: { key: string }[]) => tabs.map((t) => t.key);

describe("quais papéis são conta pessoal", () => {
  it("comprador e proprietário são", () => {
    expect(isPersonalRole("buyer_private")).toBe(true);
    expect(isPersonalRole("seller_private")).toBe(true);
    expect(PERSONAL_ROLES).toEqual(["buyer_private", "seller_private"]);
  });

  it("corretor, imobiliária e admin não são", () => {
    /* Nesses três o perfil muda o que é permitido — juntar viraria vazamento de
       permissão, não conveniência. */
    for (const papel of ["broker", "agency", "super_admin", ""]) {
      expect(isPersonalRole(papel)).toBe(false);
    }
  });
});

describe("uma entrada no seletor em vez de duas", () => {
  it("quem acumula os dois papéis vê uma só", () => {
    expect(personalRoleKey(["buyer_private", "seller_private"])).toBe("buyer_private");
  });

  it("quem se cadastrou só para anunciar também tem conta pessoal", () => {
    expect(personalRoleKey(["seller_private"])).toBe("seller_private");
  });

  it("corretor puro e imobiliária não ganham a entrada", () => {
    expect(personalRoleKey(["broker"])).toBeNull();
    expect(personalRoleKey(["agency"])).toBeNull();
    expect(personalRoleKey([])).toBeNull();
  });

  it("o nome do painel é o do item", () => {
    expect(PERSONAL_ROLE_LABEL).toBe("Minha Conta");
  });
});

describe("o menu se monta pelo que é verdade", () => {
  it("quem só procura imóvel não vê abas de anunciante", () => {
    const tabs = personalAccountTabs(buyerTabs, ownerTabs, wsiTab, {
      ownsListings: false,
      declaredOwner: false,
    });
    expect(chaves(tabs)).toEqual(["overview", "favorites", "calendar", "settings"]);
  });

  it("quem tem anúncio vê tudo — os dois menus antigos juntos", () => {
    /* O ponto do item: nenhuma troca de perfil para ver as duas metades. */
    const tabs = personalAccountTabs(buyerTabs, ownerTabs, wsiTab, {
      ownsListings: true,
      declaredOwner: false,
    });
    expect(chaves(tabs)).toEqual([
      "overview", "favorites", "calendar", "properties", "furniture", "wsi", "settings",
    ]);
  });

  it("quem se cadastrou como proprietário vê as abas antes de publicar", () => {
    /* Era o buraco: escolheu "quero anunciar", não publicou nada ainda, e não
       tinha nenhuma aba por onde começar. */
    const tabs = personalAccountTabs(buyerTabs, ownerTabs, wsiTab, {
      ownsListings: false,
      declaredOwner: true,
    });
    expect(chaves(tabs)).toContain("properties");
    expect(chaves(tabs)).toContain("furniture");
  });

  it("o WSI só entra com anúncio no ar", () => {
    /* Score DE IMÓVEL: sem imóvel a aba abre numa tela vazia que não explica o
       que deveria estar ali. */
    const semAnuncio = personalAccountTabs(buyerTabs, ownerTabs, wsiTab, {
      ownsListings: false,
      declaredOwner: true,
    });
    expect(chaves(semAnuncio)).not.toContain("wsi");
  });

  it("Configurações continua sendo o último item", () => {
    /* A sidebar tem ordem: o que entra, entra ANTES de Configurações. */
    for (const opts of [
      { ownsListings: false, declaredOwner: false },
      { ownsListings: true, declaredOwner: false },
      { ownsListings: false, declaredOwner: true },
      { ownsListings: true, declaredOwner: true },
    ]) {
      const tabs = chaves(personalAccountTabs(buyerTabs, ownerTabs, wsiTab, opts));
      expect(tabs[tabs.length - 1]).toBe("settings");
    }
  });

  it("não duplica aba nenhuma", () => {
    const tabs = chaves(
      personalAccountTabs([...buyerTabs, ...ownerTabs, wsiTab], ownerTabs, wsiTab, {
        ownsListings: true,
        declaredOwner: true,
      }),
    );
    expect(new Set(tabs).size).toBe(tabs.length);
  });

  it("sem aba de WSI disponível, não inventa uma", () => {
    const tabs = personalAccountTabs(buyerTabs, ownerTabs, null, {
      ownsListings: true,
      declaredOwner: true,
    });
    expect(chaves(tabs)).not.toContain("wsi");
  });
});

describe("aba de entrada", () => {
  it("quem tem anúncio abre em Meus Imóveis", () => {
    expect(personalDefaultTab(true)).toBe("properties");
  });

  it("quem não tem abre no Painel", () => {
    expect(personalDefaultTab(false)).toBe("overview");
  });
});
