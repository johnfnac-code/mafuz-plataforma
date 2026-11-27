import mafuzLogo from "@/assets/mafuz-logo.png";

export type BrandKey = "mafuz";

export const BRAND_KEY: BrandKey = "mafuz";

interface BrandContact {
  /** Domínio canônico (sem protocolo). */
  domain: string;
  /** URL canônica completa (com https). */
  siteUrl: string;
  /** Email institucional principal. */
  email: string;
  /** Email genérico para placeholders ("nao-informado@..."). */
  emailDomain: string;
  /** WhatsApp principal — digits-only no formato wa.me. */
  whatsappDigits: string;
  /** Link clicável wa.me. */
  whatsappLink: string;
  /** Apresentação humana do número do WhatsApp. */
  whatsappDisplay: string;
  /** Telefone de suporte / contato direto (mesma operação). */
  supportPhoneDigits: string;
  supportPhoneDisplay: string;
  /** Horário de atendimento (para footer / IA). */
  businessHours: string;
  /** Versão compacta usada pela IA. */
  businessHoursCompact: string;
  /** Cidades base da operação. */
  cities: string;
  /** Redes sociais (URLs completas ou null se não aplicável). */
  social: {
    instagram: string | null;
    linkedin: string | null;
    youtube: string | null;
  };
}

interface BrandIdentity {
  key: BrandKey;
  name: string;
  nameUpper: string;
  shortName: string;
  initials: string;
  legalName: string;
  tagline: string;
  signatureTagline: string;
  domain: string;
  domainShort: string;
  logo: string;
  favicon: string;
  founder: string;
  aiName: string;
  aiAcronym: string;
  indexAcronym: string;
  indexLabel: string;
  servicesLabel: string;
  serviceVerifiedLabel: string;
  guideLabel: string;
  profileLabel: string;
  wordmarkLine: string;
  referralPrefix: string;
  storagePrefix: string;
  initialsFallback: string;
  /** Metadados SEO/PWA — também consumidos pelo brand plugin do Vite. */
  description: string;
  ogDescription: string;
  ogTitle: string;
  keywords: string;
  pwaDescription: string;
  pwaShortName: string;
  /** Contatos institucionais (email, telefone, social). */
  contact: BrandContact;
}

/**
 * WhatsApp oficial da MAFUZ. É o número em que a Gabi (assistente de IA)
 * atende. Todo botão de WhatsApp do site lê este valor via CONTACT.
 */
// Desde 22/10/2026 a Gabi atende no (31) 3157-8732 (números anteriores banidos; agora na
// migração para a API oficial da Meta). Troca sem código: VITE_WHATSAPP_GABI.
const GABI_ENV = String((import.meta as { env?: Record<string, string> }).env?.VITE_WHATSAPP_GABI || "").replace(/\D/g, "");
const MAFUZ_WHATSAPP = GABI_ENV.length >= 12 ? GABI_ENV : "553131578732";
const MAFUZ_WHATSAPP_DISPLAY = `+${MAFUZ_WHATSAPP.slice(0, 2)} ${MAFUZ_WHATSAPP.slice(2, 4)} ${MAFUZ_WHATSAPP.slice(4, -4)}-${MAFUZ_WHATSAPP.slice(-4)}`;
/** Telefone fixo da sede (Vila da Serra). */
const MAFUZ_PHONE = "5531987277000";
const MAFUZ_PHONE_DISPLAY = "(31) 98727-7000";

const IDENTITIES: Record<BrandKey, BrandIdentity> = {
  mafuz: {
    key: "mafuz",
    name: "Mafuz",
    nameUpper: "MAFUZ",
    shortName: "Mafuz",
    initials: "M",
    legalName: "Mafuz Imóveis de Luxo",
    tagline: "Imóveis de alto padrão em Nova Lima, BH e Lagoa Santa",
    signatureTagline: "Uma imobiliária onde você é único",
    domain: "mafuzimoveisdeluxo.com",
    domainShort: "mafuzimoveisdeluxo.com",
    logo: mafuzLogo,
    favicon: "/favicon-mafuz.svg",
    founder: "Fernando Mafuz",
    aiName: "Gabi IA",
    aiAcronym: "Gabi",
    indexAcronym: "MFI",
    indexLabel: "Mafuz Index",
    servicesLabel: "Indicados Mafuz",
    serviceVerifiedLabel: "Verificado Mafuz",
    guideLabel: "Guia Mafuz",
    profileLabel: "Perfil Mafuz",
    wordmarkLine: "MAFUZ · CRECI MG 7035",
    referralPrefix: "MFZ",
    storagePrefix: "mfz-",
    initialsFallback: "M",
    description:
      "Mafuz Imóveis de Luxo: casas, apartamentos, coberturas e lotes de alto padrão em Nova Lima, Belo Horizonte e Lagoa Santa. Curadoria, avaliação e atendimento com corretor dedicado. CRECI MG 7035.",
    ogDescription:
      "Imóveis de alto padrão no Vila da Serra, Alphaville Lagoa dos Ingleses, Lagoa Santa e nos melhores bairros de BH. Mais de 340 contratos assinados.",
    ogTitle: "Mafuz Imóveis de Luxo",
    keywords:
      "Mafuz, Mafuz Imóveis, imóveis de luxo, alto padrão, Vila da Serra, Vale do Sereno, Alphaville Lagoa dos Ingleses, Nova Lima, Lagoa Santa, Gran Royalle, Belvedere, Lourdes, Savassi, Belo Horizonte, casa em condomínio, cobertura, lote, comprar imóvel de luxo, vender imóvel de luxo",
    pwaDescription:
      "Imóveis de alto padrão em Nova Lima, Belo Horizonte e Lagoa Santa.",
    pwaShortName: "Mafuz",
    contact: {
      domain: "mafuzimoveisdeluxo.com",
      siteUrl: "https://mafuzimoveisdeluxo.com",
      email: "contato@mafuz.com.br",
      emailDomain: "mafuz.com.br",
      whatsappDigits: MAFUZ_WHATSAPP,
      whatsappLink: `https://wa.me/${MAFUZ_WHATSAPP}`,
      whatsappDisplay: MAFUZ_WHATSAPP_DISPLAY,
      supportPhoneDigits: MAFUZ_PHONE,
      supportPhoneDisplay: MAFUZ_PHONE_DISPLAY,
      businessHours: "Seg a sex · 9h às 18h · Sáb · 9h às 13h",
      businessHoursCompact: "Segunda a sexta: 9h às 18h. Sábados: 9h às 13h",
      cities: "Nova Lima · Belo Horizonte · Lagoa Santa",
      social: {
        instagram: "https://www.instagram.com/mafuzimoveisdeluxo/",
        linkedin: null,
        youtube: null,
      },
    },
  },
};

/** Unidades físicas da MAFUZ (usadas no rodapé, contato e home). */
export const MAFUZ_UNITS = [
  {
    id: "vila-da-serra",
    name: "Vila da Serra",
    role: "Sede",
    address: "R. Min. Orozimbo Nonato, 102, Sala 1101, Torre B",
    city: "Vila da Serra, Nova Lima/MG",
    phoneDisplay: "(31) 98727-7000",
    phoneDigits: "5531987277000",
  },
  {
    id: "alphaville",
    name: "Alphaville",
    role: "Unidade",
    address: "Av. Picalilly, 100, Loja 109",
    city: "Alphaville Lagoa dos Ingleses, Nova Lima/MG",
    phoneDisplay: "(31) 98204-6770",
    phoneDigits: "5531982046770",
  },
  {
    id: "lagoa-santa",
    name: "Lagoa Santa",
    role: "Unidade",
    address: "R. das Framboesas, 182, Vila Jardim Presidente",
    city: "Lagoa Santa/MG",
    phoneDisplay: "(31) 98565-9383",
    phoneDigits: "5531985659383",
  },
] as const;

/** Números institucionais da casa (fonte: MAFUZ). */
export const MAFUZ_FACTS = {
  creci: "CRECI MG 7035",
  since: 2020,
  contracts: "340+",
  salesVolume: "R$ 300 mi+",
} as const;

export const BRAND = IDENTITIES[BRAND_KEY];

export const BRAND_NAME = BRAND.name;
export const BRAND_NAME_UPPER = BRAND.nameUpper;
export const BRAND_INITIALS = BRAND.initials;
export const BRAND_LEGAL_NAME = BRAND.legalName;
export const BRAND_TAGLINE = BRAND.tagline;
export const BRAND_SIGNATURE_TAGLINE = BRAND.signatureTagline;
export const BRAND_DOMAIN = BRAND.domain;
export const BRAND_LOGO = BRAND.logo;
export const BRAND_FOUNDER = BRAND.founder;
export const BRAND_AI_NAME = BRAND.aiName;
export const BRAND_AI_ACRONYM = BRAND.aiAcronym;
export const BRAND_INDEX_ACRONYM = BRAND.indexAcronym;
export const BRAND_INDEX_LABEL = BRAND.indexLabel;
export const BRAND_SERVICES_LABEL = BRAND.servicesLabel;
export const BRAND_SERVICE_VERIFIED_LABEL = BRAND.serviceVerifiedLabel;
export const BRAND_GUIDE_LABEL = BRAND.guideLabel;
export const BRAND_PROFILE_LABEL = BRAND.profileLabel;
export const BRAND_WORDMARK_LINE = BRAND.wordmarkLine;
export const BRAND_REFERRAL_PREFIX = BRAND.referralPrefix;
export const BRAND_STORAGE_PREFIX = BRAND.storagePrefix;
export const BRAND_CONTACT = BRAND.contact;

export const isMafuz = true;

/**
 * Prefixa uma chave de localStorage/sessionStorage com o storagePrefix da brand.
 * Ex.: storageKey("intro-played") → "mfz-intro-played".
 */
export const storageKey = (suffix: string): string => `${BRAND.storagePrefix}${suffix}`;
