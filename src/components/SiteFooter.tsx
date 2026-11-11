import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import BrandLogo from "@/components/BrandLogo";
import { CONTACT } from "@/lib/contact";
import { BRAND_AI_NAME, MAFUZ_FACTS, MAFUZ_UNITS } from "@/lib/brand";
import { useAuth } from "@/contexts/AuthContext";
import { msgGeral, linkGabi } from "@/lib/mensagensGabi";
import { IconeInstagram, IconeSeta, IconeWhatsApp } from "@/components/icones/IconesMafuz";

/**
 * Rodapé da MAFUZ. Três andares:
 *  1. chamada em itálico + WhatsApp e Instagram;
 *  2. navegação em quatro colunas e as três unidades;
 *  3. assinatura com o MAFUZ gigante em letra vazada e os dados legais.
 */
const SiteFooter = () => {
  const { user } = useAuth();
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden bg-ink text-paper">
      <div className="mx-auto max-w-[1440px] px-4 md:px-8 lg:px-12">
        {/* 1 · Chamada */}
        <div className="grid items-center gap-10 border-b border-white/10 py-14 md:py-20 xl:grid-cols-[minmax(0,1fr)_auto]">
          <Link to="/" aria-label="Mafuz Imóveis de Luxo, página inicial" className="inline-flex w-fit">
            <BrandLogo layout="stacked" variant="light" className="h-24 w-32 md:h-28 md:w-36" />
          </Link>
          <div className="flex flex-col gap-3 sm:flex-row xl:justify-end">
            <a
              href={linkGabi(msgGeral())}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex h-14 items-center justify-between gap-6 whitespace-nowrap bg-paper px-6 text-ink transition-colors hover:bg-white"
            >
              <span className="flex items-center gap-3">
                <IconeWhatsApp size={18} />
                <span className="font-display text-[11px] uppercase tracking-[0.24em]">WhatsApp</span>
              </span>
              <span className="text-sm tabular-nums">{CONTACT.whatsappDisplay}</span>
            </a>
            {CONTACT.social.instagram && (
              <a
                href={CONTACT.social.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-14 items-center justify-between gap-6 whitespace-nowrap border border-white/25 px-6 transition-colors hover:border-white"
              >
                <span className="flex items-center gap-3">
                  <IconeInstagram size={18} />
                  <span className="font-display text-[11px] uppercase tracking-[0.24em]">Instagram</span>
                </span>
                <span className="text-sm text-white/70">@mafuzimoveisdeluxo</span>
              </a>
            )}
          </div>
        </div>

        {/* 2 · Navegação e unidades */}
        <div className="grid gap-12 border-b border-white/10 py-14 lg:grid-cols-[2fr_1.3fr]">
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-4">
            <FooterCol
              title="Imóveis"
              links={[
                { to: "/imoveis", label: "Todos os imóveis" },
                { to: "/imoveis?purpose=sale", label: "Comprar" },
                { to: "/imoveis?purpose=rent", label: "Alugar" },
                { to: "/buscar", label: "Mapa" },
              ]}
            />
            <FooterCol
              title="Bairros"
              links={[
                { to: "/bairros/vila-da-serra", label: "Vila da Serra" },
                { to: "/bairros/vale-do-sereno", label: "Vale do Sereno" },
                { to: "/bairros/alphaville-lagoa-dos-ingleses", label: "Alphaville" },
              ]}
            />
            <FooterCol
              title="Proprietários"
              links={[
                { to: "/venda-seu-imovel", label: "Anuncie na Mafuz" },
                { to: "/calculadora", label: "Quanto vale o seu imóvel" },
                { to: "/buscar-em-24h", label: "Curadoria em 24 horas" },
              ]}
            />
            <FooterCol
              title="A Mafuz"
              links={[
                { to: "/sobre", label: "Nossa história" },
                { to: "/mercado", label: BRAND_AI_NAME },
                { to: "/guia", label: "Guia do comprador" },
                { to: "/contato", label: "Contato" },
              ]}
            />
          </div>

          <ul className="divide-y divide-white/10 border-y border-white/10">
            {MAFUZ_UNITS.map((u) => (
              <li key={u.id} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-4">
                <div className="min-w-0">
                  <p className="font-display text-[9px] uppercase tracking-[0.32em] text-white/40">{u.role}</p>
                  <p className="mt-1 font-display text-base font-light uppercase tracking-[0.14em]">{u.name}</p>
                  <p className="mt-1 truncate text-xs text-white/50">{u.address} · {u.city}</p>
                </div>
                <a href={`tel:+${u.phoneDigits}`} className="flex items-center gap-2 text-sm tabular-nums text-white/75 transition-colors hover:text-white">
                  {u.phoneDisplay}
                  <IconeSeta size={13} className="transition-transform group-hover:translate-x-0.5" />
                </a>
              </li>
            ))}
          </ul>
        </div>

        {/* 3 · Assinatura */}
        <div className="relative pb-8 pt-10">
          <motion.p
            aria-hidden
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none select-none text-center font-display text-[25vw] font-extralight uppercase leading-[0.8] tracking-[0.02em] text-transparent [-webkit-text-stroke:1px_rgba(248,247,244,0.16)] lg:text-[21vw] 2xl:text-[300px]"
          >
            Mafuz
          </motion.p>
          <div className="mt-8 flex flex-col gap-4 text-[11px] uppercase tracking-[0.18em] text-white/40 md:flex-row md:items-center md:justify-between">
            <span>
              © {year} Mafuz Imóveis de Luxo · Vila da Serra Imóveis Ltda. · {MAFUZ_FACTS.creci}
            </span>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <span>{CONTACT.businessHours}</span>
              <a href={`mailto:${CONTACT.email}`} className="normal-case tracking-normal hover:text-white">{CONTACT.email}</a>
              <Link to="/institucional/privacidade" className="hover:text-white">Privacidade</Link>
              <Link to="/institucional/termos" className="hover:text-white">Termos</Link>
              <Link to={user ? "/painel" : "/login"} className="hover:text-white">
                {user ? "Painel" : "Área da equipe"}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};

const FooterCol = ({ title, links }: { title: string; links: { to: string; label: string }[] }) => (
  <div>
    <h4 className="font-display text-[10px] uppercase tracking-[0.3em] text-white/40">{title}</h4>
    <ul className="mt-5 space-y-3">
      {links.map((l) => (
        <li key={l.to}>
          <Link to={l.to} className="text-sm text-white/70 transition-colors hover:text-white">
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  </div>
);

export default SiteFooter;
