import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import PropertyLocationMap from "@/components/PropertyLocationMap";
import ScheduleVisitModal from "@/components/ScheduleVisitModal";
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
import { linkGabi, msgImovel } from "@/lib/mensagensGabi";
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
  const [agendar, setAgendar] = useState(false);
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
    p.area ? { Icone: IconeArea, valor: `${n(p.area)} m²`, rotulo: "área" } : null,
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
  const textoCurto = paragrafos.length > 2 && !textoAberto ? paragrafos.slice(0, 2) : paragrafos;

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
  const mosaico = fotos.slice(0, 5);
  const restantes = fotos.length - mosaico.length;
  const acoes = "flex h-10 items-center gap-2 border border-border px-3.5 font-display text-[10px] uppercase tracking-[0.2em] transition-colors hover:border-foreground";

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

      <main className="mx-auto max-w-[1440px] px-4 pt-24 md:px-8 md:pt-28 lg:px-12">
        {p.status && p.status !== "published" && (
          <p className="mb-5 border border-amber-600/30 bg-amber-500/[0.07] px-4 py-3 text-sm">
            {p.status === "rejected" ? "Anúncio não aprovado: visível só para você." : "Prévia: este anúncio aguarda a aprovação da MAFUZ e ainda não está no ar."}
          </p>
        )}

        {/* Barra de ações */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Caminho" className="flex min-w-0 items-center gap-2 font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">
            <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/imoveis"))} className="flex items-center gap-2 hover:text-foreground">
              <IconeSeta size={13} className="rotate-180" /> Voltar
            </button>
            <span aria-hidden>/</span>
            <Link to={`/imoveis?q=${encodeURIComponent(bairro)}`} className="truncate hover:text-foreground">{bairro}</Link>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => toggleFavorite(p.id, p.code)} className={acoes} aria-pressed={isFavorite(p.id, p.code)}>
              <IconeFavorito size={15} className={isFavorite(p.id, p.code) ? "fill-current" : ""} /> {isFavorite(p.id, p.code) ? "Salvo" : "Salvar"}
            </button>
            <button onClick={compartilhar} className={acoes}>
              <IconeCompartilhar size={15} /> {copiado ? "Link copiado" : "Compartilhar"}
            </button>
            <button
              onClick={() => {
                adicionarAComparacao(p.id);
                setComparando(true);
              }}
              className={`${acoes} hidden sm:flex`}
            >
              <IconeComparar size={15} /> Comparar
            </button>
            {fotos.length > 1 && (
              <button onClick={() => setApresentando(true)} className={acoes} title="Tela cheia para mostrar ao cliente">
                <IconeApresentar size={15} /> Apresentar
              </button>
            )}
          </div>
        </div>

        {/* Mosaico de fotos */}
        <section className="mt-5" aria-label="Fotos do imóvel">
          <div className="hidden h-[min(72vh,640px)] grid-cols-4 grid-rows-2 gap-2 md:grid">
            {mosaico.map((f, i) => (
              <button
                key={f + i}
                onClick={() => abrir(i)}
                data-cursor="ver"
                className={`group relative overflow-hidden bg-stone ${i === 0 ? "col-span-2 row-span-2" : ""} ${mosaico.length < 5 && i === mosaico.length - 1 && i > 0 ? "col-span-2" : ""}`}
                aria-label={`Abrir foto ${i + 1}`}
              >
                <img
                  src={imagemCdn(f, i === 0 ? 1600 : 900)}
                  onError={(e) => {
                    if (e.currentTarget.src !== f) e.currentTarget.src = f;
                  }}
                  alt={`${p.title}, foto ${i + 1}`}
                  loading={i === 0 ? "eager" : "lazy"}
                  fetchPriority={i === 0 ? "high" : "auto"}
                  {...(i === 0 ? { "data-capa-imovel": true, style: { viewTransitionName: "foto-imovel" } } : {})}
                  className="h-full w-full object-cover transition-transform duration-[1400ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
                />
                {i === mosaico.length - 1 && restantes > 0 && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/45 font-display text-sm uppercase tracking-[0.22em] text-white">
                    + {restantes} fotos
                  </span>
                )}
              </button>
            ))}
          </div>
          {/* Celular: carrossel com encaixe */}
          <div className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 scrollbar-hide md:hidden">
            {fotos.map((f, i) => (
              <button key={f + i} onClick={() => abrir(i)} className="relative aspect-[4/5] w-[86vw] shrink-0 snap-center overflow-hidden bg-stone" aria-label={`Abrir foto ${i + 1}`}>
                <img
                  src={imagemCdn(f, 960)}
                  onError={(e) => {
                    if (e.currentTarget.src !== f) e.currentTarget.src = f;
                  }}
                  alt={`${p.title}, foto ${i + 1}`}
                  loading={i === 0 ? "eager" : "lazy"}
                  {...(i === 0 ? { "data-capa-imovel": true } : {})}
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-3 right-3 bg-black/50 px-2 py-1 font-display text-[10px] tabular-nums text-white">
                  {i + 1}/{fotos.length}
                </span>
              </button>
            ))}
          </div>
          {fotos.length > 1 && (
            <button onClick={() => abrir(0)} className="mt-3 flex items-center gap-2 font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground hover:text-foreground">
              <IconeGaleria size={14} /> Ver as {fotos.length} fotos
            </button>
          )}
        </section>

        {/* Cabeçalho e corpo */}
        <div className="grid gap-12 py-12 md:py-16 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-20">
          <div className="min-w-0">
            <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground md:text-[11px]">
                {p.code && <span>Cód. {p.code}</span>}
                {p.code && <span aria-hidden>·</span>}
                <span className="flex items-center gap-1.5">
                  <IconeLocal size={13} /> {bairro}, {cidade}
                </span>
                {p.tag && <span className="border border-foreground/30 px-2 py-0.5">{p.tag}</span>}
              </p>
              <h1 className="mt-4 max-w-3xl font-display text-xl font-light uppercase leading-snug tracking-[0.04em] md:text-2xl [text-wrap:balance]">{limparTitulo(p.title)}</h1>
              <p className="mt-3 font-italico text-2xl italic md:text-3xl">
                {p.price}
                {aluguel && <span className="ml-1.5 font-sans text-sm not-italic text-muted-foreground">{" "}por mês</span>}
              </p>
              {reduzido && (
                <p className="mt-3 inline-flex flex-wrap items-center gap-x-3 gap-y-1 border border-foreground/25 px-3 py-1.5 font-display text-[10px] uppercase tracking-[0.22em]" data-selo-reduzido>
                  <span>Preço reduzido em {reduzido.pct}%</span>
                  <span className="normal-case tracking-normal text-muted-foreground line-through tabular-nums">{brlGabi(reduzido.anterior)}</span>
                </p>
              )}
            </motion.header>

            {medidas.length > 0 && (
              <ul className="mt-10 grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-3 lg:grid-cols-5">
                {medidas.map(({ Icone, valor, rotulo }) => (
                  <li key={rotulo} className="flex flex-col gap-5 bg-background p-5">
                    <Icone size={24} traco={1} />
                    <span>
                      <span className="block font-display text-2xl font-extralight tabular-nums">{valor}</span>
                      <span className="text-xs text-muted-foreground">{rotulo}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {paragrafos.length > 0 && (
              <section className="mt-16">
                <h2 className="font-display text-[11px] uppercase tracking-[0.3em] text-muted-foreground">A casa</h2>
                <div className="mt-6 max-w-[68ch] space-y-5 text-[17px] leading-[1.75] text-foreground/85">
                  {textoCurto.map((t, i) => (
                    <p key={i}>
                      {t}
                    </p>
                  ))}
                </div>
                {paragrafos.length > 2 && (
                  <button onClick={() => setTextoAberto((v) => !v)} className="mt-5 font-display text-[10px] uppercase tracking-[0.24em] underline-offset-4 hover:underline">
                    {textoAberto ? "Mostrar menos" : "Continuar lendo"}
                  </button>
                )}
              </section>
            )}

            {video && (
              <section className="mt-16" data-video-gabi>
                <h2 className="font-display text-[11px] uppercase tracking-[0.3em] text-muted-foreground">O imóvel em vídeo</h2>
                <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end">
                  <video
                    src={video}
                    poster={fotos[0] ? imagemCdn(fotos[0], 720) : undefined}
                    controls
                    playsInline
                    muted
                    preload="metadata"
                    className="aspect-[9/16] w-full max-w-[300px] bg-ink object-cover"
                  />
                  <p className="max-w-[36ch] text-sm leading-relaxed text-muted-foreground">
                    Vídeo vertical de 15 segundos preparado pela Gabi com as fotos deste imóvel. Pode compartilhar à vontade.
                  </p>
                </div>
              </section>
            )}

            {destaques.length > 0 && (
              <section className="mt-16">
                <h2 className="font-display text-[11px] uppercase tracking-[0.3em] text-muted-foreground">Destaques</h2>
                <ul className="mt-6 grid gap-x-10 border-t border-border sm:grid-cols-2">
                  {destaques.map((d) => {
                    const Icone = iconeDoDestaque(d);
                    return (
                      <li key={d} className="flex items-center gap-4 border-b border-border py-4 text-[15px]">
                        <Icone size={20} traco={1.1} className="shrink-0 text-muted-foreground" />
                        <span className="first-letter:uppercase">{d}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {ficha.length > 0 && (
              <section className="mt-16">
                <h2 className="font-display text-[11px] uppercase tracking-[0.3em] text-muted-foreground">Ficha</h2>
                <dl className="mt-6 grid border-t border-border sm:grid-cols-2 sm:gap-x-10">
                  {ficha.map(([k, v]) => (
                    <div key={k} className="flex items-baseline justify-between gap-6 border-b border-border py-3.5 text-[15px]">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="text-right tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {p.coordinates && (
              <section className="mt-16">
                <h2 className="font-display text-[11px] uppercase tracking-[0.3em] text-muted-foreground">Localização</h2>
                <p className="mt-3 text-sm text-muted-foreground">
                  {bairro}, {cidade}. O endereço exato é informado pelo corretor na confirmação da visita.
                </p>
                <div className="mt-6">
                  <PropertyLocationMap propertyId={p.id} coordinates={p.coordinates} address={p.address} propertyTitle={p.title} price={p.price} />
                </div>
              </section>
            )}
          </div>

          {/* Cartão fixo */}
          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="border border-foreground/80">
              <div className="border-b border-border p-6">
                <p className="font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">{aluguel ? "Locação" : "Venda"}</p>
                <p className="mt-2 font-display text-3xl font-extralight tabular-nums">{p.price}</p>
                {(p.condominiumFee || p.iptu) && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {[p.condominiumFee && `Condomínio ${brl(p.condominiumFee)}`, p.iptu && `IPTU ${brl(p.iptu)}`].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <div className="space-y-2 p-6">
                <button
                  onClick={() => setAgendar(true)}
                  className="flex h-14 w-full items-center justify-center gap-3 bg-foreground font-display text-[11px] uppercase tracking-[0.24em] text-background transition-colors hover:bg-graphite"
                >
                  <IconeCalendario size={17} /> Agendar visita
                </button>
                <a
                  href={linkGabi(msgImovel(imovelMsg(p), (user?.user_metadata as { full_name?: string } | undefined)?.full_name))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-14 w-full items-center justify-center gap-3 border border-foreground/30 font-display text-[11px] uppercase tracking-[0.24em] transition-colors hover:border-foreground"
                >
                  <IconeWhatsApp size={17} /> Falar com a Gabi
                </a>
              </div>
              <div className="flex items-center gap-4 border-t border-border p-6">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center bg-ink text-paper">
                  <MafuzMonogram className="h-4 w-4" strokeWidth={6} />
                </span>
                <div className="min-w-0 text-sm">
                  <p>Mafuz Imóveis de Luxo</p>
                  <p className="text-xs text-muted-foreground">
                    {MAFUZ_FACTS.creci} · {CONTACT.whatsappDisplay}
                  </p>
                </div>
              </div>
            </div>
            {CONTACT.social.instagram && (
              <a
                href={CONTACT.social.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex items-center justify-between gap-3 border border-border px-5 py-4 text-sm transition-colors hover:border-foreground"
              >
                <span className="flex items-center gap-3">
                  <IconeInstagram size={17} /> Casas em vídeo no Instagram
                </span>
                <IconeSeta size={14} />
              </a>
            )}
          </aside>
        </div>
      </main>

      <section className="border-t border-border">
        <div className="mx-auto max-w-[1440px] px-4 py-16 md:px-8 md:py-20 lg:px-12">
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
      <ScheduleVisitModal isOpen={agendar} onClose={() => setAgendar(false)} propertyId={p.id} propertyTitle={p.title} />
    </div>
  );
};

export default PropertyDetail;
