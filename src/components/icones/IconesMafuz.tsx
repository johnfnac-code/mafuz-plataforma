import type { SVGProps } from "react";

/**
 * Ícones desenhados para a MAFUZ.
 *
 * Mesma gramática do monograma: traço fino, cantos vivos (linecap square,
 * linejoin miter), geometria de arquitetura e nada de preenchimento. Grade de
 * 24 × 24 com 2 px de respiro. Tudo em currentColor, então acompanham o tema.
 */
export type IconeMafuzProps = SVGProps<SVGSVGElement> & { size?: number | string; traco?: number };

const Base = ({ size = 20, traco = 1.2, children, ...rest }: IconeMafuzProps & { children: React.ReactNode }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={traco}
    strokeLinecap="square"
    strokeLinejoin="miter"
    aria-hidden
    {...rest}
  >
    {children}
  </svg>
);

const cria = (nome: string, desenho: React.ReactNode) => {
  const Icone = (p: IconeMafuzProps) => <Base {...p}>{desenho}</Base>;
  Icone.displayName = `Icone${nome}`;
  return Icone;
};

/* ─── Imóvel ──────────────────────────────────────────────── */

/** Quartos: cama vista de lado, cabeceira alta. */
export const IconeQuartos = cria("Quartos", <path d="M3 18V7M3 13h18v5M21 18v-3M6 13v-2.5h5V13" />);

/** Suítes: cama + porta do banho ao lado. */
export const IconeSuites = cria(
  "Suites",
  <>
    <path d="M2.5 18V9M2.5 14h11v4M13.5 18v-2M5 14v-2h3.5v2" />
    <path d="M16 18V5h5.5v13M19.5 11.5h.01" />
  </>,
);

/** Banheiros: banheira com torneira. */
export const IconeBanheiros = cria(
  "Banheiros",
  <>
    <path d="M3 12h18v2.5a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 14.5V12Z" />
    <path d="M6 12V5.5A1.5 1.5 0 0 1 7.5 4H9v1.5M7 19l-1 1.5M17 19l1 1.5" />
  </>,
);

/** Vagas: carro de frente, geométrico. */
export const IconeVagas = cria(
  "Vagas",
  <>
    <path d="M4 17v-4.5L6 7h12l2 5.5V17H4ZM4 12.5h16M5 17v2.5M19 17v2.5" />
    <path d="M7 14.5h1.5M15.5 14.5H17" />
  </>,
);

/** Área: esquadro com a diagonal medida. */
export const IconeArea = cria(
  "Area",
  <>
    <path d="M4 4h16v16H4z" />
    <path d="M4 20 20 4M4 8V4h4M20 16v4h-4" />
  </>,
);

/** Piscina: três ondas sob a escada. */
export const IconePiscina = cria(
  "Piscina",
  <>
    <path d="M8 13V4.5a1.5 1.5 0 0 1 3 0M14 13V4.5a1.5 1.5 0 0 1 3 0M8 8h6M8 11h6" />
    <path d="M3 16c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1M3 20c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1" />
  </>,
);

/** Vista: a serra (o M da marca) sob o sol. */
export const IconeVista = cria(
  "Vista",
  <>
    <path d="M2 19 8 9l4 6 3-4 7 8H2Z" />
    <circle cx="17.5" cy="5.5" r="2" />
  </>,
);

/** Planta baixa. */
export const IconePlanta = cria(
  "Planta",
  <path d="M3 3h18v18H3zM3 11h7v10M10 11V3M14 21v-6h7M14 11h7M14 11V3" />,
);

/** Condomínio: dois volumes e o portão. */
export const IconeCondominio = cria(
  "Condominio",
  <path d="M3 21V9l5-4 5 4v12M13 21V12h8v9M2 21h20M6.5 13h3M6.5 16.5h3M16 15.5h2" />,
);

/** Localização: o pino com o vértice do M. */
export const IconeLocal = cria(
  "Local",
  <>
    <path d="M12 21.5s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" />
    <path d="M9 11.5V7l3 3.5L15 7v4.5" />
  </>,
);

/** Ano/entrega: chave. */
export const IconeChave = cria(
  "Chave",
  <>
    <circle cx="7.5" cy="12" r="3.5" />
    <path d="M11 12h10M17.5 12v3M20.5 12v2" />
  </>,
);

/** Mobiliado: poltrona. */
export const IconeMobiliado = cria(
  "Mobiliado",
  <path d="M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11h4v4h10v-4h4v6H3v-6ZM5 17v2.5M19 17v2.5" />,
);

/** Pet. */
export const IconePet = cria(
  "Pet",
  <>
    <path d="M8 15.5c0-2.2 1.8-4 4-4s4 1.8 4 4c0 2.8-2.5 3.5-4 3.5s-4-.7-4-3.5Z" />
    <circle cx="6" cy="10" r="1.5" />
    <circle cx="18" cy="10" r="1.5" />
    <circle cx="9.5" cy="6" r="1.5" />
    <circle cx="14.5" cy="6" r="1.5" />
  </>,
);

/** Segurança / portaria. */
export const IconeSeguranca = cria("Seguranca", <path d="M12 3 4 6v5.5c0 5 3.5 8.5 8 9.5 4.5-1 8-4.5 8-9.5V6l-8-3ZM9 12l2 2 4-4" />);

/** Lazer / área gourmet: taça. */
export const IconeGourmet = cria("Gourmet", <path d="M7 3h10l-1 6a4 4 0 0 1-8 0L7 3ZM12 13v7M8.5 21h7M7.5 6h9" />);

/** Jardim / área verde. */
export const IconeJardim = cria("Jardim", <path d="M12 21V11M12 11c0-4 2.5-7 7-7 0 4.5-3 7-7 7ZM12 14c0-3-2-5.5-6-5.5 0 3.5 2.5 5.5 6 5.5ZM5 21h14" />);

/* ─── Site ────────────────────────────────────────────────── */

export const IconeCalendario = cria("Calendario", <path d="M3.5 5.5h17v15h-17zM3.5 10h17M8 3v4M16 3v4M7.5 14h2M11 14h2M14.5 14h2M7.5 17h2" />);
export const IconeConversa = cria(
  "Conversa",
  <path d="M4 5h16v11H9l-5 4V5ZM8 9.5h8M8 12.5h5" />,
);
export const IconeComparar = cria("Comparar", <path d="M3 4h7v16H3zM14 4h7v16h-7zM6.5 8v8M17.5 8v8M10 12h4" />);
export const IconeApresentar = cria("Apresentar", <path d="M3 4h18v12H3zM12 16v4M8 20.5h8M10 7.5l5 2.5-5 2.5v-5Z" />);
export const IconeGaleria = cria("Galeria", <path d="M3 3h11v11H3zM17 3h4v4h-4zM17 10h4v4h-4zM3 17h4v4H3zM10 17h11v4H10zM3 11l3.5-3 3 2.5L14 7" />);
export const IconeCompartilhar = cria("Compartilhar", <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v8.5h14V12" />);
export const IconeFavorito = cria("Favorito", <path d="M12 20.5 4.2 12.7A4.7 4.7 0 0 1 12 6.5a4.7 4.7 0 0 1 7.8 6.2L12 20.5Z" />);
export const IconeSeta = cria("Seta", <path d="M4 12h15M14 7l5 5-5 5" />);
export const IconeFechar = cria("Fechar", <path d="M5 5l14 14M19 5 5 19" />);
export const IconeInstagram = cria(
  "Instagram",
  <>
    <path d="M3.5 3.5h17v17h-17z" />
    <circle cx="12" cy="12" r="4" />
    <path d="M17 6.8h.01" />
  </>,
);
export const IconeWhatsApp = cria(
  "WhatsApp",
  <>
    <path d="M4.5 20l1.3-3.9A8 8 0 1 1 8 18.8L4.5 20Z" />
    <path d="M9 9.5c.3 2.3 2.2 4.2 4.5 4.5l1-1.4 1.8.9" />
  </>,
);
export const IconePlay = cria("Play", <path d="M7 4.5v15l12-7.5-12-7.5Z" />);

/* ─── Painel ──────────────────────────────────────────────── */

/** Visão geral: quatro quadros, um em destaque. */
export const IconePainel = cria("Painel", <path d="M3.5 3.5h7v9h-7zM13.5 3.5h7v5h-7zM13.5 11.5h7v9h-7zM3.5 15.5h7v5h-7z" />);
/** Funil em degraus (o M invertido). */
export const IconeFunil = cria("Funil", <path d="M3 4h18M6 9h12M9 14h6M11 19h2" />);
/** Pipeline: três colunas de cartões. */
export const IconePipeline = cria("Pipeline", <path d="M3.5 4h4.5v7H3.5zM3.5 13h4.5v3H3.5zM10 4h4.5v4H10zM10 10h4.5v9H10zM16.5 4H21v11h-4.5z" />);
/** Carteira: estante de imóveis. */
export const IconeCarteira = cria("Carteira", <path d="M3 20.5V8l4.5-4L12 8v12.5M12 20.5V11h9v9.5M1.5 20.5h21M6 11h3M6 14.5h3M15 14.5h3" />);
/** Aprovação: selo. */
export const IconeAprovacao = cria("Aprovacao", <path d="M12 2.5 14 5l3.2-.4.6 3.2 2.7 1.8-1.4 2.9 1.4 2.9-2.7 1.8-.6 3.2L14 20l-2 2.5L10 20l-3.2.4-.6-3.2-2.7-1.8 1.4-2.9-1.4-2.9 2.7-1.8.6-3.2L10 5l2-2.5ZM8.5 12l2.5 2.5 4.5-4.5" />);
/** Novos imóveis. */
export const IconeNovo = cria("Novo", <path d="M3 21V10l9-7 9 7v11H3ZM12 11v7M8.5 14.5h7" />);
/** Equipe de corretores. */
export const IconeEquipe = cria(
  "Equipe",
  <>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M2.5 20.5c.6-3.6 3.2-5.8 6.5-5.8s5.9 2.2 6.5 5.8" />
    <path d="M15.5 5.2a3.2 3.2 0 0 1 0 6M17.5 14.9c2.1.7 3.6 2.7 4 5.6" />
  </>,
);
/** Leads: pessoa entrando. */
export const IconeLeads = cria(
  "Leads",
  <>
    <circle cx="10" cy="8" r="3.5" />
    <path d="M3 21c.7-4 3.5-6.5 7-6.5 1.5 0 2.8.4 3.9 1.2M18 14v7M14.5 17.5h7" />
  </>,
);
/** 2º Cérebro: dois hemisférios ligados por nós. */
export const IconeCerebro = cria(
  "Cerebro",
  <>
    <path d="M11.5 4.5a3 3 0 0 0-5.3 1.4A3.3 3.3 0 0 0 4 11.5a3.3 3.3 0 0 0 1.5 5.2 3 3 0 0 0 6 .8V4.5ZM12.5 4.5a3 3 0 0 1 5.3 1.4 3.3 3.3 0 0 1 2.2 5.6 3.3 3.3 0 0 1-1.5 5.2 3 3 0 0 1-6 .8V4.5Z" />
    <path d="M8 9h1.5M16 9h-1.5M8 14h1.5M16 14h-1.5" />
  </>,
);
/** Auditoria: olho em losango. */
export const IconeAuditoria = cria(
  "Auditoria",
  <>
    <path d="M2 12 12 5l10 7-10 7-10-7Z" />
    <circle cx="12" cy="12" r="2.5" />
  </>,
);
/** Integrações: dois encaixes. */
export const IconeIntegracao = cria("Integracao", <path d="M4 9h7V4h3v5h6v11h-6v-4h-3v4H4V9Z" />);
/** Imoview / base de dados. */
export const IconeBase = cria(
  "Base",
  <>
    <path d="M4 5.5C4 4 7.6 3 12 3s8 1 8 2.5S16.4 8 12 8 4 7 4 5.5Z" />
    <path d="M4 5.5v13C4 20 7.6 21 12 21s8-1 8-2.5v-13M4 12c0 1.5 3.6 2.5 8 2.5s8-1 8-2.5" />
  </>,
);
/** Conta. */
export const IconeConta = cria(
  "Conta",
  <>
    <path d="M3.5 5h17v14h-17z" />
    <circle cx="9" cy="11" r="2.3" />
    <path d="M5.5 16.5c.5-1.8 1.8-2.8 3.5-2.8s3 1 3.5 2.8M15 10h3.5M15 13h3.5" />
  </>,
);
export const IconeSair = cria("Sair", <path d="M14 4H4v16h10M9 12h11M16 8l4 4-4 4" />);
export const IconeSino = cria("Sino", <path d="M6 16V10a6 6 0 0 1 12 0v6l1.5 2h-15L6 16ZM10 20.5h4" />);
export const IconeBusca = cria(
  "Busca",
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 5 5" />
  </>,
);
export const IconeSite = cria("Site", <path d="M3 4h18v16H3zM3 8.5h18M6 6.2h.01M8.5 6.2h.01M11 6.2h.01M7 12.5h5v4H7zM15 12.5h2M15 15.5h2" />);
export const IconeMenu = cria("Menu", <path d="M3 7h18M3 12h18M3 17h11" />);
export const IconeRadar = cria(
  "Radar",
  <>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 12 18 6" />
  </>,
);
export const IconeEnviar = cria("Enviar", <path d="M3 11.5 21 3l-8.5 18-2.2-7.3L3 11.5ZM10.3 13.7 21 3" />);
export const IconeNota = cria("Nota", <path d="M5 3.5h10l4 4v13H5v-17ZM15 3.5v4h4M8.5 11.5h7M8.5 15h7M8.5 18h4" />);

/** Studio: moldura de foto com o brilho da edição no canto. */
export const IconeStudio = cria("Studio", <path d="M3.5 6.5h12v13h-12v-13ZM3.5 16l3.5-3.5 3 3 2-2 3.5 3.5M17.5 3v4M15.5 5h4M20 9.5v2.5M18.75 10.75h2.5" />);
/** Captação: chave entrando na casa. */
export const IconeCaptacao = cria("Captacao", <path d="M3.5 11 12 4l8.5 7M5.5 9.5v10h13v-10M9 16.5a1.8 1.8 0 1 1 0-.01M10.8 16.5H16M14.5 16.5v1.8" />);
/** Convite: envelope com a seta de saída. */
export const IconeConvite = cria("Convite", <path d="M3 6.5h14v11H3v-11ZM3 6.5l7 6 7-6M17 13.5h4.5M19.5 11.5l2 2-2 2" />);
export const IconeEarth = cria("Earth", <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9M12 3C9.5 5.6 8.3 8.6 8.3 12s1.2 6.4 3.7 9" />);
