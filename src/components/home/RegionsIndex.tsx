import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useInView } from "framer-motion";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SectionHeader } from "@/components/home/Sections";
import { fetchPublishedProperties } from "@/lib/dbProperty";

/**
 * Regiões onde a MAFUZ atua, em carrossel: uma foto da própria carteira em
 * cada bairro, a contagem real de imóveis e o atalho para a listagem filtrada.
 * Arrasta no celular; setas e teclado no computador.
 */
const REGIOES: { nome: string; cidade: string; q: string; pagina?: string }[] = [
  { nome: "Vila da Serra", cidade: "Nova Lima", q: "Vila da Serra", pagina: "vila-da-serra" },
  { nome: "Alphaville Lagoa dos Ingleses", cidade: "Nova Lima", q: "Alphaville", pagina: "alphaville-lagoa-dos-ingleses" },
  { nome: "Belvedere", cidade: "Belo Horizonte", q: "Belvedere" },
  { nome: "Vale do Sereno", cidade: "Nova Lima", q: "Vale do Sereno", pagina: "vale-do-sereno" },
  { nome: "Lourdes", cidade: "Belo Horizonte", q: "Lourdes" },
  { nome: "Vale dos Cristais", cidade: "Nova Lima", q: "Vale dos Cristais" },
  { nome: "Savassi", cidade: "Belo Horizonte", q: "Savassi" },
  { nome: "Gran Royalle", cidade: "Lagoa Santa", q: "Gran Royalle" },
  { nome: "Santa Lúcia", cidade: "Belo Horizonte", q: "Santa Lúcia" },
  { nome: "Vila del Rey", cidade: "Nova Lima", q: "Vila del Rey" },
  { nome: "Sion", cidade: "Belo Horizonte", q: "Sion" },
  { nome: "Lagoa Santa", cidade: "Lagoa Santa", q: "Lagoa Santa" },
];

const contar = async (q: string): Promise<number> => {
  const like = `%${q}%`;
  const { count } = await supabase
    .from("properties")
    .select("id", { count: "exact", head: true })
    .eq("status", "published")
    .or(`neighborhood.ilike.${like},title.ilike.${like},city.ilike.${like}`);
  return count ?? 0;
};

const fotoDe = async (q: string): Promise<string | null> => {
  const { items } = await fetchPublishedProperties({ from: 0, to: 11, orderBy: "price", ascending: false, filters: { search: q, purpose: "sale" } });
  const comFoto = items.filter((p) => p.image && !p.image.includes("placeholder"));
  const residencial = /casa|cobertura|penthouse|house/i;
  return (comFoto.find((p) => residencial.test(`${p.type} ${p.title}`)) ?? comFoto[0])?.image ?? null;
};

const RegionsIndex = () => {
  const secao = useRef<HTMLElement>(null);
  const trilho = useRef<HTMLDivElement>(null);
  const perto = useInView(secao, { once: true, margin: "1400px" });
  const [dados, setDados] = useState<Record<string, { n?: number; foto?: string | null }>>({});
  const [podeVoltar, setPodeVoltar] = useState(false);
  const [podeAvancar, setPodeAvancar] = useState(true);

  useEffect(() => {
    if (!perto) return;
    let vivo = true;
    REGIOES.forEach(async (r) => {
      const [n, foto] = await Promise.all([contar(r.q).catch(() => 0), fotoDe(r.q).catch(() => null)]);
      if (vivo) setDados((d) => ({ ...d, [r.q]: { n, foto } }));
    });
    return () => {
      vivo = false;
    };
  }, [perto]);

  const atualizarSetas = () => {
    const el = trilho.current;
    if (!el) return;
    setPodeVoltar(el.scrollLeft > 8);
    setPodeAvancar(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  };

  const rolar = (dir: 1 | -1) => {
    const el = trilho.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>("[data-regiao]");
    el.scrollBy({ left: dir * ((card?.offsetWidth ?? 320) + 16) * 2, behavior: "smooth" });
  };

  return (
    <section ref={secao} className="overflow-hidden bg-background py-20 md:py-28">
      <div className="mx-auto max-w-[1440px] px-4 md:px-8 lg:px-12">
        <SectionHeader
          eyebrow="Regiões"
          title={
            <>
              Onde a Mafuz
              <br />
              conhece cada rua.
            </>
          }
        />
        <div className="mt-10 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => rolar(-1)}
            disabled={!podeVoltar}
            aria-label="Regiões anteriores"
            className="flex h-11 w-11 items-center justify-center border border-border transition-colors hover:border-foreground disabled:opacity-30"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => rolar(1)}
            disabled={!podeAvancar}
            aria-label="Próximas regiões"
            className="flex h-11 w-11 items-center justify-center border border-border transition-colors hover:border-foreground disabled:opacity-30"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={trilho}
        onScroll={atualizarSetas}
        tabIndex={0}
        aria-label="Carrossel de regiões"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") rolar(1);
          if (e.key === "ArrowLeft") rolar(-1);
        }}
        className="mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-4 scrollbar-hide focus:outline-none md:px-8 lg:px-[max(3rem,calc((100vw_-_1440px)/2_+_3rem))]"
      >
        {REGIOES.map((r, i) => {
          const d = dados[r.q] || {};
          return (
            <motion.div
              key={r.q}
              data-regiao
              initial={{ opacity: 0, x: 40 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.8, delay: Math.min(i, 4) * 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="w-[78vw] max-w-[360px] shrink-0 snap-start sm:w-[46vw] lg:w-[340px]"
            >
              <Link to={r.pagina ? `/bairros/${r.pagina}` : `/imoveis?q=${encodeURIComponent(r.q)}`} data-cursor="ver" className="group relative block aspect-[3/4] overflow-hidden bg-stone">
                {d.foto && (
                  <img
                    src={d.foto}
                    alt={`Imóvel da carteira MAFUZ em ${r.nome}`}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1600ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.07]"
                  />
                )}
                <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,9,0.1)_30%,rgba(10,10,9,0.82)_100%)]" />
                <span className="absolute left-5 top-5 font-display text-[11px] tabular-nums tracking-[0.2em] text-white/70">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                  <p className="font-display text-[10px] uppercase tracking-[0.3em] text-white/65">{r.cidade}</p>
                  <h3 className="mt-2 font-display text-2xl font-light uppercase leading-tight tracking-[0.06em] [text-wrap:balance]">{r.nome}</h3>
                  <div className="mt-4 flex items-center justify-between border-t border-white/25 pt-4 text-xs">
                    <span className="tabular-nums text-white/80">
                      {d.n === undefined ? "·" : d.n > 0 ? `${d.n} ${d.n === 1 ? "imóvel" : "imóveis"}` : "sob consulta"}
                    </span>
                    <span className="flex items-center gap-1.5 font-display uppercase tracking-[0.2em] transition-transform group-hover:translate-x-1">
                      Ver <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>

      <div className="mt-10 flex justify-center px-4">
        <Link
          to="/buscar"
          className="inline-flex h-12 items-center gap-2 border border-foreground/30 px-6 font-display text-[11px] uppercase tracking-[0.22em] transition-colors hover:bg-foreground hover:text-background"
        >
          Ver no mapa <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
};

export default RegionsIndex;
