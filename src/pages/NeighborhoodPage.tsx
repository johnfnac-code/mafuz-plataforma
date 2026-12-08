import { useEffect, useState } from "react";
import { linkGabi as linkGabiVisita, msgVisita } from "@/lib/mensagensGabi";
import { useParams, Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, MapPin, TrendingUp, Home, Sparkles, Eye, Calendar, MessageCircle } from "lucide-react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import PropertyCard from "@/components/PropertyCard";
import PremiumDivider from "@/components/PremiumDivider";
import { getNeighborhood, neighborhoods } from "@/data/neighborhoods";
import { trackNeighborhoodEvent } from "@/lib/neighborhoodMetrics";
import type { Property } from "@/data/properties";
import { fetchPropertiesByNeighborhood } from "@/lib/dbProperty";
import { BRAND_LEGAL_NAME } from "@/lib/brand";
import { CONTACT } from "@/lib/contact";
import { linkGabi, msgBairro } from "@/lib/mensagensGabi";

/**
 * A barra de métricas chamava `formatPrice` sem que a função existisse neste
 * arquivo — ReferenceError ao renderizar /bairro/:slug, ou seja, a página
 * pública do bairro quebrava inteira. Mesma formatação usada nos outros
 * módulos que exibem preço.
 */
const formatPrice = (v: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(v);

const NeighborhoodPage = () => {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const neighborhood = getNeighborhood(slug);
  const [activeImage, setActiveImage] = useState(0);
  const [dbProperties, setDbProperties] = useState<Property[]>([]);

  useEffect(() => {
    if (!neighborhood) return;
    trackNeighborhoodEvent(neighborhood.slug, "view");
    document.title = `${neighborhood.name} · ${BRAND_LEGAL_NAME}`;
  }, [neighborhood]);

  useEffect(() => {
    if (!neighborhood) return;
    fetchPropertiesByNeighborhood(neighborhood.name, 6)
      .then(setDbProperties)
      .catch(() => setDbProperties([]));
  }, [neighborhood]);

  if (!neighborhood) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <Navbar />
        <h1 className="font-display text-2xl text-foreground mb-2">Bairro não encontrado</h1>
        <p className="text-muted-foreground mb-6 text-sm">Talvez você queira explorar nossos bairros principais.</p>
        <div className="flex flex-wrap justify-center gap-3">
          {neighborhoods.map((n) => (
            <Link key={n.slug} to={`/bairro/${n.slug}`} className="btn-outline px-6 py-3 rounded-none text-sm">
              {n.name}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  const displayProps = dbProperties;

  const handleScheduleClick = () => {
    trackNeighborhoodEvent(neighborhood.slug, "schedule_visit");
    window.open(linkGabiVisita(msgVisita(null)), "_blank", "noopener,noreferrer");
  };
  const handleWhatsAppClick = () => {
    trackNeighborhoodEvent(neighborhood.slug, "lead", { channel: "whatsapp" });
    window.open(
      linkGabi(msgBairro(neighborhood.name)),
      "_blank"
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      {/* HERO */}
      <section className="relative h-[75vh] min-h-[520px] w-full overflow-hidden">
        <motion.img
          key={neighborhood.gallery[activeImage]}
          src={neighborhood.gallery[activeImage]}
          alt={neighborhood.name}
          initial={{ opacity: 0, scale: 1.05 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.2, ease: "easeOut" }}
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-background/10" />
        <div className="absolute inset-0 bg-gradient-to-r from-background/60 via-transparent to-transparent" />

        <div className="relative z-10 container px-6 lg:px-12 h-full flex flex-col justify-end pb-16">
          <button
            onClick={() => navigate(-1)}
            className="absolute top-24 left-6 lg:left-12 inline-flex items-center gap-2 text-white/90 hover:text-white text-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Voltar
          </button>

          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="max-w-2xl"
          >
            <span className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-white/80 mb-3">
              <MapPin className="w-3.5 h-3.5" /> {neighborhood.city}
            </span>
            <h1 className="font-display text-4xl md:text-6xl lg:text-7xl font-semibold text-white leading-[1.05] tracking-tight">
              {neighborhood.name}
            </h1>
            <p className="font-serif text-lg md:text-xl text-white/90 mt-4">
              {neighborhood.tagline}
            </p>
          </motion.div>

          {/* Gallery thumbnails */}
          <div className="flex gap-2 mt-8 overflow-x-auto scrollbar-hide -mx-6 px-6">
            {neighborhood.gallery.map((img, i) => (
              <button
                key={i}
                onClick={() => setActiveImage(i)}
                className={`shrink-0 h-16 w-24 rounded-lg overflow-hidden border-2 transition-all ${
                  activeImage === i ? "border-white scale-105" : "border-white/30 opacity-70 hover:opacity-100"
                }`}
                aria-label={`Foto ${i + 1}`}
              >
                <img src={img} alt="" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* METRICS BAR */}
      <section className="py-10 bg-secondary/20 border-y border-border/40">
        <div className="container px-6 lg:px-12 grid grid-cols-2 md:grid-cols-4 gap-6">
          {[
            { icon: TrendingUp, label: "Valorização 5 anos", value: `+${neighborhood.appreciation5y}%` },
            { icon: Home, label: "Preço médio /m²", value: formatPrice(neighborhood.avgPriceM2) },
            { icon: Sparkles, label: "Imóveis disponíveis", value: `${neighborhood.avgListings}` },
            { icon: Eye, label: "Procura mensal", value: "Alta" },
          ].map((m, i) => (
            <motion.div
              key={m.label}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              className="text-center"
            >
              <m.icon className="w-5 h-5 text-primary mx-auto mb-2" />
              <p className="font-display text-2xl md:text-3xl font-semibold text-foreground">{m.value}</p>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground mt-1">{m.label}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* DESCRIPTION + HIGHLIGHTS */}
      <section className="py-16">
        <div className="container px-6 lg:px-12 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-7">
            <span className="text-xs uppercase tracking-[0.3em] text-primary mb-3 block">Sobre o bairro</span>
            <h2 className="font-display text-3xl md:text-4xl text-foreground mb-5">Um endereço com identidade própria</h2>
            <p className="text-muted-foreground leading-relaxed text-base">{neighborhood.description}</p>
            <PremiumDivider size="md" className="mt-6 mx-0" />
          </div>
          <div className="lg:col-span-5 space-y-3">
            <span className="text-xs uppercase tracking-[0.3em] text-primary mb-3 block">Destaques</span>
            {neighborhood.highlights.map((h, i) => (
              <motion.div
                key={h}
                initial={{ opacity: 0, x: 10 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.06 }}
                className="flex items-center gap-3 p-4 rounded-xl bg-card/60 border border-border/40 hover:border-primary/40 transition-colors"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                <p className="text-sm text-foreground font-light">{h}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* PROPERTIES */}
      {displayProps.length > 0 && (
        <section className="py-14 bg-gradient-to-b from-background to-secondary/10">
          <div className="container px-6 lg:px-12">
            <div className="text-center mb-12">
              <h3 className="font-display text-3xl md:text-4xl text-foreground">Imóveis em {neighborhood.name}</h3>
              <p className="text-muted-foreground text-sm mt-2">Curadoria exclusiva no bairro</p>
              <PremiumDivider size="md" className="mt-4" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {displayProps.map((p, i) => (
                <div
                  key={p.id}
                  onClick={() => trackNeighborhoodEvent(neighborhood.slug, "property_click", { property_id: p.id })}
                >
                  <PropertyCard property={p} index={i} />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="py-20 bg-gradient-to-b from-secondary/10 to-background">
        <div className="container px-6 lg:px-12 text-center max-w-2xl mx-auto">
          <h3 className="font-display text-3xl md:text-4xl text-foreground mb-4">
            Quer morar em {neighborhood.name}?
          </h3>
          <p className="text-muted-foreground mb-8">
            Nossa curadoria encontra o imóvel ideal para você — mesmo entre opções off-market.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button onClick={handleWhatsAppClick} className="btn-premium px-8 py-4 rounded-none text-sm font-medium inline-flex items-center gap-2">
              <MessageCircle className="w-4 h-4" /> Falar com curador
            </button>
            <button onClick={handleScheduleClick} className="btn-outline px-8 py-4 rounded-none text-sm font-medium inline-flex items-center gap-2">
              <Calendar className="w-4 h-4" /> Agendar visita
            </button>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
};

export default NeighborhoodPage;
