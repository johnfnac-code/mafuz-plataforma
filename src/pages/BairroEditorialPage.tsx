import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import PropertyCard from "@/components/PropertyCard";
import { MafuzMonogram } from "@/components/BrandLogo";
import { fetchPublishedProperties } from "@/lib/dbProperty";
import type { Property } from "@/data/properties";
import { BAIRROS_EDITORIAIS, bairroEditorial, type BairroEditorial } from "@/data/bairrosEditoriais";
import { linkGabi, msgBairro } from "@/lib/mensagensGabi";
import { BRAND_LEGAL_NAME } from "@/lib/brand";
import {
  IconeCalendario, IconeCondominio, IconeJardim, IconeLocal, IconeSeguranca, IconeGourmet, IconeSeta, IconeWhatsApp, IconeChave,
} from "@/components/icones/IconesMafuz";

const ICONE: Record<BairroEditorial["vizinhanca"][number]["tema"], typeof IconeLocal> = {
  saude: IconeSeguranca,
  educacao: IconeCalendario,
  compras: IconeCondominio,
  natureza: IconeJardim,
  lazer: IconeGourmet,
  seguranca: IconeChave,
  acesso: IconeLocal,
};

/**
 * Página editorial de bairro: abertura com foto da carteira, a história em
 * dois parágrafos, quatro números com fonte, a vizinhança e os imóveis da
 * MAFUZ ali. Três bairros: Vila da Serra, Vale do Sereno e Alphaville.
 */
const BairroEditorialPage = () => {
  const { slug } = useParams();
  const b = bairroEditorial(slug);
  const reduce = useReducedMotion();
  const [imoveis, setImoveis] = useState<Property[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const { scrollY } = useScroll();
  const fotoY = useTransform(scrollY, [0, 800], reduce ? [0, 0] : [0, 160]);

  useEffect(() => {
    if (!b) return;
    document.title = `${b.nome} · ${BRAND_LEGAL_NAME}`;
    fetchPublishedProperties({ from: 0, to: 11, orderBy: "price", ascending: false, filters: { search: b.busca } })
      .then(({ items, count }) => {
        setImoveis(items);
        setTotal(count);
      })
      .catch(() => setImoveis([]));
  }, [b]);

  const capa = useMemo(() => {
    const comFoto = imoveis.filter((p) => p.image && !p.image.includes("placeholder"));
    return (comFoto.find((p) => /casa|cobertura/i.test(`${p.type} ${p.title}`)) ?? comFoto[0])?.image;
  }, [imoveis]);

  if (!b) return <Navigate to="/imoveis" replace />;
  const outros = BAIRROS_EDITORIAIS.filter((x) => x.slug !== b.slug);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      {/* Abertura */}
      <section className="relative isolate flex min-h-[78vh] items-end overflow-hidden bg-ink text-paper">
        <motion.div style={{ y: fotoY }} className="absolute inset-0 -z-10">
          {capa && <img src={capa} alt={`Imóvel da MAFUZ no ${b.nome}`} className="h-full w-full object-cover opacity-70" />}
        </motion.div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/40 to-ink/20" />
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-14 pt-40 md:px-8 md:pb-20 lg:px-12">
          <div className="flex items-center gap-3 text-white/60">
            <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
            <span className="font-display text-[10px] uppercase tracking-[0.34em] md:text-[11px]">Bairros · {b.cidade}</span>
          </div>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
            className="mt-6 max-w-4xl font-display text-5xl font-extralight uppercase leading-[0.95] tracking-[0.04em] md:text-8xl [text-wrap:balance]"
          >
            {b.nome}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, delay: 0.3 }}
            className="mt-6 font-italico text-2xl italic text-white/85 md:text-4xl"
          >
            {b.chamada}
          </motion.p>
        </div>
      </section>

      {/* Números */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-[1280px] grid-cols-2 lg:grid-cols-4">
          {b.numeros.map((n, i) => (
            <motion.div
              key={n.rotulo}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: i * 0.08 }}
              className={`px-4 py-10 md:px-8 lg:px-12 ${i % 2 ? "border-l" : ""} ${i >= 2 ? "border-t lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""} border-border`}
            >
              <p className="font-display text-3xl font-extralight tabular-nums md:text-4xl">{n.valor}</p>
              <p className="mt-3 text-xs leading-snug text-muted-foreground">{n.rotulo}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* História */}
      <section className="py-20 md:py-28">
        <div className="mx-auto grid max-w-[1280px] gap-10 px-4 md:px-8 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:px-12">
          <h2 className="font-display text-3xl font-extralight uppercase leading-[1.05] tracking-[0.04em] md:text-5xl">
            Morar no
            <br />
            {b.nome.split(" ").slice(0, 3).join(" ")}.
          </h2>
          <div className="space-y-6 text-[17px] leading-relaxed text-foreground/85 md:columns-1">
            {b.texto.map((t, i) => (
              <motion.p key={i} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7, delay: i * 0.1 }}>
                {t}
              </motion.p>
            ))}
          </div>
        </div>
      </section>

      {/* Vizinhança */}
      <section className="bg-stone/60 py-20 md:py-28">
        <div className="mx-auto max-w-[1280px] px-4 md:px-8 lg:px-12">
          <p className="font-display text-[10px] uppercase tracking-[0.34em] text-muted-foreground md:text-[11px]">A vizinhança</p>
          <ul className="mt-8 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-5">
            {b.vizinhanca.map((v, i) => {
              const Icone = ICONE[v.tema];
              return (
                <motion.li
                  key={v.titulo}
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.7, delay: i * 0.06 }}
                  className="flex flex-col gap-6 bg-background p-6"
                >
                  <Icone size={26} traco={1} />
                  <div>
                    <h3 className="font-display text-sm uppercase tracking-[0.16em]">{v.titulo}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{v.texto}</p>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Imóveis */}
      <section className="py-20 md:py-28">
        <div className="mx-auto max-w-[1440px] px-4 md:px-8 lg:px-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-display text-[10px] uppercase tracking-[0.34em] text-muted-foreground md:text-[11px]">Carteira MAFUZ</p>
              <h2 className="mt-4 font-display text-3xl font-extralight uppercase tracking-[0.04em] md:text-5xl">
                {total ? `${total.toLocaleString("pt-BR")} imóveis` : "Imóveis"} no bairro.
              </h2>
            </div>
            <Link
              to={`/imoveis?q=${encodeURIComponent(b.busca)}`}
              className="inline-flex h-12 items-center gap-2 border border-foreground/30 px-6 font-display text-[11px] uppercase tracking-[0.22em] hover:bg-foreground hover:text-background"
            >
              Ver todos <IconeSeta size={14} />
            </Link>
          </div>
          <div className="mt-12 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {imoveis.slice(0, 6).map((p, i) => (
              <PropertyCard key={p.id} property={p} index={i} />
            ))}
          </div>
        </div>
      </section>

      {/* Chamada */}
      <section className="bg-ink py-20 text-paper md:py-24">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start gap-8 px-4 md:flex-row md:items-end md:justify-between md:px-8 lg:px-12">
          <p className="max-w-2xl font-italico text-3xl italic leading-tight md:text-5xl">Quer morar no {b.nome}? A Gabi separa as opções para você.</p>
          <a
            href={linkGabi(msgBairro(b.nome))}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-14 shrink-0 items-center gap-3 bg-paper px-7 font-display text-[11px] uppercase tracking-[0.24em] text-ink hover:bg-white"
          >
            <IconeWhatsApp size={17} /> Falar com a Gabi
          </a>
        </div>
      </section>

      {/* Outros bairros e fontes */}
      <section className="border-b border-border py-14">
        <div className="mx-auto grid max-w-[1280px] gap-10 px-4 md:grid-cols-2 md:px-8 lg:px-12">
          <div>
            <p className="font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Outros bairros</p>
            <ul className="mt-4 divide-y divide-border border-y border-border">
              {outros.map((o) => (
                <li key={o.slug}>
                  <Link to={`/bairros/${o.slug}`} className="group flex items-center justify-between py-4 font-display text-lg font-light uppercase tracking-[0.1em]">
                    {o.nome}
                    <IconeSeta size={16} className="transition-transform group-hover:translate-x-1" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Fontes</p>
            <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
              {b.fontes.map((f) => (
                <li key={f.url}>
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-foreground hover:underline">
                    {f.nome}
                  </a>
                </li>
              ))}
              <li>Números consultados em setembro de 2026. Preço do m² é média de anúncios, não laudo de avaliação.</li>
            </ul>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
};

export default BairroEditorialPage;
