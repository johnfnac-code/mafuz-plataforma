import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, RotateCcw, ZoomIn, ZoomOut, Maximize2, ChevronLeft, ChevronRight, Lock, LogIn, ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

interface VirtualTourProps {
  images: string[];
  propertyTitle: string;
  isOpen: boolean;
  onClose: () => void;
}

const MAX_FREE_PHOTOS = 3;

const VirtualTour = ({ images, propertyTitle, isOpen, onClose }: VirtualTourProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAuthenticated = !!user;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [showGate, setShowGate] = useState(false);
  const [gateDismissed, setGateDismissed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const visibleImages = isAuthenticated ? images : images.slice(0, MAX_FREE_PHOTOS);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      setShowGate(false);
      setGateDismissed(false);
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setPosition({ x: 0, y: 0 });
  }, [currentIndex]);

  // Show gate when user reaches the last free photo
  useEffect(() => {
    if (!isAuthenticated && currentIndex >= MAX_FREE_PHOTOS - 1 && !gateDismissed) {
      const timer = setTimeout(() => setShowGate(true), 800);
      return () => clearTimeout(timer);
    }
  }, [currentIndex, isAuthenticated, gateDismissed]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom > 1) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && zoom > 1) {
      setPosition({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    }
  };

  const handleMouseUp = () => setIsDragging(false);

  // Equivalentes touch do pan — sem eles o zoom fica mouse-only no mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoom > 1) {
      setIsDragging(true);
      setDragStart({ x: e.touches[0].clientX - position.x, y: e.touches[0].clientY - position.y });
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isDragging && zoom > 1) {
      setPosition({ x: e.touches[0].clientX - dragStart.x, y: e.touches[0].clientY - dragStart.y });
    }
  };

  const handleTouchEnd = () => setIsDragging(false);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowLeft": prevImage(); break;
      case "ArrowRight": nextImage(); break;
      case "Escape": onClose(); break;
      case "+": setZoom((prev) => Math.min(prev + 0.5, 3)); break;
      case "-": setZoom((prev) => Math.max(prev - 0.5, 1)); break;
    }
  };

  const nextImage = () => {
    if (!isAuthenticated && currentIndex >= MAX_FREE_PHOTOS - 1) {
      setShowGate(true);
      return;
    }
    setCurrentIndex((prev) => (prev < visibleImages.length - 1 ? prev + 1 : 0));
  };

  const prevImage = () => {
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : visibleImages.length - 1));
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-xl"
          onKeyDown={handleKeyDown}
          tabIndex={0}
          ref={containerRef}
        >
          {/* Header */}
          <div className="absolute top-0 left-0 right-0 z-10 bg-gradient-to-b from-black/80 to-transparent p-4 md:p-6">
            <div className="flex items-center justify-between px-4 md:px-6">
              <div>
                <span className="text-xs text-primary uppercase tracking-widest">Tour Virtual</span>
                <h2 className="font-serif text-lg md:text-2xl text-white">{propertyTitle}</h2>
              </div>
              <button onClick={onClose} className="p-3 rounded-full bg-white/10 hover:bg-white/20 transition-colors">
                <X className="w-5 h-5 md:w-6 md:h-6 text-white" />
              </button>
            </div>
          </div>

          {/* Main Image */}
          <div
            className={`absolute inset-0 flex items-center justify-center cursor-grab active:cursor-grabbing ${zoom > 1 ? "touch-none" : ""}`}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            <motion.img
              key={currentIndex}
              src={visibleImages[currentIndex]}
              alt={`Vista ${currentIndex + 1}`}
              className="max-w-full max-h-full object-contain select-none"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: zoom, rotate: rotation, x: position.x, y: position.y }}
              transition={{ duration: 0.3 }}
              draggable={false}
            />
          </div>

          {/* Gate Balloon */}
          <AnimatePresence>
            {showGate && !isAuthenticated && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm"
              >
                <div className="max-w-md w-[90%] rounded-3xl bg-card border border-border/50 shadow-2xl overflow-hidden">
                  <div className="p-8 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-5">
                      <Lock className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="font-display text-xl font-semibold text-foreground mb-2">
                      Você viu {MAX_FREE_PHOTOS} de {images.length} fotos
                    </h3>
                    <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
                      Cadastre-se em <strong>menos de 30 segundos</strong> para acessar todas as fotos em alta resolução, 
                      o tour virtual completo e agendar visitas com prioridade. É gratuito.
                    </p>
                    <div className="space-y-3">
                      <button
                        onClick={() => { onClose(); navigate("/login"); }}
                        className="btn-premium w-full rounded-xl gap-2 flex items-center justify-center py-3.5"
                      >
                        <LogIn className="w-4 h-4" />
                        Criar conta gratuita
                      </button>
                      <button
                        onClick={() => { setShowGate(false); setGateDismissed(true); }}
                        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Continuar sem cadastro
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Navigation Arrows */}
          <button onClick={prevImage} className="absolute left-4 md:left-6 top-1/2 -translate-y-1/2 p-3 md:p-4 rounded-full bg-white/10 hover:bg-primary/30 transition-all hover:scale-110">
            <ChevronLeft className="w-6 h-6 md:w-8 md:h-8 text-white" />
          </button>
          <button onClick={nextImage} className="absolute right-4 md:right-6 top-1/2 -translate-y-1/2 p-3 md:p-4 rounded-full bg-white/10 hover:bg-primary/30 transition-all hover:scale-110">
            <ChevronRight className="w-6 h-6 md:w-8 md:h-8 text-white" />
          </button>

          {/* Controls */}
          <div className="absolute bottom-2 md:bottom-8 left-1/2 -translate-x-1/2 z-10 w-[95%] md:w-auto">
            <div className="flex flex-col md:flex-row items-center gap-2 md:gap-8">
              {/* Thumbnails */}
              <div className="flex gap-2 p-2 rounded-xl bg-black/50 backdrop-blur-sm overflow-x-auto max-w-full scrollbar-hide">
                {visibleImages.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setCurrentIndex(idx)}
                    className={`w-12 h-9 md:w-16 md:h-12 rounded-lg overflow-hidden flex-shrink-0 transition-all ${
                      currentIndex === idx ? "ring-2 ring-primary scale-110" : "opacity-60 hover:opacity-100"
                    }`}
                  >
                    <img src={img} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
                {!isAuthenticated && images.length > MAX_FREE_PHOTOS && (
                  <button
                    onClick={() => setShowGate(true)}
                    className="w-12 h-9 md:w-16 md:h-12 rounded-lg flex-shrink-0 bg-white/10 flex items-center justify-center"
                  >
                    <Lock className="w-3.5 h-3.5 text-white/60" />
                  </button>
                )}
              </div>

              {/* Zoom Controls */}
              <div className="flex gap-2 p-2 rounded-xl bg-black/50 backdrop-blur-sm">
                <button onClick={() => setZoom((prev) => Math.max(prev - 0.5, 1))} className="p-2 md:p-3 rounded-lg hover:bg-white/10 transition-colors">
                  <ZoomOut className="w-4 h-4 md:w-5 md:h-5 text-white" />
                </button>
                <span className="flex items-center px-2 text-xs md:text-sm text-white/70">{Math.round(zoom * 100)}%</span>
                <button onClick={() => setZoom((prev) => Math.min(prev + 0.5, 3))} className="p-2 md:p-3 rounded-lg hover:bg-white/10 transition-colors">
                  <ZoomIn className="w-4 h-4 md:w-5 md:h-5 text-white" />
                </button>
                <div className="w-px bg-white/20 mx-1" />
                <button onClick={() => setRotation((prev) => prev + 90)} className="p-2 md:p-3 rounded-lg hover:bg-white/10 transition-colors">
                  <RotateCcw className="w-4 h-4 md:w-5 md:h-5 text-white" />
                </button>
                <button onClick={() => { setZoom(1); setRotation(0); setPosition({ x: 0, y: 0 }); }} className="p-2 md:p-3 rounded-lg hover:bg-white/10 transition-colors">
                  <Maximize2 className="w-4 h-4 md:w-5 md:h-5 text-white" />
                </button>
              </div>
            </div>

            <div className="text-center mt-2 md:mt-3 text-xs md:text-sm text-white/60">
              {currentIndex + 1} de {isAuthenticated ? images.length : `${MAX_FREE_PHOTOS} (${images.length} total)`}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default VirtualTour;
