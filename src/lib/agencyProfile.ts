// Perfil público personalizável da imobiliária — o que a página /imobiliaria/:id
// renderiza e o que o editor do dashboard manipula.
//
// Tudo mora em agency_profiles.public_profile (jsonb). Este módulo é a única
// fronteira entre o jsonb cru e o resto do app: leitura sempre passa por
// parseAgencyProfile(), que descarta o que não reconhece. Assim um perfil
// gravado por uma versão futura (ou corrompido na mão) degrada para "seção a
// menos" em vez de derrubar a página pública.
//
// Ver supabase/migrations/20260818120000_agency_public_profile.sql.

export type SectionType =
  | "about"
  | "stats"
  | "specialties"
  | "team"
  | "gallery"
  | "video"
  | "testimonials"
  | "awards"
  | "socials"
  | "properties"
  | "text";

export interface StatItem { label: string; value: string }
export interface GalleryImage { url: string; caption?: string }
export interface Testimonial { name: string; role?: string; text: string }
export interface AwardItem { title: string; issuer?: string; year?: string }
export interface SocialLinks {
  instagram?: string;
  linkedin?: string;
  facebook?: string;
  youtube?: string;
  whatsapp?: string;
}

// União frouxa de propósito: cada tipo de seção lê só as chaves que lhe
// interessam, e trocar o tipo de uma seção no editor não obriga a limpar o
// resto do payload (o usuário pode voltar atrás sem perder o conteúdo).
export interface SectionData {
  stats?: StatItem[];
  testimonials?: Testimonial[];
  awards?: AwardItem[];
  tags?: string[];
  images?: GalleryImage[];
  url?: string;
  title?: string;
  body?: string;
  links?: SocialLinks;
}

export interface ProfileSection {
  id: string;
  type: SectionType;
  visible: boolean;
  data: SectionData;
}

export interface AgencyProfileLayout {
  bannerUrl: string | null;
  accent: AccentId;
  sections: ProfileSection[];
}

// Proporção do banner. O recorte no editor e a faixa renderizada na página
// usam o MESMO valor: é isso que garante que o enquadramento escolhido pela
// imobiliária seja exatamente o que aparece, em qualquer largura de tela — a
// alternativa (altura fixa + object-cover) recorta de novo o que ela já cortou.
// Classe Tailwind correspondente, nos dois lugares: aspect-[4/1].
export const BANNER_ASPECT = 4;
export const BANNER_OUTPUT_WIDTH = 1600;

// ----------------------------------------------------------------------------
// Cores de destaque
//
// Presets fechados, não color picker: o perfil vive dentro do site e uma cor
// escolhida à mão quebraria o contraste ou o tom da marca. Todos os valores são
// dessaturados e escuros o bastante para servirem de cor de texto sobre o
// off-white do tema (--background: 38 30% 98%).
// ----------------------------------------------------------------------------
export type AccentId = "graphite" | "champagne" | "olive" | "petrol" | "bordeaux" | "terracotta";

export interface AccentPreset {
  id: AccentId;
  label: string;
  // Triplo HSL sem wrapper, no formato das CSS vars do tema — consumido como
  // hsl(var(--profile-accent)).
  hsl: string;
}

export const ACCENTS: AccentPreset[] = [
  { id: "graphite", label: "Grafite", hsl: "20 12% 22%" },
  { id: "champagne", label: "Champagne", hsl: "36 42% 44%" },
  { id: "olive", label: "Oliva", hsl: "82 20% 32%" },
  { id: "petrol", label: "Petróleo", hsl: "196 32% 32%" },
  { id: "bordeaux", label: "Bordô", hsl: "348 34% 38%" },
  { id: "terracotta", label: "Terracota", hsl: "18 40% 42%" },
];

// Grafite (= --charcoal-light) e não champagne: é a cor que a página já usa em
// ícones hoje, então quem nunca abriu o editor não vê nada mudar.
export const DEFAULT_ACCENT: AccentId = "graphite";

export const accentHsl = (id: AccentId): string =>
  ACCENTS.find((a) => a.id === id)?.hsl ?? ACCENTS[0].hsl;

// ----------------------------------------------------------------------------
// Catálogo de seções
// ----------------------------------------------------------------------------
export interface SectionMeta {
  type: SectionType;
  // Nome do tipo no editor ("Corretores").
  label: string;
  // Título renderizado na página quando o dono não escreve um próprio.
  defaultTitle: string;
  description: string;
  // Seções alimentadas por dados que já existem em outras telas. O editor não
  // pede conteúdo para elas — só posição e visibilidade — e diz de onde o
  // conteúdo vem.
  derived?: string;
  // Só `text` pode aparecer mais de uma vez; as demais são únicas por perfil.
  repeatable?: boolean;
}

export const SECTION_CATALOG: SectionMeta[] = [
  { type: "about", label: "Sobre", defaultTitle: "Sobre a corretora", description: "Texto de apresentação da imobiliária.", derived: "campo Sobre a corretora" },
  { type: "stats", label: "Números", defaultTitle: "Nossos números", description: "Até 4 indicadores: anos de mercado, imóveis vendidos, ticket médio." },
  { type: "specialties", label: "Especialidades", defaultTitle: "Especialidades", description: "Tags de bairros, tipos de imóvel ou nichos de atuação." },
  { type: "team", label: "Corretores", defaultTitle: "Corretores", description: "Grid do time vinculado à imobiliária.", derived: "aba Corretores" },
  { type: "gallery", label: "Galeria", defaultTitle: "Galeria", description: "Fotos do escritório, da equipe ou de entregas." },
  { type: "video", label: "Vídeo", defaultTitle: "Apresentação", description: "Um vídeo de apresentação do YouTube ou Vimeo." },
  { type: "testimonials", label: "Depoimentos", defaultTitle: "Depoimentos", description: "O que clientes dizem sobre o atendimento." },
  { type: "awards", label: "Certificações", defaultTitle: "Certificações e prêmios", description: "Prêmios, credenciais e parcerias." },
  { type: "socials", label: "Redes sociais", defaultTitle: "Onde nos encontrar", description: "Instagram, LinkedIn, Facebook, YouTube e WhatsApp." },
  { type: "properties", label: "Imóveis", defaultTitle: "Outros imóveis anunciados pela corretora", description: "Portfólio publicado pela imobiliária e pelo time.", derived: "imóveis publicados" },
  { type: "text", label: "Texto livre", defaultTitle: "", description: "Um bloco com título e texto — pode ser usado mais de uma vez.", repeatable: true },
];

export const sectionMeta = (type: SectionType): SectionMeta | undefined =>
  SECTION_CATALOG.find((s) => s.type === type);

export const sectionTitle = (s: ProfileSection): string =>
  s.data.title || sectionMeta(s.type)?.defaultTitle || "";

const VALID_TYPES = new Set<string>(SECTION_CATALOG.map((s) => s.type));

// Ordem que a página tem hoje. É o que um perfil vazio materializa, para que a
// coluna nova não mude nenhuma página já no ar.
const DEFAULT_ORDER: SectionType[] = ["about", "team", "properties"];

const newId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s-${Math.random().toString(36).slice(2)}`;

export const createSection = (type: SectionType): ProfileSection => ({
  id: newId(),
  type,
  visible: true,
  data: {},
});

// ----------------------------------------------------------------------------
// Parse defensivo
// ----------------------------------------------------------------------------
const asString = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

const asArray = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.map((i) => (i && typeof i === "object" ? (i as Record<string, unknown>) : {})) : [];

const parseData = (type: SectionType, raw: unknown): SectionData => {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // `title` vale para qualquer seção: é o override do título padrão exibido na
  // página ("Nosso time" no lugar de "Corretores", por exemplo).
  const title = asString(d.title);
  switch (type) {
    case "stats":
      return {
        title,
        stats: asArray(d.stats)
          .map((it) => ({ label: asString(it.label) ?? "", value: asString(it.value) ?? "" }))
          .filter((i) => i.label && i.value)
          .slice(0, 4),
      };
    case "specialties":
      return {
        title,
        tags: (Array.isArray(d.tags) ? d.tags : [])
          .map(asString)
          .filter((t): t is string => !!t)
          .slice(0, 24),
      };
    case "gallery":
      return {
        title,
        images: asArray(d.images)
          .map((it): GalleryImage | null => {
            const url = asString(it.url);
            return url ? { url, caption: asString(it.caption) } : null;
          })
          .filter((i): i is GalleryImage => !!i)
          .slice(0, 12),
      };
    case "video":
      return { title, url: asString(d.url) };
    case "testimonials":
      return {
        title,
        testimonials: asArray(d.testimonials)
          .map((it) => ({
            name: asString(it.name) ?? "",
            role: asString(it.role),
            text: asString(it.text) ?? "",
          }))
          .filter((i) => i.name && i.text)
          .slice(0, 12),
      };
    case "awards":
      return {
        title,
        awards: asArray(d.awards)
          .map((it) => ({
            title: asString(it.title) ?? "",
            issuer: asString(it.issuer),
            year: asString(it.year),
          }))
          .filter((i) => i.title)
          .slice(0, 12),
      };
    case "socials": {
      const l = (d.links && typeof d.links === "object" ? d.links : {}) as Record<string, unknown>;
      return {
        title,
        links: {
          instagram: asString(l.instagram),
          linkedin: asString(l.linkedin),
          facebook: asString(l.facebook),
          youtube: asString(l.youtube),
          whatsapp: asString(l.whatsapp),
        },
      };
    }
    case "text":
      return { title, body: asString(d.body) };
    // about / team / properties: conteúdo vem do banco, o perfil só guarda o
    // título opcional.
    default:
      return { title };
  }
};

export const parseAgencyProfile = (raw: unknown): AgencyProfileLayout => {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const accentRaw = asString(obj.accent);
  const accent = ACCENTS.some((a) => a.id === accentRaw) ? (accentRaw as AccentId) : DEFAULT_ACCENT;

  const seenUnique = new Set<SectionType>();
  const sections = asArray(obj.sections)
    .map((sec) => {
      const type = asString(sec.type);
      if (!type || !VALID_TYPES.has(type)) return null;
      const t = type as SectionType;
      // Duplicata de seção única (edição manual do jsonb, merge de versões):
      // fica a primeira, que é a que o dono vê no topo do editor.
      if (!sectionMeta(t)?.repeatable) {
        if (seenUnique.has(t)) return null;
        seenUnique.add(t);
      }
      return {
        id: asString(sec.id) ?? newId(),
        type: t,
        visible: sec.visible !== false,
        data: parseData(t, sec.data),
      };
    })
    .filter((s): s is ProfileSection => !!s);

  return {
    bannerUrl: asString(obj.banner_url) ?? null,
    accent,
    // Perfil nunca editado → a página de sempre.
    sections: sections.length ? sections : DEFAULT_ORDER.map(createSection),
  };
};

// Volta para o formato de gravação (snake_case nas chaves de topo, espelhando
// o comentário da migração).
export const serializeAgencyProfile = (layout: AgencyProfileLayout): Record<string, unknown> => ({
  banner_url: layout.bannerUrl,
  accent: layout.accent,
  sections: layout.sections.map((s) => ({
    id: s.id,
    type: s.type,
    visible: s.visible,
    data: s.data,
  })),
});

// ----------------------------------------------------------------------------
// Helpers de renderização
// ----------------------------------------------------------------------------

// Só YouTube e Vimeo viram <iframe>. Qualquer outro host devolve null e a seção
// não renderiza — um embed arbitrário colado pelo cliente é script de terceiro
// rodando dentro do nosso domínio.
export const videoEmbedUrl = (raw?: string): string | null => {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.slice(1);
    return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    const id = url.searchParams.get("v") ?? url.pathname.match(/\/(?:embed|shorts|v)\/([\w-]+)/)?.[1];
    return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = url.pathname.match(/(\d+)/)?.[1];
    return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}` : null;
  }
  return null;
};

const SOCIAL_BASE: Record<keyof SocialLinks, string> = {
  instagram: "https://instagram.com/",
  linkedin: "https://linkedin.com/company/",
  facebook: "https://facebook.com/",
  youtube: "https://youtube.com/@",
  whatsapp: "",
};

export const socialHref = (kind: keyof SocialLinks, value: string): string => {
  const v = value.trim();
  if (kind === "whatsapp") {
    const digits = v.replace(/\D/g, "");
    return digits ? `https://wa.me/${digits}` : v;
  }
  if (/^https?:\/\//i.test(v)) return v;
  // Aceita "@perfil" e "perfil" além da URL cheia — é como o cliente pensa o
  // próprio handle.
  const handle = v.replace(/^@/, "");
  return handle.includes(".") ? `https://${handle}` : `${SOCIAL_BASE[kind]}${handle}`;
};

// Uma seção vazia não deve deixar um título órfão na página. Seções derivadas
// (about/team/properties) são validadas no componente, que é quem conhece os
// dados vindos do banco.
export const sectionHasContent = (s: ProfileSection): boolean => {
  switch (s.type) {
    case "stats":
      return (s.data.stats?.length ?? 0) > 0;
    case "testimonials":
      return (s.data.testimonials?.length ?? 0) > 0;
    case "awards":
      return (s.data.awards?.length ?? 0) > 0;
    case "specialties":
      return (s.data.tags?.length ?? 0) > 0;
    case "gallery":
      return (s.data.images?.length ?? 0) > 0;
    case "video":
      return !!videoEmbedUrl(s.data.url);
    case "socials":
      return Object.values(s.data.links ?? {}).some((v) => !!v);
    case "text":
      return !!s.data.body || !!s.data.title;
    default:
      return true;
  }
};
