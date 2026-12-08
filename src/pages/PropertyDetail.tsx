import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import PropertyLocationMap from "@/components/PropertyLocationMap";
import SimilarProperties from "@/components/SimilarProperties";
import PropertyJsonLd from "@/components/PropertyJsonLd";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import Comparador, { adicionarAComparacao } from "@/components/Comparador";
import GaleriaTelaCheia from "@/components/imovel/GaleriaTelaCheia";
import ModoApresentacao from "@/components/imovel/ModoApresentacao";
import { MafuzMonogram } from "@/components/BrandLogo";
import { useFavorites } from "@/hooks/useFavorites";
import { useAuth } from "@/contexts/AuthContext";
import { useTrackPropertyView } from "@/hooks/useTrackPropertyView";
import { trackPropertyAccess } from "@/lib/propertyAccess";
import { getPropertyById, type Property } from "@/data/properties";
import { fetchDbProperty, fetchDbPropertyByCodigo, isCodigoImoview, isUuid } from "@/lib/dbProperty";
import { CONTACT } from "@/lib/contact";
import { MAFUZ_FACTS } from "@/lib/brand";
import { linkGabi, msgImovel, msgVisita } from "@/lib/mensagensGabi";
import { usePrecoReduzido, useVideoGabi, brl as brlGabi } from "@/lib/gabiPublico";
import { imagemCdn } from "@/lib/imagemOtimizada";
import {
  IconeApresentar, IconeArea, IconeBanheiros, IconeChave, IconeComparar, IconeCompartilhar, IconeCondominio, IconeFavorito,
  IconeGaleria, IconeGourmet, IconeInstagram, IconeJardim, IconeLocal, IconeMobiliado, IconePet, IconePiscina, IconePlanta,
  IconeQuartos, IconeSeguranca, IconeSeta, IconeSuites, IconeVagas, IconeVista, IconeWhatsApp, IconeCalendario,
} from "@/components/icones/IconesMafuz";

/**
 * Ficha do imóvel MAFUZ: uma apresentação da casa.
 * Galeria em mosaico logo na abertura, o essencial em uma linha, a casa contada
 * em texto, os destaques com ícones da marca, a ficha técnica, o mapa e um
 * cartão fixo com visita e WhatsApp. Sem índices nem notas.
 */

type Previa = { id: string; title: string; image: string; price: string; location: string };

const imovelMsg = (p: Property) => ({
  codigo: p.code ?? p.id,
  tipo: p.type,
  titulo: p.title,
  preco: p.price,
  url: typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}${window.location.hash}` : undefined,
});

const iconeDoDestaque = (t: string) => {
  const s = t.toLowerCase();
  if (/piscina|pool/.test(s)) return IconePiscina;
  if (/vista|panor/.test(s)) return IconeVista;
  if (/gourmet|churrasq|cozinha|adega|bar\b/.test(s)) return IconeGourmet;
  if (/jardim|verde|varanda|terra[çc]o|quintal/.test(s)) return IconeJardim;
  if (/portaria|seguran|guarita|blind/.test(s)) return IconeSeguranca;
  if (/mobili|decor/.test(s)) return IconeMobiliado;
  if (/pet|animal/.test(s)) return IconePet;
  if (/condom|clube|lazer/.test(s)) return IconeCondominio;
  if (/su[ií]te|quarto|closet/.test(s)) return IconeSuites;
  if (/garag|vaga/.test(s)) return IconeVagas;
  if (/planta|p[ée]\s?direito|m²|metro/.test(s)) return IconePlanta;
  return IconeChave;
};

const TIPO: Record<string, string> = {
  house: "Casa", apartment: "Apartamento", penthouse: "Cobertura", land: "Terreno", lot: "Lote", commercial: "Comercial",
  condo: "Casa em condomínio", farm: "Sítio", studio: "Studio", office: "Sala comercial", store: "Loja", warehouse: "Galpão",
};
const tipoPt = (t?: string) => (t ? TIPO[t.toLowerCase()] || t.charAt(0).toUpperCase() + t.slice(1) : "");

const n = (x?: number) => (x ? Math.round(x).toLocaleString("pt-BR") : "");
const brl = (v?: number) => (v ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v) : "");

/** Corrige vícios comuns dos títulos que vêm do Imoview ("àpara", espaços duplos). */
const limparTitulo = (t: string) =>
  t
    .replace(/\s*à\s*para\b/gi, " para")
    .replace(/\s{2,}/g, " ")
    .trim();

const PropertyDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const local = useLocation();
  const previa = (local.state as { previa?: Previa } | null)?.previa;
  const { user } = useAuth();
  const { toggleFavorite, isFavorite } = useFavorites();
  const [property, setProperty] = useState<Property | null>(() => getPropertyById(id || "") || null);
  const [carregando, setCarregando] = useState<boolean>(() => !!id && (isUuid(id) || isCodigoImoview(id)) && !getPropertyById(id));
  const [galeria, setGaleria] = useState<{ aberta: boolean; i: number }>({ aberta: false, i: 0 });
  const [apresentando, setApresentando] = useState(false);
  const [comparando, setComparando] = useState(false);
  const [foto, setFoto] = useState(0);
  const [toque, setToque] = useState<number | null>(null);
  const [textoAberto, setTextoAberto] = useState(false);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!previa) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    else window.scrollTo(0, 0);
  }, [id, previa]);

  useEffect(() => {
    if (!id) return;
    const estatico = getPropertyById(id);
    if (estatico) {
      setProperty(estatico);
      setCarregando(false);
      return;
    }
    if (isUuid(id) || isCodigoImoview(id)) {
      setCarregando(true);
      (isUuid(id) ? fetchDbProperty(id) : fetchDbPropertyByCodigo(id)).then((p) => {
        setProperty(p);
        setCarregando(false);
      });
    }
  }, [id]);

  useTrackPropertyView(property?.id);
  useEffect(() => {
    if (galeria.aberta && property) void trackPropertyAccess(property.id, "gallery_open");
  }, [galeria.aberta, property]);

  useEffect(() => {
    if (property) document.title = `${property.title} · Mafuz Imóveis de Luxo`;
  }, [property]);

  const fotos = useMemo(() => {
    const lista = property?.images?.length ? property.images : property?.image ? [property.image] : previa?.image ? [previa.image] : [];
    return [...new Set(lista.filter(Boolean))];
  }, [property, previa]);

  // Selo de preço reduzido (Imoview) e vídeo vertical gerado pela Gabi.
  const reduzido = usePrecoReduzido(property?.code);
  const video = useVideoGabi(property?.code);

  // Enquanto carrega, a capa da prévia já aparece (é ela que recebe a transição do card).
  if (carregando || (!property && previa)) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="mx-auto max-w-[1440px] px-4 pt-24 md:px-8 md:pt-28 lg:px-12">
          {previa?.image ? (
            <img data-capa-imovel src={previa.image} alt={previa.title} className="aspect-[16/9] w-full object-cover md:aspect-[21/9]" style={{ viewTransitionName: "foto-imovel" }} />
          ) : (
            <div className="aspect-[16/9] w-full animate-pulse bg-stone md:aspect-[21/9]" />
          )}
          <div className="mt-8 space-y-3">
            <div className="h-3 w-40 animate-pulse bg-stone" />
            <div className="h-8 w-2/3 animate-pulse bg-stone" />
          </div>
        </div>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 text-center">
          <MafuzMonogram className="h-8 w-8" strokeWidth={3} />
          {id && isCodigoImoview(id) ? (
            <>
              <h1 className="mt-6 font-display text-3xl font-extralight uppercase tracking-[0.06em]">Imóvel {id}</h1>
              <p className="mt-3 text-muted-foreground">A ficha deste imóvel está entrando no site agora. A Gabi manda as fotos e os detalhes pelo WhatsApp.</p>
              <a
                href={linkGabi(`Olá, Gabi! Quero as fotos e os detalhes do imóvel ${id}.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-8 inline-flex h-12 items-center gap-2 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.22em] text-background"
              >
                Receber pelo WhatsApp <IconeSeta size={14} />
              </a>
            </>
          ) : (
            <>
              <h1 className="mt-6 font-display text-3xl font-extralight uppercase tracking-[0.06em]">Imóvel não encontrado</h1>
              <p className="mt-3 text-muted-foreground">Ele pode ter sido vendido ou saído da carteira. A Gabi encontra opções parecidas.</p>
              <Link to="/imoveis" className="mt-8 inline-flex h-12 items-center gap-2 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.22em] text-background">
                Ver imóveis <IconeSeta size={14} />
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  const p = property;
  const bairro = (p.location || "").split(",")[0]?.trim() || p.location;
  const cidade = p.city || "Nova Lima";
  const aluguel = p.listingType === "rent" || p.listingType === "season";
  const medidas = [
    p.area ? { Icone: IconeArea, valor: `${n(p.area)} m²`, rotulo: "área" } : p.landArea ? { Icone: IconeArea, valor: `${n(p.landArea)} m²`, rotulo: "terreno" } : null,
    p.bedrooms ? { Icone: IconeQuartos, valor: String(p.bedrooms), rotulo: p.bedrooms === 1 ? "quarto" : "quartos" } : null,
    p.suites ? { Icone: IconeSuites, valor: String(p.suites), rotulo: p.suites === 1 ? "suíte" : "suítes" } : null,
    p.bathrooms ? { Icone: IconeBanheiros, valor: String(p.bathrooms), rotulo: p.bathrooms === 1 ? "banheiro" : "banheiros" } : null,
    p.garages ? { Icone: IconeVagas, valor: String(p.garages), rotulo: p.garages === 1 ? "vaga" : "vagas" } : null,
  ].filter(Boolean) as { Icone: typeof IconeArea; valor: string; rotulo: string }[];

  const destaques = [...new Set([...(p.highlights || []), ...(p.features || []), ...((p.amenities || []).map((a) => a.label).filter(Boolean))])]
    .map((d) => String(d).trim())
    .filter((d) => d && d.length < 70)
    .slice(0, 12);

  const ficha = [
    ["Tipo", tipoPt(p.type)],
    ["Finalidade", aluguel ? "Locação" : "Venda"],
    ["Área construída", p.area ? `${n(p.area)} m²` : ""],
    ["Área do terreno", p.landArea ? `${n(p.landArea)} m²` : ""],
    ["Quartos", p.bedrooms ? String(p.bedrooms) : ""],
    ["Suítes", p.suites ? String(p.suites) : ""],
    ["Banheiros", p.bathrooms ? String(p.bathrooms) : ""],
    ["Vagas", p.garages ? String(p.garages) : ""],
    ["Condomínio", p.condoName || ""],
    ["Taxa de condomínio", p.condominiumFee ? `${brl(p.condominiumFee)}/mês` : ""],
    ["IPTU", p.iptu ? `${brl(p.iptu)}/ano` : ""],
    ["Ano de construção", p.yearBuilt ? String(p.yearBuilt) : ""],
    ["Código", p.code || ""],
  ].filter(([, v]) => v) as [string, string][];

  const paragrafos = (p.description || "").split(/\n{2,}|\r\n\r\n/).map((t) => t.trim()).filter(Boolean);

  const compartilhar = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: p.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 1800);
      }
    } catch {
      /* cancelado */
    }
  };

  const abrir = (i: number) => setGaleria({ aberta: true, i });
  const total = fotos.length;
  const ir = (d: number) => total > 1 && setFoto((i) => (i + d + total) % total);
  const nomeUsuario = (user?.user_metadata as { full_name?: string } | undefined)?.full_name;
  const linkVisita = linkGabi(msgVisita(imovelMsg(p), { nome: nomeUsuario }));
  const linkConversa = linkGabi(msgImovel(imovelMsg(p), nomeUsuario));
  const porM2 = p.area && p.priceValue && !aluguel ? brl(p.priceValue / p.area) : "";
  const vidro = "grid h-10 w-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55";
  const rotulo = "font-display text-[10px] uppercase tracking-[0.28em] text-muted-foreground";
  const descricao = (p.description || "").replace(/\s+/g, " ").trim();

  return (
    <div className="min-h-screen bg-background">
      <PropertyJsonLd
        id={p.id}
        title={p.title}
        description={p.description}
        image={p.image}
        price={p.priceValue}
        neighborhood={bairro}
        city={cidade}
        state={p.state || "MG"}
        bedrooms={p.bedrooms}
        bathrooms={p.bathrooms}
        area={p.area}
      />
      <Navbar />

      <main className="mx-auto max-w-[1360px] space-y-5 px-3 pb-16 pt-20 sm:px-4 md:px-8 md:pt-[100px]">
        {p.status && p.status !== "published" && (
          <p className="border border-amber-600/30 bg-amber-500/[0.07] px-4 py-3 text-sm">
            {p.status === "rejected" ? "Anúncio não aprovado: visível só para você." : "Prévia: este anúncio aguarda a aprovação da MAFUZ e ainda não está no ar."}
          </p>
        )}

        <nav aria-label="Caminho" className="flex min-w-0 items-center gap-2 font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/imoveis"))} className="flex items-center gap-2 hover:text-foreground">
            <IconeSeta size={13} className="rotate-180" /> Voltar
          </button>
          <span aria-hidden>/</span>
          <Link to={`/imoveis?q=${encodeURIComponent(bairro)}`} className="truncate hover:text-foreground">{bairro}</Link>
          {p.code && (
            <>
              <span aria-hidden>/</span>
              <span>Cód. {p.code}</span>
            </>
          )}
        </nav>

        {/* Capa: carrossel com ações no topo e a faixa do essencial na base */}
        <section
          className="relative h-[min(68vh,700px)] min-h-[420px] overflow-hidden rounded-[22px] bg-stone"
          aria-label="Fotos do imóvel"
          onTouchStart={(e) => setToque(e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (toque === null) return;
            const dx = e.changedTouches[0].clientX - toque;
            if (Math.abs(dx) > 40) ir(dx < 0 ? 1 : -1);
            setToque(null);
          }}
        >
          <AnimatePresence initial={false} mode="popLayout">
            {fotos[foto] && (
              <motion.img
                key={fotos[foto]}
                src={imagemCdn(fotos[foto], 1800)}
                onError={(e) => {
                  if (e.currentTarget.src !== fotos[foto]) e.currentTarget.src = fotos[foto];
                }}
                alt={`${p.title}, foto ${foto + 1} de ${total}`}
                loading={foto === 0 ? "eager" : "lazy"}
                fetchPriority={foto === 0 ? "high" : "auto"}
                onClick={() => abrir(foto)}
                {...(foto === 0 ? { "data-capa-imovel": true, style: { viewTransitionName: "foto-imovel" } } : {})}
                initial={{ opacity: 0, scale: 1.02 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 h-full w-full cursor-zoom-in object-cover"
              />
            )}
          </AnimatePresence>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/25" />

          <div className="absolute left-4 top-4 flex items-center gap-2">
            <span className="rounded-full bg-black/35 px-3 py-1.5 font-display text-[10px] uppercase tracking-[0.24em] text-white backdrop-blur-md">
              {aluguel ? "Locação" : "Venda"}
            </span>
            {p.tag && !/^(venda|loca[çc][ãa]o|aluguel)$/i.test(p.tag.trim()) && <span className="rounded-full bg-white/90 px-3 py-1.5 font-display text-[10px] uppercase tracking-[0.24em] text-ink">{p.tag}</span>}
          </div>

          <div className="absolute right-4 top-4 flex items-center gap-1.5">
            <button onClick={() => { adicionarAComparacao(p.id); setComparando(true); }} className={vidro} aria-label="Comparar" title="Comparar">
              <IconeComparar size={17} />
            </button>
            <button onClick={compartilhar} className={vidro} aria-label={copiado ? "Link copiado" : "Compartilhar"} title={copiado ? "Link copiado" : "Compartilhar"}>
              <IconeCompartilhar size={17} />
            </button>
            <button onClick={() => toggleFavorite(p.id, p.code)} className={vidro} aria-pressed={isFavorite(p.id, p.code)} aria-label={isFavorite(p.id, p.code) ? "Salvo" : "Salvar"} title="Salvar">
              <IconeFavorito size={17} className={isFavorite(p.id, p.code) ? "fill-current" : ""} />
            </button>
            {total > 1 && (
              <button onClick={() => setApresentando(true)} className={vidro} aria-label="Apresentar" title="Tela cheia para mostrar ao cliente">
                <IconeApresentar size={17} />
              </button>
            )}
          </div>

          {total > 1 && (
            <>
              <button onClick={() => ir(-1)} aria-label="Foto anterior" className={`${vidro} absolute left-4 top-1/2 h-11 w-11 -translate-y-1/2`}>
                <IconeSeta size={16} className="rotate-180" />
              </button>
              <button onClick={() => ir(1)} aria-label="Próxima foto" className={`${vidro} absolute right-4 top-1/2 h-11 w-11 -translate-y-1/2`}>
                <IconeSeta size={16} />
              </button>
              <div className="absolute left-1/2 top-5 hidden -translate-x-1/2 gap-1.5 sm:flex">
                {fotos.slice(0, 14).map((_, i) => (
                  <button key={i} onClick={() => setFoto(i)} aria-label={`Foto ${i + 1}`} className={`h-1.5 rounded-full transition-all ${i === foto ? "w-6 bg-white" : "w-1.5 bg-white/55"}`} />
                ))}
              </div>
            </>
          )}

          {/* Faixa de ponta a ponta */}
          <div className="absolute inset-x-3 bottom-3 md:inset-x-4 md:bottom-4">
            <div className="flex w-full items-center justify-between gap-2 overflow-x-auto rounded-2xl border border-white/10 bg-black/45 px-2 py-1.5 text-white backdrop-blur-xl scrollbar-hide">
              <div className="flex shrink-0 items-center">
                {!medidas.length && (
                  <span className="inline-flex h-10 items-center gap-2 px-3 text-[13px]">
                    <IconeLocal size={16} /> {bairro}, {cidade}
                  </span>
                )}
                {medidas.map(({ Icone, valor, rotulo: r }) => (
                  <span key={r} className="inline-flex h-10 shrink-0 items-center gap-2 px-3 text-[13px]" title={`${valor} ${r}`}>
                    <Icone size={17} traco={1.3} /> <span className="font-semibold tabular-nums">{valor}</span>
                    <span className="hidden text-white/70 xl:inline">{r}</span>
                  </span>
                ))}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {total > 1 && (
                  <button onClick={() => abrir(foto)} className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-[13px] text-white/85 hover:bg-white/10">
                    <IconeGaleria size={16} /> <span className="tabular-nums">{foto + 1}/{total}</span>
                  </button>
                )}
                <a href={linkVisita} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-[13px] font-semibold text-ink hover:bg-white/90">
                  <IconeWhatsApp size={16} /> Agendar visita
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Miniaturas */}
        {total > 1 && (
          <div className="hidden gap-2 overflow-x-auto pb-1 scrollbar-hide md:flex" aria-label="Miniaturas">
            {fotos.slice(0, 18).map((f, i) => (
              <button
                key={f + i}
                onClick={() => setFoto(i)}
                aria-label={`Ver foto ${i + 1}`}
                className={`h-16 w-24 shrink-0 overflow-hidden rounded-xl transition-opacity ${i === foto ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "opacity-60 hover:opacity-100"}`}
              >
                <img src={imagemCdn(f, 240)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* Um cartão, três partes: o imóvel · destaques · valor */}
        <article className="grid overflow-hidden rounded-[22px] border border-border bg-card lg:grid-cols-[1.3fr_1fr_0.9fr]">
          <div className="relative p-6 md:p-8">
            <p className={rotulo}>
              {[tipoPt(p.type), aluguel ? "Locação" : "Venda", bairro].filter(Boolean).join(" · ")}
            </p>
            <h1 className="mt-3 font-elegante text-[26px] leading-[1.15] md:text-[30px] [text-wrap:balance]">{limparTitulo(p.title)}</h1>
            <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
              <IconeLocal size={14} /> {bairro}, {cidade}
            </p>
            {descricao && (
              <>
                <p className="mt-5 line-clamp-4 text-[15px] leading-relaxed text-foreground/80">{descricao}</p>
                <button onClick={() => setTextoAberto(true)} className="mt-2 text-[13px] font-medium underline-offset-4 hover:underline">
                  Ler descrição completa
                </button>
              </>
            )}
            <AnimatePresence>
              {textoAberto && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-10 overflow-y-auto bg-card/97 p-6 backdrop-blur-xl md:p-8">
                  <p className={rotulo}>Sobre o imóvel</p>
                  <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-foreground/85">
                    {paragrafos.map((t, i) => <p key={i}>{t}</p>)}
                  </div>
                  <button onClick={() => setTextoAberto(false)} className="mt-5 inline-flex h-9 items-center rounded-full border border-border px-4 text-[13px] hover:border-foreground">
                    Recolher
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="border-t border-border p-6 md:p-8 lg:border-l lg:border-t-0">
            <p className={rotulo}>Destaques</p>
            {destaques.length ? (
              <ul className="mt-4 grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {destaques.slice(0, 10).map((d) => {
                  const Icone = iconeDoDestaque(d);
                  return (
                    <li key={d} className="flex items-center gap-2.5 text-[14px]">
                      <Icone size={17} traco={1.2} className="shrink-0 text-muted-foreground" />
                      <span className="first-letter:uppercase">{d}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <ul className="mt-4 space-y-3">
                {medidas.map(({ Icone, valor, rotulo: r }) => (
                  <li key={r} className="flex items-center gap-2.5 text-[14px]">
                    <Icone size={17} traco={1.2} className="text-muted-foreground" /> {valor} {r}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col border-t border-border p-6 md:p-8 lg:border-l lg:border-t-0">
            <p className={rotulo}>{aluguel ? "Aluguel" : "Valor"}</p>
            <p className="mt-2 font-display text-[32px] font-extralight leading-none tabular-nums">
              {p.price}
              {aluguel && <span className="ml-1 text-sm text-muted-foreground">/mês</span>}
            </p>
            {reduzido && (
              <p className="mt-3 inline-flex w-fit flex-wrap items-center gap-x-3 gap-y-1 border border-foreground/25 px-3 py-1.5 font-display text-[10px] uppercase tracking-[0.22em]" data-selo-reduzido>
                <span>Preço reduzido em {reduzido.pct}%</span>
                <span className="normal-case tracking-normal text-muted-foreground line-through tabular-nums">{brlGabi(reduzido.anterior)}</span>
              </p>
            )}
            <dl className="mt-5 space-y-2 border-t border-border pt-4 text-[13.5px]">
              {p.condominiumFee ? <div className="flex justify-between"><dt className="text-muted-foreground">Condomínio</dt><dd className="tabular-nums">{brl(p.condominiumFee)}/mês</dd></div> : null}
              {p.iptu ? <div className="flex justify-between"><dt className="text-muted-foreground">IPTU</dt><dd className="tabular-nums">{brl(p.iptu)}/ano</dd></div> : null}
              {porM2 ? <div className="flex justify-between"><dt className="text-muted-foreground">Valor por m²</dt><dd className="tabular-nums">{porM2}</dd></div> : null}
            </dl>
            <div className="mt-auto space-y-2 pt-6">
              <a href={linkVisita} target="_blank" rel="noopener noreferrer" className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-foreground font-display text-[11px] uppercase tracking-[0.22em] text-background transition-opacity hover:opacity-90">
                <IconeCalendario size={16} /> Agendar visita
              </a>
              <a href={linkConversa} target="_blank" rel="noopener noreferrer" className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-foreground/30 font-display text-[11px] uppercase tracking-[0.22em] transition-colors hover:border-foreground">
                <IconeWhatsApp size={16} /> Falar com a Gabi
              </a>
              <p className="pt-2 text-center text-[11px] text-muted-foreground">Mafuz Imóveis de Luxo · {MAFUZ_FACTS.creci}</p>
            </div>
          </div>
        </article>

        {/* Ficha técnica */}
        {ficha.length > 0 && (
          <article className="rounded-[22px] border border-border bg-card p-6 md:p-8">
            <p className={rotulo}>Todas as informações</p>
            <h2 className="mt-1 font-elegante text-[22px]">Ficha técnica</h2>
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
              {ficha.map(([k, v]) => (
                <div key={k} className="border-b border-border/70 pb-3">
                  <dt className="text-[11.5px] text-muted-foreground">{k}</dt>
                  <dd className="truncate text-[14.5px] font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-[11px] text-muted-foreground">Dados do cadastro do imóvel. Confirme metragens e documentos com a MAFUZ antes da proposta.</p>
          </article>
        )}

        {(video || p.coordinates) && (
          <div className={`grid gap-5 ${video && p.coordinates ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
            {p.coordinates && (
              <article className="overflow-hidden rounded-[22px] border border-border bg-card p-6 md:p-8">
                <p className={rotulo}>Localização</p>
                <p className="mt-2 text-sm text-muted-foreground">{bairro}, {cidade}. O endereço exato é informado na confirmação da visita.</p>
                <div className="mt-5 overflow-hidden rounded-2xl">
                  <PropertyLocationMap propertyId={p.id} coordinates={p.coordinates} address={p.address} propertyTitle={p.title} price={p.price} />
                </div>
              </article>
            )}
            {video && (
              <article className="rounded-[22px] border border-border bg-card p-6" data-video-gabi>
                <p className={rotulo}>O imóvel em vídeo</p>
                <video
                  src={video}
                  poster={fotos[0] ? imagemCdn(fotos[0], 720) : undefined}
                  controls
                  playsInline
                  muted
                  preload="metadata"
                  className="mt-4 aspect-[9/16] w-full rounded-2xl bg-ink object-cover"
                />
              </article>
            )}
          </div>
        )}
      </main>

      <section className="border-t border-border">
        <div className="mx-auto max-w-[1360px] px-4 py-16 md:px-8 md:py-20">
          <SimilarProperties property={p} limit={6} />
        </div>
      </section>

      <SiteFooter />
      <FloatingWhatsApp />

      <GaleriaTelaCheia fotos={fotos} inicial={galeria.i} aberta={galeria.aberta} onFechar={() => setGaleria((g) => ({ ...g, aberta: false }))} titulo={p.title} />
      <ModoApresentacao
        aberto={apresentando}
        onFechar={() => setApresentando(false)}
        fotos={fotos}
        titulo={p.title}
        local={`${bairro}, ${cidade}`}
        preco={p.price}
        medidas={medidas.map((m) => `${m.valor} ${m.rotulo}`)}
        codigo={p.code}
      />
      <Comparador aberto={comparando} onFechar={() => setComparando(false)} sugestoes={[p]} />
    </div>
  );
};

export default PropertyDetail;
