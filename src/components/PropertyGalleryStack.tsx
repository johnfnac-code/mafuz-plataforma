import React, { useState } from "react";
import { motion, AnimatePresence, useMotionValue } from "framer-motion";
import { ChevronLeft, ChevronRight, Lock, LogIn, Expand } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";

interface PropertyGalleryStackProps {
  images: string[];
  propertyTitle: string;
  isAuthenticated: boolean;
  onOpenFullscreen: (index: number) => void;
  onOpenVirtualTour: () => void;
}

const MAX_VISIBLE = 4;

const PropertyGalleryStack: React.FC<PropertyGalleryStackProps> = ({
  images,
  propertyTitle,
  isAuthenticated,
  onOpenFullscreen,
  onOpenVirtualTour,
}) => {
  const navigate = useNavigate();
  const totalCards = isAuthenticated ? Math.min(images.length, 5) : Math.min(MAX_VISIBLE + 1, images.length + 1);
  const visibleImages = images.slice(0, MAX_VISIBLE);
  const showLockCard = !isAuthenticated && images.length > MAX_VISIBLE;

  const [currentIndex, setCurrentIndex] = useState(0);
  const dragY = useMotionValue(0);

  const cardCount = showLockCard ? visibleImages.length + 1 : visibleImages.length;

  const goNext = () => {
    if (currentIndex < cardCount - 1) setCurrentIndex((i) => i + 1);
  };

  const goPrev = () => {
    if (currentIndex > 0) setCurrentIndex((i) => i - 1);
  };

  const handleDragEnd = (_: any, info: { offset: { y: number }; velocity: { y: number } }) => {
    const threshold = 50;
    if (info.offset.y < -threshold || info.velocity.y < -500) goNext();
    else if (info.offset.y > threshold || info.velocity.y > 500) goPrev();
    dragY.set(0);
  };

  const isLockCard = (i: number) => showLockCard && i === visibleImages.length;

  // Stack config
  const offset = 8;
  const scaleStep = 0.04;
  const dimStep = 0.12;

  return (
    <div className="w-full">
      <div className="relative w-full" style={{ height: "clamp(320px, 55vw, 520px)" }}>
        {/* Subtle ambient glow */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto h-32 w-[70%] rounded-full bg-primary/5 blur-3xl"
          aria-hidden="true"
        />

        {/* Navigation arrows */}
        <button
          onClick={goPrev}
          disabled={currentIndex === 0}
          className="absolute left-3 md:left-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-background/80 backdrop-blur-sm border border-border/50 flex items-center justify-center text-foreground hover:bg-background transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          onClick={goNext}
          disabled={currentIndex >= cardCount - 1}
          className="absolute right-3 md:right-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-background/80 backdrop-blur-sm border border-border/50 flex items-center justify-center text-foreground hover:bg-background transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Card Stack */}
        <div className="absolute inset-0 flex items-center justify-center">
          <AnimatePresence initial={false}>
            {Array.from({ length: cardCount }).map((_, i) => {
              const relativeIndex = i - currentIndex;
              const absRel = Math.abs(relativeIndex);

              // Only render cards within ±3 of current
              if (absRel > 3) return null;

              const isFront = relativeIndex === 0;
              const y = relativeIndex * offset;
              const scale = Math.max(0.85, 1 - absRel * scaleStep);
              const brightness = Math.max(0.4, 1 - absRel * dimStep);
              const zIndex = 100 - absRel;
              const isLock = isLockCard(i);

              const dragProps = isFront
                ? {
                    drag: "y" as const,
                    dragConstraints: { top: 0, bottom: 0 },
                    dragElastic: 0.15,
                    onDrag: (_: any, info: { offset: { y: number } }) => dragY.set(info.offset.y),
                    onDragEnd: handleDragEnd,
                  }
                : {};

              return (
                <motion.div
                  key={isLock ? "lock" : `img-${i}`}
                  className="absolute rounded-2xl overflow-hidden will-change-transform select-none"
                  style={{
                    width: "min(88%, 720px)",
                    aspectRatio: "16 / 10",
                    zIndex,
                    boxShadow: isFront
                      ? "0 20px 60px -12px rgba(0,0,0,0.6), 0 0 20px hsla(43,74%,47%,0.08)"
                      : "0 10px 30px -8px rgba(0,0,0,0.4)",
                  }}
                  initial={{ opacity: 0, y: y + 30, scale }}
                  animate={{
                    opacity: isFront ? 1 : brightness,
                    y,
                    scale,
                  }}
                  exit={{ opacity: 0, y: -40, scale: 0.95 }}
                  transition={{
                    type: "spring",
                    stiffness: 260,
                    damping: 26,
                  }}
                  onClick={() => {
                    if (!isFront) {
                      setCurrentIndex(i);
                      return;
                    }
                    if (isLock) {
                      navigate("/login");
                      return;
                    }
                    onOpenFullscreen(i);
                  }}
                  {...dragProps}
                >
                  {isLock ? (
                    /* Lock Card */
                    <div className="h-full w-full flex flex-col items-center justify-center bg-card border border-border/50 p-6 text-center cursor-pointer group">
                      <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-5 group-hover:bg-primary/20 transition-colors">
                        <Lock className="w-7 h-7 text-primary" />
                      </div>
                      <h3 className="font-display text-lg font-semibold text-foreground mb-2">
                        +{images.length - MAX_VISIBLE} {images.length - MAX_VISIBLE === 1 ? "foto exclusiva" : "fotos exclusivas"}
                      </h3>
                      <p className="text-sm text-muted-foreground max-w-xs mb-5">
                        Cadastre-se gratuitamente para ver todas as fotos e acessar o tour virtual.
                      </p>
                      <div className="flex gap-3">
                        <Button
                          size="sm"
                          className="btn-premium rounded-xl gap-2"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate("/login");
                          }}
                        >
                          <LogIn className="w-4 h-4" />
                          Criar conta
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-xl"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate("/login");
                          }}
                        >
                          Já tenho conta
                        </Button>
                      </div>
                    </div>
                  ) : (
                    /* Image Card */
                    <div className="relative h-full w-full group cursor-pointer">
                      <img
                        src={images[i]}
                        alt={`${propertyTitle} — foto ${i + 1}`}
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        draggable={false}
                        loading={i === 0 ? "eager" : "lazy"}
                      />
                      {/* Bottom gradient */}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                      {/* Gold accent line */}
                      <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-primary/40 to-transparent" />

                      {isFront && (
                        <div className="absolute bottom-4 right-4 flex items-center gap-2 px-3 py-1.5 rounded-none bg-background/70 backdrop-blur-sm text-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                          <Expand className="w-3.5 h-3.5" />
                          <span className="text-xs">Ampliar</span>
                        </div>
                      )}

                      {/* Image counter */}
                      <div className="absolute top-4 left-4 px-3 py-1 rounded-none bg-background/70 backdrop-blur-sm text-xs text-foreground font-medium">
                        {i + 1} / {images.length}
                      </div>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>

      {/* Progress dots */}
      <div className="mt-4 flex items-center justify-center gap-2">
        {Array.from({ length: cardCount }).map((_, idx) => (
          <button
            key={idx}
            onClick={() => setCurrentIndex(idx)}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              idx === currentIndex
                ? "bg-primary w-6"
                : "bg-primary/25 w-1.5 hover:bg-primary/40"
            }`}
            aria-label={`Ir para foto ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  );
};

export default PropertyGalleryStack;
