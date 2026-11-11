import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import { MafuzMonogram } from "@/components/BrandLogo";
import { UnitsSection } from "@/components/home/Sections";
import retrato from "@/assets/mafuz-retrato.webp";
import fotoCasa from "@/assets/hero-mafuz.jpg";
import { BRAND_LEGAL_NAME, MAFUZ_FACTS } from "@/lib/brand";
import { linkGabi, msgGeral } from "@/lib/mensagensGabi";
import {
  IconeChave, IconeNota, IconeSeguranca, IconeEquipe, IconeCalendario, IconeFavorito, IconeSeta, IconeWhatsApp,
} from "@/components/icones/IconesMafuz";

/**
 * Nossa história: a trajetória de Fernando Mafuz e o jeito MAFUZ de atender.
 * Texto a partir do site antigo da MAFUZ, reescrito com a mesma voz da home.
 */
const TRAJETORIA = [
  { ano: "2006", titulo: "Morador do Vila da Serra", texto: "Fernando Mafuz passa a viver no bairro e acompanha de perto a chegada das grandes construtoras." },
  { ano: "Na planta", titulo: "Investidor", texto: "Investe em imóveis na planta e enxerga o que o mercado ainda não oferecia: ir além de vender um imóvel." },
  { ano: "2020", titulo: "Nasce a MAFUZ", texto: "A ideia sai do papel como Mafuz Imóveis de Luxo, focada no imóvel que cada cliente procura, para comprar ou alugar." },
  { ano: "Hoje", titulo: "Três endereços", texto: `Vila da Serra, Alphaville e Lagoa Santa. ${MAFUZ_FACTS.contracts} contratos e ${MAFUZ_FACTS.salesVolume} em vendas realizadas.` },
];

const SERVICOS = [
  { Icone: IconeNota, titulo: "Suporte jurídico e administrativo", texto: "Advogados à disposição do cliente em todas as transações." },
  { Icone: IconeChave, titulo: "Despachante próprio", texto: "Emissão de todas as certidões, sem o cliente correr atrás de cartório." },
  { Icone: IconeCalendario, titulo: "Financiamento", texto: "Acompanhamento do processo de crédito do início à assinatura." },
  { Icone: IconeEquipe, titulo: "Corretores do bairro", texto: "Profissionais que conhecem o Vila da Serra e a região rua por rua." },
  { Icone: IconeSeguranca, titulo: "Segurança do começo ao fim", texto: "Cada etapa documentada e explicada, da proposta ao registro." },
  { Icone: IconeFavorito, titulo: "Pós-venda", texto: "A joia da casa: seguimos junto depois da chave na mão." },
];

const VALORES = ["Transparência", "Respeito", "Segurança", "Ousadia", "Inovação", "Fidelidade", "Comprometimento"];

const SobrePage = () => {
  const reduce = useReducedMotion();
  const abertura = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: abertura, offset: ["start start", "end start"] });
  const retratoY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [0, 90]);
  const nomeX = useTransform(scrollYProgress, [0, 1], reduce ? ["0%", "0%"] : ["0%", "-12%"]);
  const linha = useRef<HTMLOListElement>(null);
  const { scrollYProgress: pLinha } = useScroll({ target: linha, offset: ["start 80%", "end 55%"] });

  useEffect(() => {
    document.title = `Nossa história · ${BRAND_LEGAL_NAME}`;
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      {/* Abertura */}
      <section ref={abertura} className="relative isolate overflow-hidden bg-ink text-paper">
        <motion.p
          aria-hidden
          style={{ x: nomeX }}
          className="pointer-events-none absolute bottom-[4%] left-0 -z-10 select-none whitespace-nowrap font-display text-[30vw] font-extralight uppercase leading-none tracking-[0.02em] text-transparent [-webkit-text-stroke:1px_rgba(248,247,244,0.12)] lg:text-[20vw]"
        >
          Mafuz Mafuz
        </motion.p>
        <div className="mx-auto grid max-w-[1280px] items-end gap-6 px-4 pt-32 md:grid-cols-[1.15fr_1fr] md:px-8 md:pt-40 lg:px-12">
          <div className="pb-10 md:pb-28">
            <div className="flex items-center gap-3 text-white/55">
              <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
              <span className="font-display text-[10px] uppercase tracking-[0.34em] md:text-[11px]">Nossa história · desde {MAFUZ_FACTS.since}</span>
            </div>
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
              className="mt-6 font-italico text-5xl italic leading-[1.02] md:text-7xl"
            >
              Uma imobiliária onde você é único.
            </motion.h1>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1, delay: 0.35 }}
              className="mt-8 max-w-lg text-[17px] leading-relaxed text-white/70"
            >
              A Mafuz Imóveis de Luxo é uma imobiliária de Nova Lima focada no imóvel que você procura, para comprar ou
              alugar, com atendimento pessoal do primeiro contato ao pós-venda.
            </motion.p>
          </div>
          <motion.div style={{ y: retratoY }} className="relative mx-auto w-full max-w-[500px]">
            <img src={retrato} alt="Fernando Mafuz, fundador da Mafuz Imóveis de Luxo" className="w-full [filter:drop-shadow(0_30px_60px_rgba(0,0,0,0.5))]" />
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-ink to-transparent" />
            <p className="absolute bottom-6 right-0 text-right font-display text-[10px] uppercase tracking-[0.3em] text-white/60">
              Fernando Mafuz
              <br />
              <span className="text-white/40">Fundador · {MAFUZ_FACTS.creci}</span>
            </p>
          </motion.div>
        </div>
      </section>

      {/* Trajetória */}
      <section className="py-20 md:py-32">
        <div className="mx-auto grid max-w-[1280px] gap-14 px-4 md:px-8 lg:grid-cols-[1fr_1.3fr] lg:gap-24 lg:px-12">
          <div className="lg:sticky lg:top-32 lg:self-start">
            <p className="font-display text-[10px] uppercase tracking-[0.34em] text-muted-foreground md:text-[11px]">Como nasceu</p>
            <h2 className="mt-5 font-display text-4xl font-extralight uppercase leading-[1.02] tracking-[0.04em] md:text-6xl">
              Do bairro
              <br />
              para a casa.
            </h2>
            <p className="mt-8 max-w-md text-[15px] leading-relaxed text-muted-foreground">
              Morador e apaixonado pelo Vila da Serra, Fernando viu o bairro crescer e apostou no que previu: o mercado
              imobiliário podia ser diferente, mais próximo e mais inovador.
            </p>
          </div>
          <ol ref={linha} className="relative">
            <span aria-hidden className="absolute left-[7px] top-2 h-[calc(100%-1rem)] w-px bg-border" />
            <motion.span aria-hidden style={{ scaleY: pLinha }} className="absolute left-[7px] top-2 h-[calc(100%-1rem)] w-px origin-top bg-foreground" />
            {TRAJETORIA.map((t, i) => (
              <motion.li
                key={t.titulo}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.7, delay: i * 0.05 }}
                className="relative grid grid-cols-[15px_minmax(0,1fr)] gap-8 pb-14 last:pb-0"
              >
                <span className="relative z-10 mt-2 h-[15px] w-[15px] border border-foreground bg-background" />
                <div>
                  <p className="font-italico text-3xl italic md:text-4xl">{t.ano}</p>
                  <h3 className="mt-3 font-display text-lg uppercase tracking-[0.12em]">{t.titulo}</h3>
                  <p className="mt-2 max-w-md text-[15px] leading-relaxed text-muted-foreground">{t.texto}</p>
                </div>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      {/* Frase */}
      <section className="relative isolate overflow-hidden bg-ink py-24 text-paper md:py-36">
        <img src={fotoCasa} alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full object-cover opacity-20 grayscale" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/60 via-ink/30 to-ink" />
        <motion.blockquote
          initial={{ opacity: 0, y: 20, filter: "blur(6px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true }}
          transition={{ duration: 1.1 }}
          className="mx-auto max-w-4xl px-4 text-center"
        >
          <p className="font-italico text-4xl italic leading-[1.1] md:text-6xl">
            Morar no imóvel sonhado é uma das etapas mais importantes da vida. Por isso o pós-venda é a nossa joia.
          </p>
          <footer className="mt-8 font-display text-[10px] uppercase tracking-[0.34em] text-white/55">Mafuz Imóveis de Luxo</footer>
        </motion.blockquote>
      </section>

      {/* Atendimento */}
      <section className="py-20 md:py-28">
        <div className="mx-auto max-w-[1280px] px-4 md:px-8 lg:px-12">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="font-display text-[10px] uppercase tracking-[0.34em] text-muted-foreground md:text-[11px]">Atendimento personalizado</p>
              <h2 className="mt-5 font-display text-3xl font-extralight uppercase leading-[1.05] tracking-[0.04em] md:text-5xl">
                Além das expectativas.
              </h2>
            </div>
          </div>
          <ul className="mt-12 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {SERVICOS.map(({ Icone, titulo, texto }, i) => (
              <motion.li
                key={titulo}
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.7, delay: i * 0.05 }}
                className="group flex flex-col gap-10 bg-background p-7 transition-colors hover:bg-muted/50 md:p-9"
              >
                <Icone size={30} traco={1} className="transition-transform duration-500 group-hover:-translate-y-1" />
                <div>
                  <h3 className="font-display text-base uppercase tracking-[0.12em]">{titulo}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{texto}</p>
                </div>
              </motion.li>
            ))}
          </ul>
        </div>
      </section>

      {/* Missão, visão, valores */}
      <section className="border-y border-border bg-stone/60">
        <div className="mx-auto grid max-w-[1280px] md:grid-cols-2">
          <div className="border-b border-border px-4 py-14 md:border-b-0 md:border-r md:px-8 md:py-20 lg:px-12">
            <p className="font-display text-[10px] uppercase tracking-[0.34em] text-muted-foreground">Missão</p>
            <p className="mt-6 font-italico text-3xl italic leading-tight md:text-4xl">
              Transformar o desejo de comprar ou alugar um imóvel numa experiência agradável, segura e transparente, do início ao fim.
            </p>
          </div>
          <div className="px-4 py-14 md:px-8 md:py-20 lg:px-12">
            <p className="font-display text-[10px] uppercase tracking-[0.34em] text-muted-foreground">Visão</p>
            <p className="mt-6 font-italico text-3xl italic leading-tight md:text-4xl">
              Ser referência: pensou em imóveis de luxo, pensou Mafuz Imóveis de Luxo.
            </p>
          </div>
        </div>
        <div className="overflow-hidden border-t border-border py-8 md:py-10" aria-label="Valores">
          <div className="mafuz-marquee flex w-max">
            {[0, 1].map((k) => (
              <div key={k} className="flex shrink-0 items-center" aria-hidden={k === 1}>
                {VALORES.map((v) => (
                  <span key={v} className="flex items-center">
                    <span className="texto-vazado whitespace-nowrap px-6 font-display text-[2.6rem] font-extralight uppercase leading-none tracking-[0.06em] md:px-10 md:text-[5rem]">
                      {v}
                    </span>
                    <MafuzMonogram className="h-5 w-5 shrink-0 text-muted-foreground/60" strokeWidth={4} />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <UnitsSection />

      <section className="bg-ink py-20 text-paper md:py-24">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start gap-8 px-4 md:flex-row md:items-end md:justify-between md:px-8 lg:px-12">
          <p className="max-w-2xl font-italico text-3xl italic leading-tight md:text-5xl">Vamos encontrar o seu próximo endereço?</p>
          <div className="flex flex-wrap gap-3">
            <a href={linkGabi(msgGeral())} target="_blank" rel="noopener noreferrer" className="inline-flex h-14 items-center gap-3 bg-paper px-7 font-display text-[11px] uppercase tracking-[0.24em] text-ink hover:bg-white">
              <IconeWhatsApp size={17} /> Falar com a Gabi
            </a>
            <Link to="/imoveis" className="inline-flex h-14 items-center gap-3 border border-white/30 px-7 font-display text-[11px] uppercase tracking-[0.24em] hover:border-white">
              Ver imóveis <IconeSeta size={14} />
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
};

export default SobrePage;
