import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { animate, motion, useMotionValue } from "framer-motion";
import { ChevronLeft, ChevronRight, ArrowUpRight, MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface SliderCardData {
  id: string;
  title: string;
  description: string;
  category: string;
  image: string;
  meta?: string;
  badge?: string;
  onClick?: () => void;
}

interface CardsSliderProps {
  cards: SliderCardData[];
  ctaLabel?: string;
}

export function CardsSlider({ cards, ctaLabel = "Ver detalhes" }: CardsSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const x = useMotionValue(0);

  useEffect(() => {
    if (containerRef.current) {
      setWidth(containerRef.current.scrollWidth - containerRef.current.offsetWidth);
    }
  }, [cards.length]);

  const scrollTo = (direction: "left" | "right") => {
    const currentX = x.get();
    const containerWidth = containerRef.current?.offsetWidth || 0;
    const scrollAmount = containerWidth * 0.8;
    let newX = direction === "left" ? currentX + scrollAmount : currentX - scrollAmount;
    newX = Math.max(Math.min(newX, 0), -width);
    animate(x, newX, { type: "spring", stiffness: 300, damping: 30, mass: 1 });
  };

  return (
    <div className="relative w-full">
      {/* Navigation Arrows */}
      <div className="absolute -left-2 sm:-left-4 top-1/2 -translate-y-1/2 z-20">
        <button
          onClick={() => scrollTo("left")}
          className="h-11 w-11 rounded-full bg-background/85 backdrop-blur-md border border-border/50 shadow-lg flex items-center justify-center hover:bg-background hover:scale-105 transition-all active:scale-95"
          aria-label="Anterior"
        >
          <ChevronLeft className="w-5 h-5 text-foreground" />
        </button>
      </div>
      <div className="absolute -right-2 sm:-right-4 top-1/2 -translate-y-1/2 z-20">
        <button
          onClick={() => scrollTo("right")}
          className="h-11 w-11 rounded-full bg-background/85 backdrop-blur-md border border-border/50 shadow-lg flex items-center justify-center hover:bg-background hover:scale-105 transition-all active:scale-95"
          aria-label="Próximo"
        >
          <ChevronRight className="w-5 h-5 text-foreground" />
        </button>
      </div>

      <div ref={containerRef} className="overflow-hidden cursor-grab active:cursor-grabbing">
        <motion.div
          className="flex gap-5 py-4"
          style={{ x }}
          drag="x"
          dragConstraints={{ left: -width, right: 0 }}
          dragElastic={0.05}
        >
          {cards.map((card) => (
            <motion.div key={card.id} className="shrink-0 w-[300px] sm:w-[340px]">
              <Card
                onClick={card.onClick}
                className="overflow-hidden border-border/40 bg-card hover:border-[hsl(40,5%,60%)]/50 hover:shadow-[0_20px_40px_-20px_hsl(40,5%,55%/0.35)] transition-all duration-500 cursor-pointer group h-full"
              >
                {/* Image */}
                <div className="relative h-56 overflow-hidden">
                  <img
                    src={card.image}
                    alt={card.title}
                    draggable={false}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

                  <div className="absolute top-3 left-3">
                    <Badge className="bg-background/85 text-foreground border border-border/50 backdrop-blur-md text-[10px] uppercase tracking-wider">
                      {card.category}
                    </Badge>
                  </div>

                  {card.badge && (
                    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-none bg-[hsl(40,5%,60%)]/15 border border-[hsl(40,5%,60%)]/40 backdrop-blur-md">
                      <span className="text-[10px] text-[hsl(40,5%,80%)] font-medium tabular-nums">
                        {card.badge}
                      </span>
                    </div>
                  )}

                  <div className="absolute inset-0 flex items-end justify-center pb-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                    <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-none bg-white/95 text-black text-xs font-medium">
                      {ctaLabel}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>

                {/* Content */}
                <div className="p-5 space-y-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-foreground group-hover:text-[hsl(40,5%,60%)] transition-colors leading-tight">
                      {card.title}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
                      {card.description}
                    </p>
                  </div>

                  {card.meta && (
                    <div className="flex items-center gap-2 pt-2 border-t border-border/30">
                      <MapPin className="w-3.5 h-3.5 text-muted-foreground/70" />
                      <span className="text-[11px] text-muted-foreground tabular-nums">{card.meta}</span>
                    </div>
                  )}
                </div>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </div>
  );
}
