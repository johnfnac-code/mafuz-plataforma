import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion } from "framer-motion";
import type { TourImage } from "@/hooks/useTourImages";

interface NavStripProps {
  images: TourImage[];
  activeId: string;
  onSelect: (imageId: string) => void;
}

/**
 * Faixa horizontal de thumbnails na base do tour 2.5D. Substitui os hotspots
 * espaciais do panorama 360° quando não há grafo de navegação entre cômodos.
 * Inclui setas circulares ←/→ nas laterais e barra rolável de thumbs centrada.
 */
export default function NavStrip({ images, activeId, onSelect }: NavStripProps) {
  if (images.length === 0) return null;

  const idx = images.findIndex((i) => i.id === activeId);
  const prev = () => onSelect(images[idx > 0 ? idx - 1 : images.length - 1].id);
  const next = () => onSelect(images[idx < images.length - 1 ? idx + 1 : 0].id);

  return (
    <>
      {/* Side arrows */}
      <button
        onClick={prev}
        aria-label="Foto anterior"
        className="absolute left-3 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-white/85 hover:bg-black/70 hover:text-white hover:scale-105 transition"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <button
        onClick={next}
        aria-label="Próxima foto"
        className="absolute right-3 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-white/85 hover:bg-black/70 hover:text-white hover:scale-105 transition"
      >
        <ChevronRight className="w-5 h-5" />
      </button>

      {/* Bottom strip — thumbs roláveis */}
      <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-10 max-w-[min(94vw,720px)]">
        <div className="flex gap-2 p-2 rounded-2xl bg-black/55 backdrop-blur-md border border-white/10 overflow-x-auto scrollbar-hide">
          {images.map((img) => {
            const active = img.id === activeId;
            return (
              <motion.button
                key={img.id}
                onClick={() => onSelect(img.id)}
                whileTap={{ scale: 0.95 }}
                className={`relative shrink-0 w-16 h-12 md:w-20 md:h-14 rounded-lg overflow-hidden transition-all ${
                  active
                    ? "ring-2 ring-[hsl(40,5%,72%)] scale-105"
                    : "opacity-60 hover:opacity-100"
                }`}
                title={img.label || undefined}
              >
                <img
                  src={img.file_url}
                  alt={img.label || ""}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
                {img.tour_type === "panorama360" && (
                  <span className="absolute top-0.5 right-0.5 text-[7px] px-1 rounded-sm bg-[hsl(40,5%,72%)] text-[hsl(20,14%,8%)] font-medium">
                    360°
                  </span>
                )}
                {img.tour_type === "depth_2_5d" && (
                  <span className="absolute top-0.5 right-0.5 text-[7px] px-1 rounded-sm bg-white/85 text-[hsl(20,14%,8%)] font-medium">
                    3D
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
        <div className="mt-1.5 text-center text-[10px] text-white/55 tracking-wide">
          {idx + 1} / {images.length}
          {images[idx]?.label && (
            <span className="ml-2 text-white/75">· {images[idx].label}</span>
          )}
        </div>
      </div>
    </>
  );
}
