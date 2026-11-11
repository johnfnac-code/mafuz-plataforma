import { Link, useNavigate } from "react-router-dom";
import { abrirFicha, prefetchFicha } from "@/lib/transicao";
import { motion } from "framer-motion";
import { ArrowUpRight, TrendingDown } from "lucide-react";
import SmartImage from "@/components/SmartImage";
import { usePrecoReduzido, brl } from "@/lib/gabiPublico";

interface CardProperty {
  id: string;
  title: string;
  location: string;
  price: string;
  priceValue: number;
  originalPrice?: string;
  originalPriceValue?: number;
  image: string;
  bedrooms: number;
  bathrooms: number;
  suites?: number;
  area: number;
  tag?: string;
  code?: string;
  views?: number;
  shares?: number;
  wsiScore?: number;
  verified?: boolean;
  verifiedTier?: "white" | "blue" | "gold";
}

interface PropertyCardProps {
  property: CardProperty;
  index: number;
}

/**
 * Card de imóvel MAFUZ: foto sangrada, legenda técnica (código e local),
 * título fino e uma linha de medidas. Sem caixa, sem sombra: o fio separa.
 */
const PropertyCard = ({ property, index }: PropertyCardProps) => {
  const navigate = useNavigate();
  // Preço reduzido: o do próprio anúncio ou, para imóveis do Imoview, o valor anterior do CRM.
  const reduzido = usePrecoReduzido(property.originalPriceValue ? null : property.code);
  const discount = property.originalPriceValue
    ? Math.round(((property.originalPriceValue - property.priceValue) / property.originalPriceValue) * 100)
    : reduzido
      ? reduzido.pct
      : 0;
  const precoAntigo = property.originalPrice || (reduzido ? brl(reduzido.anterior) : "");

  const specs = [
    property.bedrooms > 0 && `${property.bedrooms} ${property.bedrooms === 1 ? "quarto" : "quartos"}`,
    (property.suites ?? 0) > 0 && `${property.suites} ${property.suites === 1 ? "suíte" : "suítes"}`,
    property.area > 0 && `${Math.round(property.area).toLocaleString("pt-BR")} m²`,
  ].filter(Boolean) as string[];

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.6, delay: (index % 3) * 0.08 }}
    >
      <Link
        to={`/imovel/${property.id}`}
        onMouseEnter={prefetchFicha}
        onClick={(e) => abrirFicha(e, navigate, `/imovel/${property.id}`, { previa: { id: property.id, title: property.title, image: property.image, price: property.price, location: property.location } })}
        className="group block tap-transparent"
      >
        <div className="relative aspect-[4/3] overflow-hidden bg-stone">
          <SmartImage
            src={property.image}
            alt={property.title}
            wrapperClassName="absolute inset-0"
            className="h-full w-full object-cover transition-transform duration-1000 ease-out group-hover:scale-[1.04]"
            eager={index < 3}
            priority={index < 3 ? "high" : "auto"}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            skeletonVariant="shimmer"
          />
          <div className="absolute inset-0 bg-ink/0 transition-colors duration-500 group-hover:bg-ink/15" />

          <div className="absolute left-0 top-0 flex">
            {property.tag && (
              <span className="bg-paper px-3 py-1.5 font-display text-[10px] uppercase tracking-[0.24em] text-ink">
                {property.tag}
              </span>
            )}
            {discount > 0 && (
              <span className="flex items-center gap-1 bg-ink px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-paper">
                <TrendingDown className="h-3 w-3" /> {reduzido && !property.originalPriceValue ? `Reduzido ${discount}%` : `${discount}%`}
              </span>
            )}
          </div>


          <span className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center bg-paper text-ink opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <ArrowUpRight className="h-4 w-4" />
          </span>
        </div>

        <div className="border-b border-border pb-5 pt-4">
          <div className="flex items-center justify-between gap-3 font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
            <span className="truncate">{property.location}</span>
            {property.code && <span className="shrink-0 tabular-nums">Cód. {property.code}</span>}
          </div>
          <h3 className="mt-2 line-clamp-2 font-display text-lg font-light leading-snug tracking-[0.01em] text-foreground">
            {property.title}
          </h3>
          {specs.length > 0 && <p className="mt-2 text-sm text-muted-foreground">{specs.join(" · ")}</p>}
          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-lg font-medium tabular-nums text-foreground">{property.price}</span>
            {precoAntigo && <span className="text-sm tabular-nums text-muted-foreground line-through">{precoAntigo}</span>}
          </div>
        </div>
      </Link>
    </motion.div>
  );
};

export default PropertyCard;
