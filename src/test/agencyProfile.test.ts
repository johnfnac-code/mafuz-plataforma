import { describe, it, expect } from "vitest";
import {
  parseAgencyProfile,
  serializeAgencyProfile,
  sectionHasContent,
  sectionTitle,
  socialHref,
  videoEmbedUrl,
  createSection,
  DEFAULT_ACCENT,
  type ProfileSection,
} from "@/lib/agencyProfile";

describe("parseAgencyProfile — perfil público da imobiliária", () => {
  it("perfil vazio devolve a página que já existia: sobre → corretores → imóveis", () => {
    // Toda agência aprovada antes desta feature tem public_profile = {}. Se o
    // default mudasse, centenas de páginas no ar mudariam sozinhas.
    const layout = parseAgencyProfile({});
    expect(layout.sections.map((s) => s.type)).toEqual(["about", "team", "properties"]);
    expect(layout.sections.every((s) => s.visible)).toBe(true);
    expect(layout.accent).toBe(DEFAULT_ACCENT);
    expect(layout.bannerUrl).toBeNull();
  });

  it("aceita null e lixo no lugar do objeto sem quebrar", () => {
    for (const raw of [null, undefined, "texto", 42, []]) {
      expect(parseAgencyProfile(raw).sections.length).toBe(3);
    }
  });

  it("preserva a ordem escolhida — é o array que define a renderização", () => {
    const layout = parseAgencyProfile({
      sections: [
        { id: "1", type: "properties", visible: true, data: {} },
        { id: "2", type: "about", visible: true, data: {} },
      ],
    });
    expect(layout.sections.map((s) => s.type)).toEqual(["properties", "about"]);
  });

  it("descarta tipo de seção desconhecido em vez de renderizar vazio", () => {
    const layout = parseAgencyProfile({
      sections: [
        { id: "1", type: "about", visible: true, data: {} },
        { id: "2", type: "carrossel_3d", visible: true, data: {} },
      ],
    });
    expect(layout.sections.map((s) => s.type)).toEqual(["about"]);
  });

  it("mantém só a primeira ocorrência de seção única, mas permite vários blocos de texto", () => {
    const layout = parseAgencyProfile({
      sections: [
        { id: "1", type: "about", visible: true, data: { title: "Primeira" } },
        { id: "2", type: "about", visible: true, data: { title: "Duplicata" } },
        { id: "3", type: "text", visible: true, data: { body: "a" } },
        { id: "4", type: "text", visible: true, data: { body: "b" } },
      ],
    });
    expect(layout.sections.map((s) => s.type)).toEqual(["about", "text", "text"]);
    expect(layout.sections[0].data.title).toBe("Primeira");
  });

  it("cor de destaque inválida cai no default em vez de virar CSS quebrado", () => {
    expect(parseAgencyProfile({ accent: "neon" }).accent).toBe(DEFAULT_ACCENT);
    expect(parseAgencyProfile({ accent: "olive" }).accent).toBe("olive");
  });

  it("visible ausente é tratado como visível (só false esconde)", () => {
    const layout = parseAgencyProfile({
      sections: [
        { id: "1", type: "about", data: {} },
        { id: "2", type: "team", visible: false, data: {} },
      ],
    });
    expect(layout.sections[0].visible).toBe(true);
    expect(layout.sections[1].visible).toBe(false);
  });

  it("corta itens incompletos e respeita os limites por seção", () => {
    const layout = parseAgencyProfile({
      sections: [
        {
          id: "1",
          type: "stats",
          visible: true,
          data: {
            stats: [
              { label: "Anos", value: "12" },
              { label: "", value: "9" },
              { label: "Vendas", value: "" },
              { label: "A", value: "1" },
              { label: "B", value: "2" },
              { label: "C", value: "3" },
              { label: "D", value: "4" },
            ],
          },
        },
      ],
    });
    expect(layout.sections[0].data.stats).toHaveLength(4);
    expect(layout.sections[0].data.stats?.[0]).toEqual({ label: "Anos", value: "12" });
  });

  it("ida e volta pelo serialize preserva o layout", () => {
    const original = parseAgencyProfile({
      banner_url: "https://cdn.exemplo/banner.webp",
      accent: "bordeaux",
      sections: [{ id: "abc", type: "specialties", visible: false, data: { tags: ["Lourdes", "Cobertura"] } }],
    });
    const roundTrip = parseAgencyProfile(serializeAgencyProfile(original));
    expect(roundTrip).toEqual(original);
  });
});

describe("videoEmbedUrl — só hosts confiáveis viram iframe", () => {
  it("converte YouTube e Vimeo em URL de embed", () => {
    expect(videoEmbedUrl("https://www.youtube.com/watch?v=abc123")).toBe("https://www.youtube.com/embed/abc123");
    expect(videoEmbedUrl("https://youtu.be/abc123")).toBe("https://www.youtube.com/embed/abc123");
    expect(videoEmbedUrl("youtube.com/watch?v=abc123")).toBe("https://www.youtube.com/embed/abc123");
    expect(videoEmbedUrl("https://vimeo.com/76979871")).toBe("https://player.vimeo.com/video/76979871");
  });

  it("recusa qualquer outro host — um embed arbitrário é script de terceiro no nosso domínio", () => {
    expect(videoEmbedUrl("https://site-qualquer.com/player")).toBeNull();
    expect(videoEmbedUrl("javascript:alert(1)")).toBeNull();
    expect(videoEmbedUrl("não é url")).toBeNull();
    expect(videoEmbedUrl(undefined)).toBeNull();
  });
});

describe("socialHref", () => {
  it("aceita handle, @handle e URL cheia", () => {
    expect(socialHref("instagram", "@mafuz")).toBe("https://instagram.com/mafuz");
    expect(socialHref("instagram", "mafuz")).toBe("https://instagram.com/mafuz");
    expect(socialHref("instagram", "https://instagram.com/mafuz")).toBe("https://instagram.com/mafuz");
  });

  it("WhatsApp vira wa.me só com os dígitos", () => {
    expect(socialHref("whatsapp", "(31) 99870-0502")).toBe("https://wa.me/31998700502");
  });
});

describe("sectionHasContent — seção vazia não deixa título órfão na página", () => {
  const withData = (s: ProfileSection, data: ProfileSection["data"]): ProfileSection => ({ ...s, data });

  it("esconde blocos sem conteúdo", () => {
    expect(sectionHasContent(createSection("gallery"))).toBe(false);
    expect(sectionHasContent(createSection("testimonials"))).toBe(false);
    expect(sectionHasContent(createSection("video"))).toBe(false);
    expect(sectionHasContent(createSection("socials"))).toBe(false);
  });

  it("mostra assim que há conteúdo", () => {
    expect(sectionHasContent(withData(createSection("gallery"), { images: [{ url: "https://x/y.webp" }] }))).toBe(true);
    expect(sectionHasContent(withData(createSection("socials"), { links: { instagram: "@x" } }))).toBe(true);
  });

  it("seções alimentadas pelo banco ficam a cargo do componente", () => {
    expect(sectionHasContent(createSection("about"))).toBe(true);
    expect(sectionHasContent(createSection("team"))).toBe(true);
    expect(sectionHasContent(createSection("properties"))).toBe(true);
  });
});

describe("sectionTitle", () => {
  it("usa o título do dono e cai no padrão quando vazio", () => {
    expect(sectionTitle(createSection("team"))).toBe("Corretores");
    expect(sectionTitle({ ...createSection("team"), data: { title: "Nosso time" } })).toBe("Nosso time");
  });
});
