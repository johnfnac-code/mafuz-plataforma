import { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import Comparador from "@/components/Comparador";
import { filtrosAtuais, ouvirFiltros, type FiltrosHome } from "@/lib/filtrosHome";
import { IconeComparar } from "@/components/icones/IconesMafuz";
import { Link, useNavigate } from "react-router-dom";
import { abrirFicha, prefetchFicha } from "@/lib/transicao";
import { motion } from "framer-motion";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import SmartImage from "@/components/SmartImage";
import { SectionHeader } from "@/components/home/Sections";
import { fetchPublishedProperties } from "@/lib/dbProperty";
import type { Property } from "@/data/properties";

/**
 * Seleção da carteira: sempre 9 imóveis em cartões iguais (grade 3 × 3).
 * No celular, carrossel com encaixe. Um imóvel por bairro sempre que possível,
 * para a seleção não repetir o mesmo prédio; se faltar, completa com os seguintes.
 */
const QUANTIDADE = 9;

const escolher = (itens: Property[], soResidencial = true): Property[] => {
  const residencial = soResidencial ? /casa|apartamento|cobertura|penthouse|house|apartment/i : /./;
  const bairros = new Set<string>();
  const out: Property[] = [];
  for (const p of itens) {
    if (!p.image || p.image.includes("placeholder")) continue;
    if (!residencial.test(`${p.type} ${p.title}`)) continue;
    const bairro = (p.location || "").split(",")[0].trim().toLowerCase();
    if (bairros.has(bairro)) continue;
    bairros.add(bairro);
    out.push(p);
    if (out.length >= QUANTIDADE) break;
  }
  // Completa até 9 com os demais (sem repetir imóvel nem foto).
  const fotos = new Set(out.map((p) => p.image));
  for (const p of itens) {
    if (out.length >= QUANTIDADE) break;
    if (!p.image || p.image.includes("placeholder") || out.includes(p) || fotos.has(p.image)) continue;
    fotos.add(p.image);
    out.push(p);
  }
  return out.slice(0, QUANTIDADE);
};

const specs = (p: Property) =>
  [
    p.bedrooms > 0 && `${p.bedrooms} ${p.bedrooms === 1 ? "quarto" : "quartos"}`,
    p.area > 0 && `${Math.round(p.area).toLocaleString("pt-BR")} m²`,
  ]
    .filter(Boolean)
    .join(" · ");

const Peca = ({ p, i, grande = false }: { p: Property; i: number; grande?: boolean }) => {
  const navigate = useNavigate();
  return (
  <motion.div
    initial={{ opacity: 0, y: 30 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: "-60px" }}
    transition={{ duration: 0.8, delay: (i % 3) * 0.08, ease: [0.22, 1, 0.36, 1] }}
    className="h-full"
  >
    <Link
      to={`/imovel/${p.id}`}
      onMouseEnter={prefetchFicha}
      onClick={(e) => abrirFicha(e, navigate, `/imovel/${p.id}`, { previa: { id: p.id, title: p.title, image: p.image, price: p.price, location: p.location } })}
      className="group relative block h-full overflow-hidden bg-stone"
    >
      <div className="absolute inset-0 transition-transform duration-[1400ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]">
        <SmartImage src={p.image} alt={p.title} wrapperClassName="h-full w-full" className="h-full w-full object-cover" />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,9,0)_40%,rgba(10,10,9,0.78)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 text-white md:p-7">
        <div className="min-w-0">
          <p className="font-display text-[10px] uppercase tracking-[0.28em] text-white/70">
            {[p.code && `Cód. ${p.code}`, (p.location || "").split(",").slice(0, 2).join(",")].filter(Boolean).join(" · ")}
          </p>
          <h3
            className={`mt-2 font-display font-light uppercase leading-tight tracking-[0.06em] [text-wrap:balance] ${
              grande ? "text-xl md:text-3xl" : "text-lg md:text-xl"
            } line-clamp-2`}
          >
            {p.title}
          </h3>
          <p className="mt-2 text-sm text-white/75 tabular-nums">
            {[p.price, specs(p)].filter(Boolean).join("  ·  ")}
          </p>
        </div>
        <span className="flex h-11 w-11 shrink-0 translate-y-2 items-center justify-center border border-white/40 opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>
    </Link>
  </motion.div>
  );
};

const FeaturedEditorial = () => {
  const [itens, setItens] = useState<Property[] | null>(null);
  const [filtros, setFiltros] = useState<FiltrosHome>(filtrosAtuais());
  const [comparar, setComparar] = useState(false);

  useEffect(() => ouvirFiltros(setFiltros), []);

  useEffect(() => {
    let vivo = true;
    setItens(null);
    const pedido = filtros
      ? fetchPublishedProperties({ from: 0, to: 59, orderBy: "price", ascending: false, filters: filtros.filtros })
      : fetchPublishedProperties({ from: 0, to: 79, orderBy: "price", ascending: false, filters: { purpose: "sale" } });
    pedido
      .then(({ items }) => vivo && setItens(escolher(items, !filtros)))
      .catch(() => vivo && setItens([]));
    return () => {
      vivo = false;
    };
  }, [filtros]);

  return (
    <section id="imoveis" className="bg-background py-16 md:py-24">
      <div className="mx-auto max-w-[1440px] px-4 md:px-8 lg:px-12">
        <AnimatePresence mode="wait">
          <motion.div key={filtros ? filtros.resumo : "selecao"} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.4 }}>
            {filtros ? (
              <SectionHeader eyebrow={`Para a sua busca · ${filtros.resumo}`} title="Selecionados para você." />
            ) : (
              <SectionHeader eyebrow="Seleção Mafuz" title="Imóveis em destaque." />
            )}
          </motion.div>
        </AnimatePresence>
        {filtros && itens && itens.length === 0 && (
          <p className="mt-10 text-center text-sm text-muted-foreground">Nenhum imóvel com esses filtros agora. A Gabi pode buscar para você na carteira completa.</p>
        )}

        {/* Grade 3 × 3, cartões iguais */}
        <div className="mt-12 hidden gap-5 md:grid md:grid-cols-2 lg:grid-cols-3">
          {(itens ?? Array.from({ length: QUANTIDADE }).map(() => null)).map((p, i) => (
            <div key={p?.id ?? `sk-${i}`} className="aspect-[4/5] lg:aspect-[5/6]">
              {p ? <Peca p={p} i={i} /> : <div className="h-full animate-pulse bg-stone" />}
            </div>
          ))}
        </div>

        {/* Celular e tablet: carrossel com encaixe */}
        <div className="-mx-4 mt-10 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 scrollbar-hide md:hidden">
          {(itens ?? Array.from({ length: 3 }).map(() => null)).map((p, i) => (
            <div key={p?.id ?? `skm-${i}`} className="aspect-[4/5] w-[82vw] max-w-[380px] shrink-0 snap-center">
              {p ? <Peca p={p} i={i} /> : <div className="h-full animate-pulse bg-stone" />}
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => setComparar(true)}
            className="group inline-flex h-12 items-center gap-3 bg-foreground px-7 font-display text-[11px] uppercase tracking-[0.24em] text-background transition-colors hover:bg-graphite"
          >
            <IconeComparar size={16} /> Comparar imóveis
          </button>
          <Link
            to="/imoveis"
            className="group inline-flex h-12 items-center gap-3 border border-foreground px-7 font-display text-[11px] uppercase tracking-[0.24em] transition-colors hover:bg-foreground hover:text-background"
          >
            Ver toda a carteira <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
      <Comparador aberto={comparar} onFechar={() => setComparar(false)} sugestoes={itens ?? []} />
    </section>
  );
};

export default FeaturedEditorial;
