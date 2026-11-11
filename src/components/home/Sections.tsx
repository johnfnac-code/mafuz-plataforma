import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useInView, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { ArrowRight, ArrowUpRight, CheckCheck, ChevronLeft, Mic, Phone, Plus, Video } from "lucide-react";
import retrato from "@/assets/mafuz-retrato.webp";
import fotoCasa from "@/assets/hero-mafuz.jpg";
import BrandLogo, { MafuzMonogram } from "@/components/BrandLogo";
import { CONTACT } from "@/lib/contact";
import { BRAND_AI_NAME, MAFUZ_FACTS, MAFUZ_UNITS } from "@/lib/brand";

/* ─────────────────────────────────────────────────────────────
   Cabeçalho de seção: monograma, rótulo espaçado e título fino.
   Centralizado e sem texto de apoio embaixo, por decisão de marca.
   ───────────────────────────────────────────────────────────── */
export const SectionHeader = ({
  eyebrow,
  title,
  tone = "default",
}: {
  eyebrow: string;
  title: ReactNode;
  /** @deprecated os títulos não levam mais texto de apoio; o valor é ignorado. */
  aside?: ReactNode;
  tone?: "default" | "inverse";
}) => (
  <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.6 }}
      className={`flex items-center justify-center gap-3 ${tone === "inverse" ? "text-white/50" : "text-muted-foreground"}`}
    >
      <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
      <span className="font-display text-[10px] md:text-[11px] uppercase tracking-[0.32em]">{eyebrow}</span>
    </motion.div>
    <motion.h2
      initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      className="mt-5 font-display text-3xl md:text-5xl font-extralight uppercase leading-[1.05] tracking-[0.04em] [text-wrap:balance]"
    >
      {title}
    </motion.h2>
  </div>
);

const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.7 },
};

/* ─────────────────────────────────────────────────────────────
   Faixa em movimento: as regiões em letra vazada, bem devagar.
   ───────────────────────────────────────────────────────────── */
export const MarqueeBand = () => {
  const itens = ["Nova Lima", "Belo Horizonte", "Lagoa Santa", "Vila da Serra", "Alphaville", "Belvedere", "Lourdes"];
  const linha = (
    <div className="flex shrink-0 items-center">
      {itens.map((t) => (
        <span key={t} className="flex items-center">
          <span className="texto-vazado whitespace-nowrap px-6 font-display text-[3.2rem] font-extralight uppercase leading-none tracking-[0.06em] md:px-10 md:text-[6.5rem]">
            {t}
          </span>
          <MafuzMonogram className="h-5 w-5 shrink-0 text-muted-foreground/60 md:h-7 md:w-7" strokeWidth={4} />
        </span>
      ))}
    </div>
  );
  return (
    <section aria-hidden className="overflow-hidden border-y border-border bg-background py-8 md:py-12">
      <div className="mafuz-marquee flex w-max">
        {linha}
        {linha}
      </div>
    </section>
  );
};

/* ─────────────────────────────────────────────────────────────
   As três unidades, como cartões de visita: frente em tinta com
   o monograma em relevo, verso em papel com endereço e contatos.
   Inclinam com o cursor e viram ao passar o mouse (ou ao tocar).
   ───────────────────────────────────────────────────────────── */
type Unidade = (typeof MAFUZ_UNITS)[number];

const CartaoVisita = ({ u, i }: { u: Unidade; i: number }) => {
  const reduce = useReducedMotion();
  const [virado, setVirado] = useState(false);
  const [podeHover, setPodeHover] = useState(false);
  const rx = useSpring(0, { stiffness: 150, damping: 18 });
  const ry = useSpring(0, { stiffness: 150, damping: 18 });
  const brilhoX = useTransform(ry, [-8, 8], ["20%", "80%"]);
  const brilho = useTransform(brilhoX, (x) => `radial-gradient(120% 90% at ${x} 0%, rgba(255,255,255,0.14), transparent 55%)`);

  useEffect(() => {
    setPodeHover(window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  }, []);

  const mover = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || !podeHover) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    ry.set(px * 12);
    rx.set(-py * 10);
  };
  const sair = () => {
    rx.set(0);
    ry.set(0);
    if (podeHover) setVirado(false);
  };
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${u.address}, ${u.city}`)}`;

  return (
    <motion.div
      {...reveal}
      transition={{ duration: 0.8, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
      className="[perspective:1400px]"
    >
      <motion.div
        role="button"
        tabIndex={0}
        aria-label={`Cartão da unidade ${u.name}. ${virado ? "Mostrando endereço." : "Toque para ver endereço e telefone."}`}
        onPointerMove={mover}
        onPointerEnter={() => podeHover && setVirado(true)}
        onPointerLeave={sair}
        onClick={() => !podeHover && setVirado((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setVirado((v) => !v);
          }
        }}
        style={{ rotateX: rx, rotateY: ry }}
        className="relative aspect-[1.62/1] w-full cursor-pointer outline-none [transform-style:preserve-3d] focus-visible:ring-1 focus-visible:ring-foreground"
      >
        <motion.div
          animate={{ rotateY: virado ? 180 : 0 }}
          transition={{ duration: reduce ? 0 : 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 [transform-style:preserve-3d]"
        >
          {/* Frente */}
          <div
            className={`absolute inset-0 flex flex-col justify-between overflow-hidden bg-[#0f0f0e] p-6 text-[#f3f1ec] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6)] [backface-visibility:hidden] md:p-7 ${virado ? "pointer-events-none" : ""}`}
          >
            <motion.span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: brilho }} />
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 text-white/[0.06]">
              <MafuzMonogram className="h-full w-full" strokeWidth={1.2} />
            </span>
            <div className="relative flex items-start justify-between">
              <span className="font-display text-[9px] uppercase tracking-[0.34em] text-white/50">{u.role}</span>
              <MafuzMonogram className="h-6 w-6 [filter:drop-shadow(0_1px_0_rgba(255,255,255,0.25))]" strokeWidth={4} />
            </div>
            <div className="relative">
              <h3 className="font-display text-[26px] font-extralight uppercase leading-none tracking-[0.12em] md:text-3xl">{u.name}</h3>
              <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-3">
                <span className="font-display text-[9px] uppercase tracking-[0.42em] text-white/60">Mafuz · Imóveis de Luxo</span>
                <span className="font-display text-[9px] uppercase tracking-[0.24em] text-white/40">{podeHover ? "" : "Toque"}</span>
              </div>
            </div>
          </div>

          {/* Verso */}
          <div
            className={`absolute inset-0 flex flex-col justify-between border border-border bg-[#f6f4ef] p-6 text-[#111110] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.35)] [backface-visibility:hidden] [transform:rotateY(180deg)] md:p-7 ${virado ? "" : "pointer-events-none"}`}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="font-display text-[9px] uppercase tracking-[0.34em] text-black/45">{u.role} · {u.name}</p>
                <p className="mt-3 text-[13px] leading-snug">
                  {u.address}
                  <br />
                  {u.city}
                </p>
              </div>
              <MafuzMonogram className="h-5 w-5 shrink-0" strokeWidth={4} />
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-black/10 pt-3 text-[12px]">
              <a href={`tel:+${u.phoneDigits}`} onClick={(e) => e.stopPropagation()} className="tabular-nums underline-offset-4 hover:underline">
                {u.phoneDisplay}
              </a>
              <a href={mapa} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 font-display text-[10px] uppercase tracking-[0.2em] hover:underline">
                Como chegar <ArrowUpRight className="h-3 w-3" />
              </a>
              {CONTACT.social.instagram && (
                <a href={CONTACT.social.instagram} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-black/55 hover:text-black">
                  @mafuzimoveisdeluxo
                </a>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
};

export const UnitsSection = () => (
  <section className="bg-stone/60 py-20 md:py-28">
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 lg:px-12">
      <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <motion.div {...reveal}>
          <BrandLogo layout="stacked" className="h-[72px] w-24 md:h-[84px] md:w-28" />
        </motion.div>
        <motion.h2
          initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.9, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="mt-8 font-display text-3xl font-extralight uppercase leading-[1.05] tracking-[0.04em] md:text-5xl [text-wrap:balance]"
        >
          Três endereços,
          <br />
          um mesmo padrão.
        </motion.h2>
      </div>
      <div className="mt-14 grid gap-6 md:grid-cols-3 md:gap-8">
        {MAFUZ_UNITS.map((u, i) => (
          <CartaoVisita key={u.id} u={u} i={i} />
        ))}
      </div>
    </div>
  </section>
);

/* ─────────────────────────────────────────────────────────────
   Anuncie na Mafuz: captação de proprietários.
   Título fixo à esquerda; as três etapas descem à direita com um
   fio que se desenha conforme a rolagem.
   ───────────────────────────────────────────────────────────── */
export const SellSection = () => {
  const steps = [
    { t: "Avaliação", d: "Preço estudado com os imóveis comparáveis da região e a liquidez do seu bairro." },
    { t: "Apresentação", d: "Fotografia profissional, vídeo e ficha completa no site." },
    { t: "Negociação", d: "Um corretor dedicado filtra interessados, acompanha as visitas e conduz a proposta até o registro." },
  ];
  const lista = useRef<HTMLOListElement>(null);
  const secao = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: lista, offset: ["start 80%", "end 60%"] });
  const fio = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const { scrollYProgress: pSecao } = useScroll({ target: secao, offset: ["start end", "end start"] });
  const fundoY = useTransform(pSecao, [0, 1], reduce ? ["0%", "0%"] : ["-8%", "8%"]);

  return (
    <section ref={secao} className="relative isolate overflow-hidden bg-ink py-20 text-paper md:py-32">
      {/* Banner ao fundo: a casa em tom de grafite, bem discreta, com um fio de horizonte */}
      <motion.div aria-hidden style={{ y: fundoY }} className="pointer-events-none absolute inset-[-10%_0] -z-10">
        <img src={fotoCasa} alt="" loading="lazy" className="h-full w-full object-cover opacity-[0.16] grayscale" />
      </motion.div>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,hsl(var(--ink))_0%,hsl(var(--ink)/0.92)_38%,hsl(var(--ink)/0.55)_100%)]" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-ink to-transparent" />
      <div aria-hidden className="pointer-events-none absolute right-6 top-8 -z-10 hidden font-display text-[11px] uppercase tracking-[0.5em] text-white/25 lg:block [writing-mode:vertical-rl]">
        Venda · Locação · Nova Lima · Belo Horizonte
      </div>
      <div className="mx-auto grid max-w-[1280px] gap-14 px-4 md:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-24 lg:px-12">
        <div className="text-center lg:sticky lg:top-32 lg:self-start lg:text-left">
          <div className="flex items-center justify-center gap-3 text-white/50 lg:justify-start">
            <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
            <span className="font-display text-[10px] md:text-[11px] uppercase tracking-[0.32em]">Para proprietários</span>
          </div>
          <motion.h2
            initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
            whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            viewport={{ once: true }}
            transition={{ duration: 0.9 }}
            className="mt-5 font-display text-4xl font-extralight uppercase leading-[1.02] tracking-[0.04em] md:text-6xl"
          >
            Anuncie
            <br />
            na Mafuz.
          </motion.h2>
          <div className="mt-10 flex flex-wrap justify-center gap-3 lg:justify-start">
            <Link
              to="/venda-seu-imovel"
              className="group inline-flex h-12 items-center gap-2 bg-paper px-6 font-display text-[11px] uppercase tracking-[0.24em] text-ink hover:bg-white"
            >
              Solicitar avaliação <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <a
              href={`${CONTACT.whatsappLink}?text=${encodeURIComponent("Olá! Quero anunciar meu imóvel na Mafuz.")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center border border-white/30 px-6 font-display text-[11px] uppercase tracking-[0.24em] hover:border-white"
            >
              Conversar pelo WhatsApp
            </a>
          </div>
        </div>

        <ol ref={lista} className="relative">
          <span className="absolute left-[19px] top-2 h-[calc(100%-1rem)] w-px bg-white/10 md:left-[23px]" aria-hidden />
          <motion.span
            style={{ scaleY: fio }}
            className="absolute left-[19px] top-2 h-[calc(100%-1rem)] w-px origin-top bg-white md:left-[23px]"
            aria-hidden
          />
          {steps.map((s, i) => (
            <motion.li
              key={s.t}
              {...reveal}
              transition={{ duration: 0.7, delay: i * 0.1 }}
              className="relative flex gap-6 pb-14 last:pb-0 md:gap-8"
            >
              <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center border border-white/30 bg-ink/90 font-display text-xs tabular-nums md:h-12 md:w-12">
                0{i + 1}
              </span>
              <div className="pt-1.5 md:pt-2.5">
                <h3 className="font-display text-2xl font-light uppercase tracking-[0.1em] md:text-3xl">{s.t}</h3>
                <p className="mt-3 max-w-md text-[15px] leading-relaxed text-white/60">{s.d}</p>
              </div>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
};

/* ─────────────────────────────────────────────────────────────
   Gabi IA: a conversa se escreve sozinha quando entra na tela,
   com os "três pontinhos" antes de cada resposta dela.
   ───────────────────────────────────────────────────────────── */
const CONVERSA = [
  { from: "client", text: "Oi! Procuro uma casa em condomínio em Nova Lima, 4 suítes.", hora: "10:21" },
  { from: "gabi", text: "Olá! Sou a Gabi, da Mafuz. Tem preferência de região: Alphaville, Vila del Rey ou Vale dos Cristais?", hora: "10:21" },
  { from: "client", text: "Alphaville. Quero área de lazer boa para as crianças.", hora: "10:22" },
  { from: "gabi", text: "Perfeito. E qual faixa de valor você tem em mente?", hora: "10:22" },
  { from: "client", text: "Até uns R$ 5 milhões.", hora: "10:23" },
  { from: "gabi", foto: true, text: "Casa · Alphaville Lagoa dos Ingleses\n5 suítes · 980 m² · piscina e espaço gourmet", hora: "10:23" },
  { from: "gabi", text: "Separei esta para você: lazer completo no condomínio e jardim amplo para as crianças.", hora: "10:23" },
  { from: "client", text: "Linda! Dá para visitar no sábado?", hora: "10:24" },
  { from: "gabi", text: "Claro. Sábado às 10h ou às 15h, qual fica melhor?", hora: "10:24" },
  { from: "client", text: "10h, perfeito.", hora: "10:25" },
  { from: "gabi", text: "Combinado! A Marcella, corretora da Mafuz, confirma com você por aqui. Até sábado.", hora: "10:25" },
] as const;

const Digitando = () => (
  <div className="flex w-16 items-center justify-center gap-1 rounded-2xl rounded-tl-sm bg-white px-4 py-3 dark:bg-[#262625]" aria-label="Gabi digitando">
    {[0, 1, 2].map((i) => (
      <motion.span
        key={i}
        className="h-1.5 w-1.5 rounded-full bg-foreground/60"
        animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
        transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
      />
    ))}
  </div>
);

export const GabiSection = () => {
  const caixa = useRef<HTMLDivElement>(null);
  const visivel = useInView(caixa, { once: true, margin: "-120px" });
  const reduce = useReducedMotion();
  const [mostradas, setMostradas] = useState(0);
  const [digitando, setDigitando] = useState(false);
  const rolo = useRef<HTMLDivElement>(null);

  // A conversa é mais longa que a tela: acompanha a última mensagem, como no app.
  useEffect(() => {
    const el = rolo.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [mostradas, digitando, reduce]);

  useEffect(() => {
    if (!visivel) return;
    if (reduce) {
      setMostradas(CONVERSA.length);
      return;
    }
    let cancelado = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = 400;
    CONVERSA.forEach((m, i) => {
      if (m.from === "gabi") {
        timers.push(setTimeout(() => !cancelado && setDigitando(true), t));
        t += 1300;
      }
      timers.push(
        setTimeout(() => {
          if (cancelado) return;
          setDigitando(false);
          setMostradas(i + 1);
        }, t),
      );
      t += 1100;
    });
    return () => {
      cancelado = true;
      timers.forEach(clearTimeout);
    };
  }, [visivel, reduce]);

  return (
    <section className="bg-background py-20 md:py-28">
      <div className="mx-auto grid max-w-[1180px] items-center gap-14 px-4 md:px-8 lg:grid-cols-2 lg:gap-20">
        <div className="text-center lg:text-left">
          <div className="flex items-center justify-center gap-3 text-muted-foreground lg:justify-start">
            <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
            <span className="font-display text-[10px] md:text-[11px] uppercase tracking-[0.32em]">{BRAND_AI_NAME}</span>
          </div>
          <motion.h2
            initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
            whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            viewport={{ once: true }}
            transition={{ duration: 0.9 }}
            className="mt-5 font-display text-3xl font-extralight uppercase leading-[1.05] tracking-[0.04em] md:text-5xl"
          >
            Atendimento a
            <br />
            qualquer hora.
          </motion.h2>
          <div className="mt-10 flex flex-wrap justify-center gap-3 lg:justify-start">
            <Link
              to="/mercado"
              className="group inline-flex h-12 items-center gap-2 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.24em] text-background hover:bg-graphite"
            >
              Conversar com a Gabi <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <a
              href={`${CONTACT.whatsappLink}?text=${encodeURIComponent("Olá, Gabi! Vim pelo site da Mafuz.")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center gap-2 border border-foreground/25 px-6 font-display text-[11px] uppercase tracking-[0.24em] hover:border-foreground"
            >
              WhatsApp <ArrowUpRight className="h-4 w-4" />
            </a>
          </div>
        </div>

        <motion.div ref={caixa} {...reveal} className="relative mx-auto flex w-full max-w-[330px] flex-col items-center">
          {/* Telefone */}
          <div className="relative w-full rounded-[3rem] border-[11px] border-[#0b0b0a] bg-[#0b0b0a] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.55)] ring-1 ring-black/10 dark:ring-white/10">
            <div className="absolute left-1/2 top-2 z-20 h-[26px] w-[96px] -translate-x-1/2 rounded-full bg-black" aria-hidden />
            <div className="relative flex h-[600px] flex-col overflow-hidden rounded-[2.35rem] bg-[#efece6] dark:bg-[#161615]">
              {/* barra de status */}
              <div className="flex h-11 items-end justify-between px-7 pb-1 text-[12px] font-semibold tabular-nums text-foreground">
                <span>10:22</span>
                <span className="flex items-center gap-1" aria-hidden>
                  <span className="h-2.5 w-4 rounded-[2px] border border-current p-[1px]"><span className="block h-full w-3/4 bg-current" /></span>
                </span>
              </div>
              {/* cabeçalho da conversa */}
              <div className="flex items-center gap-2.5 border-b border-black/5 bg-[#f7f5f1] px-3 py-2.5 dark:border-white/5 dark:bg-[#1c1c1b]">
                <ChevronLeft className="h-5 w-5 text-foreground/60" />
                <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-ink text-paper">
                  <MafuzMonogram className="h-4 w-4" strokeWidth={6} />
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-[13px] font-semibold">Gabi · Mafuz</div>
                  <div className="text-[11px] text-muted-foreground">{digitando ? "digitando…" : "online"}</div>
                </div>
                <Video className="h-4 w-4 text-foreground/55" />
                <Phone className="ml-3 h-4 w-4 text-foreground/55" />
              </div>
              {/* mensagens */}
              <div ref={rolo} className="flex flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3 py-4 scrollbar-hide">
                <span className="mx-auto mb-1 shrink-0 rounded-md bg-white/70 px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground dark:bg-white/5">Hoje</span>
                <AnimatePresence initial={false}>
                  {CONVERSA.slice(0, mostradas).map((m, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 10, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.35 }}
                      className={`max-w-[82%] shrink-0 rounded-2xl px-3 py-2 text-[13px] leading-snug shadow-[0_1px_1px_rgba(0,0,0,0.06)] ${
                        m.from === "gabi"
                          ? "rounded-tl-sm bg-white text-[#111110] dark:bg-[#262625] dark:text-[#f0efeb]"
                          : "ml-auto rounded-tr-sm bg-[#1f1f1d] text-[#f5f3ee] dark:bg-[#3a3a37]"
                      }`}
                    >
                      {"foto" in m && m.foto && (
                        <img src={fotoCasa} alt="" className="-mx-1 -mt-0.5 mb-1.5 aspect-[4/3] w-[calc(100%+0.5rem)] max-w-none rounded-xl object-cover" />
                      )}
                      <span className="whitespace-pre-line">{m.text}</span>
                      <span className={`mt-0.5 flex items-center justify-end gap-1 text-[10px] tabular-nums ${m.from === "gabi" ? "text-black/40 dark:text-white/40" : "text-white/50"}`}>
                        {m.hora}
                        {m.from === "client" && <CheckCheck className="h-3 w-3 text-sky-400" />}
                      </span>
                    </motion.div>
                  ))}
                  {digitando && (
                    <motion.div key="digitando" className="shrink-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      <Digitando />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              {/* campo de mensagem */}
              <div className="flex items-center gap-2 bg-[#f7f5f1] px-3 pb-5 pt-2 dark:bg-[#1c1c1b]">
                <Plus className="h-5 w-5 text-foreground/50" />
                <div className="h-9 flex-1 rounded-full border border-black/10 bg-white px-4 text-[13px] leading-9 text-muted-foreground dark:border-white/10 dark:bg-[#262625]">Mensagem</div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-paper">
                  <Mic className="h-4 w-4" />
                </span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

/** Mantido para páginas internas que ainda mostram os números da casa. */
export const FactsBand = () => {
  const facts = [
    { value: MAFUZ_FACTS.contracts, label: "Contratos assinados" },
    { value: MAFUZ_FACTS.salesVolume, label: "Em vendas realizadas" },
    { value: String(MAFUZ_FACTS.since), label: "Desde" },
    { value: "3", label: "Unidades em Minas" },
  ];
  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto grid max-w-[1440px] grid-cols-2 md:grid-cols-4">
        {facts.map((f, i) => (
          <div
            key={f.label}
            className={`px-4 py-8 md:px-8 md:py-12 lg:px-12 ${i % 2 === 1 ? "border-l" : ""} ${i >= 2 ? "border-t md:border-t-0" : ""} ${
              i === 2 ? "md:border-l" : ""
            } border-border`}
          >
            <div className="font-display text-3xl md:text-5xl font-extralight tabular-nums tracking-[0.02em]">{f.value}</div>
            <div className="mt-2 font-display text-[10px] md:text-[11px] uppercase tracking-[0.28em] text-muted-foreground">{f.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
};

/* ─────────────────────────────────────────────────────────────
   Assinatura: o retrato da Mafuz, recortado, sobre o nome em
   letra vazada. A frase é curta de propósito.
   ───────────────────────────────────────────────────────────── */
export const AssinaturaSection = () => {
  const bloco = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: bloco, offset: ["start end", "end start"] });
  const reduce = useReducedMotion();
  const nomeX = useTransform(scrollYProgress, [0, 1], reduce ? ["0%", "0%"] : ["6%", "-10%"]);
  const fotoY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [40, -30]);

  return (
    <section ref={bloco} className="relative isolate overflow-hidden bg-ink text-paper">
      {/* nome ao fundo */}
      <motion.div
        style={{ x: nomeX }}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-[8%] -z-10 select-none whitespace-nowrap text-center font-display text-[34vw] font-extralight uppercase leading-none tracking-[0.04em] text-transparent [-webkit-text-stroke:1px_rgba(248,247,244,0.14)] lg:text-[22vw]"
      >
        Mafuz
      </motion.div>

      <div className="mx-auto grid max-w-[1280px] items-end gap-10 px-4 pt-20 md:grid-cols-[1.1fr_1fr] md:px-8 md:pt-28 lg:px-12">
        <div className="pb-4 text-center md:pb-28 md:text-left">
          <div className="flex items-center justify-center gap-3 text-white/50 md:justify-start">
            <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
            <span className="font-display text-[10px] uppercase tracking-[0.32em] md:text-[11px]">Quem assina</span>
          </div>
          <motion.h2
            initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
            whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            viewport={{ once: true }}
            transition={{ duration: 0.9 }}
            className="mt-5 font-italico text-5xl font-light italic leading-[1.02] md:text-7xl"
          >
            Cada imóvel,
            <br />
            um olhar pessoal.
          </motion.h2>
          <div className="mt-10 flex flex-wrap justify-center gap-3 md:justify-start">
            <Link
              to="/sobre"
              className="group inline-flex h-12 items-center gap-2 bg-paper px-6 font-display text-[11px] uppercase tracking-[0.24em] text-ink hover:bg-white"
            >
              Conheça a Mafuz <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <span className="inline-flex h-12 items-center px-2 font-display text-[11px] uppercase tracking-[0.24em] text-white/60">
              Desde {MAFUZ_FACTS.since} · {MAFUZ_FACTS.creci}
            </span>
          </div>
        </div>

        <motion.div style={{ y: fotoY }} className="relative mx-auto w-full max-w-[520px]">
          <img
            src={retrato}
            alt="Mafuz, fundador da Mafuz Imóveis de Luxo"
            loading="lazy"
            className="relative w-full [filter:drop-shadow(0_30px_60px_rgba(0,0,0,0.45))]"
          />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-ink to-transparent" aria-hidden />
        </motion.div>
      </div>
    </section>
  );
};
