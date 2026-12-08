import { useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import { MafuzMonogram } from "@/components/BrandLogo";
import { mediaUrl } from "@/lib/media";
import poster from "@/assets/hero-mafuz.jpg";
import retrato from "@/assets/mafuz-retrato.webp";
import { MAFUZ_FACTS } from "@/lib/brand";
import { linkGabi, msgGeral } from "@/lib/mensagensGabi";
import { IconeSeta, IconeWhatsApp } from "@/components/icones/IconesMafuz";

/**
 * Sobre nós como uma travessia: a chave da MAFUZ gira enquanto a rolagem conta
 * a história (fundador, trajetória, atendimento, missão, valores). No fim, ela
 * entra na fechadura, a fechadura gira, a porta se abre e revela o filme da home.
 *
 * Tudo é ligado à rolagem (sem animação solta): quem rola devagar vê devagar,
 * quem volta desfaz. A chave é um SVG metálico em camadas, para ter espessura
 * real quando gira em 3D.
 */

const VIDEO = [
  import.meta.env.VITE_HERO_VIDEO_URL as string | undefined,
  import.meta.env.VITE_ROUTER === "hash" ? undefined : "/hero-mafuz.mp4",
  mediaUrl("videos/tour3d-mock.mp4"),
].filter(Boolean) as string[];

/** Fim da narrativa e início da porta (fração da rolagem). */
const FIM_TEXTO = 0.74;

const SERVICOS = [
  ["Suporte jurídico", "Advogados em todas as transações."],
  ["Despachante próprio", "Certidões sem o cliente correr atrás."],
  ["Financiamento", "Do crédito à assinatura."],
  ["Corretores do bairro", "Quem conhece a região rua por rua."],
  ["Segurança", "Cada etapa documentada e explicada."],
  ["Pós-venda", "Seguimos junto depois da chave na mão."],
];
const VALORES = ["Transparência", "Respeito", "Segurança", "Ousadia", "Inovação", "Fidelidade", "Comprometimento"];

type Cap = { de: number; ate: number; conteudo: ReactNode };

const rotulo = "font-display text-[10px] uppercase tracking-[0.34em] text-white/50 md:text-[11px]";
const frase = "font-elegante text-[2.1rem] leading-[1.08] text-white md:text-[3.2rem]";
const apoio = "mt-5 max-w-md text-[15px] leading-relaxed text-white/65 md:text-base";

const CAPITULOS: Cap[] = (() => {
  const blocos: ReactNode[] = [
    <>
      <p className={rotulo}>Nossa história · desde {MAFUZ_FACTS.since}</p>
      <h1 className={`mt-5 ${frase}`}>Uma imobiliária onde você é único.</h1>
      <p className={apoio}>Imóveis de alto padrão em Nova Lima, Belo Horizonte e Lagoa Santa, com atendimento pessoal do primeiro contato ao pós-venda.</p>
    </>,
    <div className="flex items-end gap-6">
      <img src={retrato} alt="Fernando Mafuz, fundador da Mafuz Imóveis de Luxo" className="w-32 shrink-0 [filter:drop-shadow(0_20px_40px_rgba(0,0,0,0.6))] md:w-44" />
      <div>
        <p className={rotulo}>2006 · Vila da Serra</p>
        <h2 className={`mt-4 ${frase}`}>Do bairro para a casa.</h2>
        <p className={apoio}>Fernando Mafuz passa a viver no Vila da Serra e acompanha de perto a chegada das grandes construtoras.</p>
      </div>
    </div>,
    <>
      <p className={rotulo}>Na planta · Investidor</p>
      <h2 className={`mt-5 ${frase}`}>Ir além de vender um imóvel.</h2>
      <p className={apoio}>Investindo na planta, ele enxerga o que o mercado ainda não oferecia: proximidade, método e cuidado.</p>
    </>,
    <>
      <p className={rotulo}>2020 · Nasce a MAFUZ</p>
      <h2 className={`mt-5 ${frase}`}>Nós interpretamos desejos.</h2>
      <p className={apoio}>A Mafuz Imóveis de Luxo nasce focada no imóvel que cada cliente procura, para comprar ou alugar.</p>
    </>,
    <>
      <p className={rotulo}>Hoje · Vila da Serra, Alphaville e Lagoa Santa</p>
      <p className="mt-5 font-elegante text-[4rem] leading-none text-white md:text-[6rem]">{MAFUZ_FACTS.salesVolume}</p>
      <p className={apoio}>em vendas realizadas e {MAFUZ_FACTS.contracts} contratos, em três endereços.</p>
    </>,
    <>
      <p className={rotulo}>Atendimento</p>
      <h2 className={`mt-5 ${frase}`}>Além das expectativas.</h2>
      <ul className="mt-6 grid max-w-xl grid-cols-2 gap-x-6 gap-y-3">
        {SERVICOS.map(([t, d]) => (
          <li key={t} className="border-t border-white/15 pt-2.5">
            <p className="text-[13px] text-white">{t}</p>
            <p className="text-[12px] leading-snug text-white/55">{d}</p>
          </li>
        ))}
      </ul>
    </>,
    <>
      <p className={rotulo}>A nossa joia</p>
      <h2 className={`mt-5 ${frase}`}>Morar no imóvel sonhado é uma das etapas mais importantes da vida.</h2>
      <p className={apoio}>Por isso o pós-venda é a nossa joia.</p>
    </>,
    <>
      <p className={rotulo}>Missão e visão</p>
      <h2 className={`mt-5 ${frase}`}>Pensou em imóveis de luxo, pensou Mafuz.</h2>
      <p className={apoio}>Transformar o desejo de comprar ou alugar um imóvel numa experiência agradável, segura e transparente, do início ao fim.</p>
    </>,
    <>
      <p className={rotulo}>Valores</p>
      <ul className="mt-5 flex max-w-xl flex-wrap gap-x-5 gap-y-1">
        {VALORES.map((v) => (
          <li key={v} className="font-elegante text-[1.9rem] leading-tight text-white md:text-[2.4rem]">
            {v}
          </li>
        ))}
      </ul>
    </>,
  ];
  const passo = FIM_TEXTO / blocos.length;
  return blocos.map((conteudo, i) => ({ de: i * passo, ate: (i + 1) * passo, conteudo }));
})();

const Capitulo = ({ p, de, ate, ultimo, children }: { p: MotionValue<number>; de: number; ate: number; ultimo: boolean; children: ReactNode }) => {
  const meio = (ate - de) * 0.18;
  const opacity = useTransform(p, [de - 0.001, de + meio, ate - meio, ate], [0, 1, 1, ultimo ? 0 : 0]);
  const y = useTransform(p, [de, de + meio, ate - meio, ate], [28, 0, 0, -28]);
  return (
    <motion.div style={{ opacity, y }} className="absolute inset-x-0 top-1/2 -translate-y-1/2">
      {children}
    </motion.div>
  );
};

/* ───────────── A chave ───────────── */

const ChaveSvg = ({ tom = 0 }: { tom?: number }) => {
  const id = `metal-${tom}`;
  return (
    <svg viewBox="0 0 120 360" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={tom ? "#2c2a26" : "#8d8678"} />
          <stop offset="0.22" stopColor={tom ? "#3a3732" : "#f4f1ea"} />
          <stop offset="0.48" stopColor={tom ? "#2a2824" : "#b9b2a4"} />
          <stop offset="0.7" stopColor={tom ? "#35322d" : "#e9e5dc"} />
          <stop offset="1" stopColor={tom ? "#22201d" : "#7c766a"} />
        </linearGradient>
        <linearGradient id={`${id}-brilho`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={tom ? 0 : 0.55} />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Cabeça: anel com o monograma vazado */}
      <path
        fill={`url(#${id})`}
        fillRule="evenodd"
        d="M60 6a54 54 0 1 1 0 108A54 54 0 0 1 60 6Zm0 22a32 32 0 1 0 0 64 32 32 0 0 0 0-64Z"
      />
      <path fill={`url(#${id}-brilho)`} fillRule="evenodd" d="M60 6a54 54 0 1 1 0 108A54 54 0 0 1 60 6Zm0 22a32 32 0 1 0 0 64 32 32 0 0 0 0-64Z" />
      {/* Monograma M dentro do anel */}
      <path fill={`url(#${id})`} d="M42 78V42h6l12 16 12-16h6v36h-6V52L60 66 48 52v26Z" />
      {/* Colar */}
      <rect x="44" y="112" width="32" height="14" rx="3" fill={`url(#${id})`} />
      <rect x="40" y="126" width="40" height="6" rx="2" fill={`url(#${id})`} />
      {/* Haste */}
      <rect x="50" y="132" width="20" height="200" rx="4" fill={`url(#${id})`} />
      <rect x="50" y="132" width="5" height="200" fill="#fff" opacity={tom ? 0 : 0.18} />
      {/* Segredo (dentes) */}
      <path fill={`url(#${id})`} d="M70 236h26v16H84v10h14v16H80v12h18v18H70Z" />
      {/* Ponta */}
      <path fill={`url(#${id})`} d="M50 332h20l-10 20Z" />
    </svg>
  );
};

/** A chave com espessura: várias camadas empilhadas em Z. */
const Chave = () => (
  <div className="relative h-full w-full [transform-style:preserve-3d]">
    {Array.from({ length: 9 }).map((_, i) => (
      <div key={i} className="absolute inset-0" style={{ transform: `translateZ(${(i - 4) * 1.1}px)` }}>
        <ChaveSvg tom={i === 0 || i === 8 ? 0 : 1} />
      </div>
    ))}
  </div>
);

/* ───────────── A porta ───────────── */

const Folha = ({ lado, giro }: { lado: "esq" | "dir"; giro: MotionValue<number> }) => (
  <motion.div
    style={{ rotateY: giro, transformOrigin: lado === "esq" ? "left center" : "right center" }}
    className={`absolute inset-y-0 ${lado === "esq" ? "left-0" : "right-0"} w-1/2 overflow-hidden bg-[#0f0e0c] [backface-visibility:hidden]`}
  >
    {/* frisos verticais e moldura */}
    <div className="absolute inset-[6%] border border-white/[0.07]" />
    <div className="absolute inset-[12%] border border-white/[0.05]" />
    <div className="absolute inset-0 bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.025)_0px,rgba(255,255,255,0.025)_1px,transparent_1px,transparent_28px)]" />
    <div className={`absolute inset-y-0 ${lado === "esq" ? "right-0" : "left-0"} w-px bg-white/15`} />
    {/* puxador */}
    <div className={`absolute top-1/2 h-[34%] w-[6px] -translate-y-1/2 rounded-full bg-gradient-to-b from-[#e9e5dc] via-[#9a9384] to-[#e9e5dc] ${lado === "esq" ? "right-[6%]" : "left-[6%]"}`} />
  </motion.div>
);

const ChaveDaCasa = () => {
  const trilho = useRef<HTMLElement>(null);
  const { scrollYProgress: p } = useScroll({ target: trilho, offset: ["start start", "end end"] });

  // Chave: gira durante a história, vai ao centro, entra e vira na fechadura.
  const giro = useTransform(p, [0, FIM_TEXTO, 0.8], [0, 1080, 1080]);
  const virada = useTransform(p, [0.8, 0.86], [0, 90]);
  const inclinacao = useTransform(p, [0, 0.37, FIM_TEXTO], [-14, 8, -6]);
  const x = useTransform(p, [0, FIM_TEXTO, 0.8], ["24vw", "24vw", "0vw"]);
  const escala = useTransform(p, [FIM_TEXTO, 0.8, 0.86], [1, 0.34, 0.3]);
  const opacidadeChave = useTransform(p, [0.86, 0.89], [1, 0]);

  // Porta e fechadura.
  const porta = useTransform(p, [FIM_TEXTO, 0.79], [0, 1]);
  const brilho = useTransform(p, [0.82, 0.87, 0.9], [0, 1, 0]);
  const anel = useTransform(p, [0.8, 0.87], [0, 180]);
  const esq = useTransform(p, [0.88, 0.97], [0, -104]);
  const dir = useTransform(p, [0.88, 0.97], [0, 104]);
  const fechadura = useTransform(p, [0.86, 0.9], [1, 0]);

  // O filme e o convite final.
  const filme = useTransform(p, [0.86, 0.97], [1.12, 1]);
  const convite = useTransform(p, [0.94, 0.99], [0, 1]);
  const conviteY = useTransform(p, [0.94, 0.99], [24, 0]);
  const fundoTexto = useTransform(p, [0.66, 0.74], [1, 0]);

  return (
    <section ref={trilho} className="relative h-[900vh] bg-ink" aria-label="Nossa história">
      <div className="sticky top-0 h-[100dvh] overflow-hidden text-white">
        {/* Filme da home, atrás da porta */}
        <motion.div style={{ scale: filme }} className="absolute inset-0">
          <video className="h-full w-full object-cover" poster={poster} autoPlay muted loop playsInline preload="metadata" aria-hidden>
            {VIDEO.map((src) => (
              <source key={src} src={src} type="video/mp4" />
            ))}
          </video>
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,9,0.55)_0%,rgba(10,10,9,0.15)_45%,rgba(10,10,9,0.7)_100%)]" />
        </motion.div>

        {/* Porta (fecha a cena durante a história, abre no fim) */}
        <div className="absolute inset-0 [perspective:1800px]">
          <Folha lado="esq" giro={esq} />
          <Folha lado="dir" giro={dir} />
        </div>

        {/* Véu da narrativa: some quando a porta aparece de verdade */}
        <motion.div style={{ opacity: fundoTexto }} className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_50%,#1d1b18_0%,#0b0a09_65%)]" />

        {/* Fechadura no centro da porta */}
        <motion.div style={{ opacity: porta }} className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <motion.div style={{ opacity: fechadura }} className="relative grid h-28 w-28 place-items-center">
            <motion.div style={{ rotate: anel }} className="absolute inset-0 rounded-full border border-white/25 bg-gradient-to-br from-[#2a2723] to-[#121110] shadow-[inset_0_2px_6px_rgba(255,255,255,0.08),0_20px_40px_rgba(0,0,0,0.6)]">
              <span className="absolute left-1/2 top-1.5 h-2 w-px -translate-x-1/2 bg-white/40" />
            </motion.div>
            <motion.div style={{ opacity: brilho }} className="absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(255,240,210,0.45),transparent_65%)]" />
            <svg viewBox="0 0 20 40" className="relative h-10 w-5" aria-hidden>
              <path d="M10 2a7 7 0 0 1 4 12.7L17 38H3l3-23.3A7 7 0 0 1 10 2Z" fill="#050505" />
            </svg>
          </motion.div>
        </motion.div>

        {/* A chave */}
        <motion.div
          style={{ x, scale: escala, opacity: opacidadeChave }}
          className="pointer-events-none absolute left-1/2 top-1/2 -ml-[60px] -mt-[180px] h-[360px] w-[120px] [perspective:1200px] md:-ml-[80px] md:-mt-[240px] md:h-[480px] md:w-[160px]"
        >
          <motion.div style={{ rotateY: giro, rotateZ: virada, rotateX: inclinacao }} className="h-full w-full [transform-style:preserve-3d]">
            <Chave />
          </motion.div>
          <div className="absolute -bottom-10 left-1/2 h-6 w-28 -translate-x-1/2 rounded-full bg-black/60 blur-xl" />
        </motion.div>

        {/* Capítulos */}
        <div className="pointer-events-none absolute inset-0 mx-auto max-w-[1280px] px-6 md:px-12">
          <div className="relative h-full max-w-[min(560px,52vw)] max-md:max-w-none max-md:pt-[44vh]">
            {CAPITULOS.map((c, i) => (
              <Capitulo key={i} p={p} de={c.de} ate={c.ate} ultimo={i === CAPITULOS.length - 1}>
                {c.conteudo}
              </Capitulo>
            ))}
          </div>
        </div>

        {/* Convite, com a porta aberta */}
        <motion.div style={{ opacity: convite, y: conviteY }} className="absolute inset-x-0 bottom-[12%] mx-auto flex max-w-[1280px] flex-col items-start gap-7 px-6 md:flex-row md:items-end md:justify-between md:px-12">
          <div>
            <MafuzMonogram className="h-6 w-6 text-white" strokeWidth={5} />
            <p className="mt-4 max-w-2xl font-elegante text-[2.4rem] leading-[1.05] md:text-[3.6rem]">Vamos abrir a porta do seu próximo endereço?</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={linkGabi(msgGeral())} target="_blank" rel="noopener noreferrer" className="inline-flex h-14 items-center gap-3 bg-paper px-7 font-display text-[11px] uppercase tracking-[0.24em] text-ink hover:bg-white">
              <IconeWhatsApp size={17} /> Falar com a Gabi
            </a>
            <Link to="/imoveis" className="inline-flex h-14 items-center gap-3 border border-white/40 px-7 font-display text-[11px] uppercase tracking-[0.24em] hover:border-white">
              Ver imóveis <IconeSeta size={14} />
            </Link>
          </div>
        </motion.div>

        {/* Dica de rolagem */}
        <motion.p style={{ opacity: useTransform(p, [0, 0.03], [1, 0]) }} className="absolute bottom-6 left-1/2 -translate-x-1/2 font-display text-[10px] uppercase tracking-[0.34em] text-white/45">
          Role para girar a chave
        </motion.p>
      </div>
    </section>
  );
};

export default ChaveDaCasa;
