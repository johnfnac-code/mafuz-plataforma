import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface FullscreenGalleryProps {
  images: string[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
  propertyTitle?: string;
}

const FullscreenGallery = ({
  images,
  initialIndex = 0,
  isOpen,
  onClose,
  propertyTitle,
}: FullscreenGalleryProps) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isZoomed, setIsZoomed] = useState(false);
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setCurrentIndex(initialIndex);
  }, [initialIndex]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Preload neighbor images for instant nav
  useEffect(() => {
    if (!isOpen || images.length < 2) return;
    const next = (currentIndex + 1) % images.length;
    const prev = (currentIndex - 1 + images.length) % images.length;
    [next, prev].forEach((i) => {
      const img = new Image();
      img.src = images[i];
    });
  }, [currentIndex, images, isOpen]);

  const handlePrevious = useCallback(() => {
    setCurrentIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
    setIsZoomed(false);
  }, [images.length]);

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
    setIsZoomed(false);
  }, [images.length]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isOpen) return;
      
      switch (e.key) {
        case 'ArrowLeft':
          handlePrevious();
          break;
        case 'ArrowRight':
          handleNext();
          break;
        case 'Escape':
          onClose();
          break;
      }
    },
    [isOpen, handlePrevious, handleNext, onClose]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStart({ x: e.touches[0].clientX, y: e.touches[0].clientY });
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart) return;
    
    const deltaX = e.changedTouches[0].clientX - touchStart.x;
    const deltaY = e.changedTouches[0].clientY - touchStart.y;
    
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 50) {
      if (deltaX > 0) {
        handlePrevious();
      } else {
        handleNext();
      }
    }
    
    setTouchStart(null);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-background"
        style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {/* Header */}
        <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between p-4 md:p-6 bg-gradient-to-b from-background via-background/80 to-transparent">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="rounded-full bg-secondary/50 hover:bg-secondary"
            >
              <X className="w-5 h-5" />
            </Button>
            {propertyTitle && (
              <span className="text-sm text-muted-foreground hidden md:block">
                {propertyTitle}
              </span>
            )}
          </div>
          
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground mr-4">
              {currentIndex + 1} / {images.length}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsZoomed(!isZoomed)}
              className="rounded-full bg-secondary/50 hover:bg-secondary"
            >
              {isZoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
            </Button>
          </div>
        </div>

        {/* Main Image */}
        <div
          className="absolute inset-0 flex items-center justify-center p-4 md:p-20"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <motion.div
            key={currentIndex}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.3 }}
            className={`relative w-full h-full flex items-center justify-center ${
              isZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
            }`}
            onClick={() => setIsZoomed(!isZoomed)}
          >
            <motion.img
              src={images[currentIndex]}
              alt={`Foto ${currentIndex + 1}`}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className={`max-h-full max-w-full object-contain rounded-lg transition-transform duration-300 ${
                isZoomed ? 'scale-150' : 'scale-100'
              }`}
              style={{ maxHeight: '80vh' }}
              draggable={false}
            />
          </motion.div>
        </div>

        {/* Navigation Arrows — ocultas no mobile (swipe já cobre a navegação) */}
        <button
          onClick={handlePrevious}
          className="absolute left-4 md:left-8 top-1/2 -translate-y-1/2 w-12 h-12 rounded-none bg-secondary/50 backdrop-blur-sm hidden sm:flex items-center justify-center hover:bg-secondary transition-colors group"
        >
          <ChevronLeft className="w-6 h-6 text-foreground group-hover:scale-110 transition-transform" />
        </button>

        <button
          onClick={handleNext}
          className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 w-12 h-12 rounded-none bg-secondary/50 backdrop-blur-sm hidden sm:flex items-center justify-center hover:bg-secondary transition-colors group"
        >
          <ChevronRight className="w-6 h-6 text-foreground group-hover:scale-110 transition-transform" />
        </button>

        {/* Thumbnails */}
        <div className="absolute bottom-0 left-0 right-0 p-4 md:p-6 bg-gradient-to-t from-background via-background/80 to-transparent">
          {/* justify-center fica no wrapper interno: no container com overflow cortaria o início da lista */}
          <div className="flex items-center overflow-x-auto pb-2 scrollbar-hide">
            <div className="flex items-center justify-center gap-2 w-max min-w-full px-4">
            {images.map((image, index) => (
              <button
                key={index}
                onClick={() => {
                  setCurrentIndex(index);
                  setIsZoomed(false);
                }}
                className={`relative flex-shrink-0 w-16 h-12 md:w-20 md:h-14 rounded-lg overflow-hidden transition-all duration-200 ${
                  index === currentIndex
                    ? 'ring-2 ring-primary scale-105'
                    : 'opacity-50 hover:opacity-80'
                }`}
              >
                <img
                  src={image}
                  alt={`Miniatura ${index + 1}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
            </div>
          </div>
        </div>

        {/* Keyboard hints */}
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 hidden md:flex items-center gap-4 text-xs text-muted-foreground/50">
          <span className="flex items-center gap-1">
            <kbd className="px-2 py-1 rounded bg-secondary/50">←</kbd>
            <kbd className="px-2 py-1 rounded bg-secondary/50">→</kbd>
            Navegar
          </span>
          <span className="flex items-center gap-1">
            <kbd className="px-2 py-1 rounded bg-secondary/50">ESC</kbd>
            Fechar
          </span>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

export default FullscreenGallery;
