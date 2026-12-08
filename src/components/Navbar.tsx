import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Menu, UserRound, X } from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import FocusModeToggle from "@/components/FocusModeToggle";
import { linkGabi, msgVisita } from "@/lib/mensagensGabi";
import { useAuth } from "@/contexts/AuthContext";
import { BRAND_AI_NAME, MAFUZ_FACTS } from "@/lib/brand";

/**
 * Navegação da MAFUZ.
 *
 * O monograma com MAFUZ embaixo fica no centro e é o botão de início.
 * Esquerda: Imóveis, Anunciar, Calculadora e Mapa. Direita: Gabi IA, Sobre nós, Minha conta e o tema.
 * Agendar visita (menu do celular) abre direto o WhatsApp.
 * Sobre o vídeo da home a barra nasce transparente; ao rolar, ganha fundo e fio.
 */

type Item = { label: string; to?: string; href?: string };

const ESQUERDA: Item[] = [
  { label: "Imóveis", to: "/imoveis" },
  { label: "Anunciar", to: "/venda-seu-imovel" },
  { label: "Calculadora", to: "/calculadora" },
  { label: "Mapa", to: "/buscar" },
];
const DIREITA_FIXA: Item[] = [
  { label: BRAND_AI_NAME, to: "/mercado" },
  { label: "Sobre nós", to: "/sobre" },
];

const Navbar = () => {
  const location = useLocation();
  const { user } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  const overHero = location.pathname === "/" && !scrolled && !open;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const tone = overHero || open ? "text-white" : "text-foreground";
  // Visitante: tela de entrada com a escolha entre cliente (WhatsApp) e equipe (administração ou corretor).
  const contaLink = user ? "/painel" : "/login";
  const contaRotulo = "Minha conta";
  const DIREITA: Item[] = [...DIREITA_FIXA, { label: contaRotulo, to: contaLink }];

  const linkClasse = (ativo = false) =>
    `nav-link relative inline-flex h-10 items-center whitespace-nowrap font-display text-[11px] uppercase tracking-[0.22em] transition-opacity ${tone} ${
      ativo ? "opacity-100 nav-link-ativo" : "opacity-75 hover:opacity-100"
    }`;

  const renderItem = (i: Item) =>
    (
      <NavLink key={i.label} to={i.to!} className={({ isActive }) => linkClasse(isActive)}>
        {i.label}
      </NavLink>
    );

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 safe-top transition-[background-color,border-color,backdrop-filter] duration-500 ${
          open
            ? "border-b border-transparent bg-transparent"
            : overHero
              ? "border-b border-white/10 bg-gradient-to-b from-black/35 to-transparent"
              : "border-b border-border bg-background/90 backdrop-blur-xl"
        }`}
      >
        <div className="mx-auto grid h-16 max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 md:h-[84px] md:px-8 lg:px-12">
          {/* Esquerda */}
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className={`-ml-2 inline-flex h-10 w-10 items-center justify-center lg:hidden ${tone}`}
              aria-label={open ? "Fechar menu" : "Abrir menu"}
              aria-expanded={open}
            >
              {open ? <X className="h-5 w-5" strokeWidth={1.5} /> : <Menu className="h-5 w-5" strokeWidth={1.5} />}
            </button>
            <nav className="hidden items-center gap-7 xl:gap-9 lg:flex" aria-label="Principal">
              {ESQUERDA.map(renderItem)}
            </nav>
          </div>

          {/* Centro: o logo é o botão de início */}
          <Link to="/" className={`group justify-self-center ${tone}`} aria-label="Mafuz, página inicial">
            <BrandLogo
              layout="stacked"
              variant={overHero || open ? "light" : "adaptive"}
              className="h-[50px] w-24 transition-transform duration-500 group-hover:scale-[1.04] md:h-[60px] md:w-28"
            />
          </Link>

          {/* Direita */}
          <div className="flex items-center justify-end gap-1 md:gap-2">
            <nav className="mr-3 hidden items-center gap-7 xl:gap-9 lg:flex" aria-label="Secundária">
              {DIREITA.map(renderItem)}
            </nav>
            <FocusModeToggle iconOnly className={`${tone} opacity-80 hover:opacity-100`} />
            <Link to={contaLink} aria-label={contaRotulo} className={`inline-flex h-10 w-10 items-center justify-center lg:hidden ${tone}`}>
              <UserRound className="h-5 w-5" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {open && (
          <motion.div
            key="menu"
            initial={{ clipPath: "inset(0 0 100% 0)" }}
            animate={{ clipPath: "inset(0 0 0% 0)" }}
            exit={{ clipPath: "inset(0 0 100% 0)" }}
            transition={{ duration: 0.55, ease: [0.76, 0, 0.24, 1] }}
            className="fixed inset-0 z-40 overflow-y-auto bg-ink px-6 pb-10 pt-24 text-paper lg:hidden"
          >
            <nav className="flex flex-col" aria-label="Menu">
              {([{ label: "Início", to: "/" }, ...ESQUERDA, ...DIREITA_FIXA, { label: "Agendar visita", href: linkGabi(msgVisita(null)) }, { label: contaRotulo, to: contaLink }] as Item[]).map((l, i) => (
                <motion.div key={l.label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + 0.05 * i }}>
                  {l.href ? (
                    <a
                      href={l.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setOpen(false)}
                      className="flex w-full items-baseline justify-between border-b border-white/10 py-5 text-left font-display text-2xl font-extralight uppercase tracking-[0.14em]"
                    >
                      {l.label}
                      <ArrowUpRight className="h-4 w-4 opacity-40" />
                    </a>
                  ) : (
                    <Link
                      to={l.to!}
                      className="flex items-baseline justify-between border-b border-white/10 py-5 font-display text-2xl font-extralight uppercase tracking-[0.14em]"
                    >
                      {l.label}
                      <ArrowUpRight className="h-4 w-4 opacity-40" />
                    </Link>
                  )}
                </motion.div>
              ))}
            </nav>
            <div className="mt-10 flex items-center justify-between text-[11px] uppercase tracking-[0.2em] text-white/45">
              <span>{MAFUZ_FACTS.creci}</span>
              <FocusModeToggle className="border-white/20 text-white/80" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </>
  );
};

export default Navbar;
