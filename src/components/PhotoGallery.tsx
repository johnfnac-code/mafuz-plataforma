import { useState, useEffect } from "react";
import { motion, useMotionValue } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { trackNeighborhoodEvent } from "@/lib/neighborhoodMetrics";
import SmartImage from "@/components/SmartImage";

import { mediaUrl } from "@/lib/media";

const alphavilleImg = mediaUrl("neighborhoods/alphaville.webp");
const vilaDaSerraImg = mediaUrl("neighborhoods/vila-da-serra.webp");
const vista1 = mediaUrl("neighborhoods/vista-1.webp");
const vista2 = mediaUrl("neighborhoods/vista-2.webp");
const vista3 = mediaUrl("neighborhoods/vista-3.webp");

type Direction = "left" | "right";

interface PhotoItem {
  id: number;
  order: number;
  x: string;
  y: string;
  zIndex: number;
  direction: Direction;
  src: string;
  alt: string;
  slug: string;
  label: string;
  city: string;
}

const photos: PhotoItem[] = [
  { id: 1, order: 0, x: "-460px", y: "26px", zIndex: 30, direction: "left", src: vista1, alt: "Mata e mirante natural — Nova Lima", slug: "vila-da-serra", label: "Vila da Serra", city: "Nova Lima" },
  { id: 2, order: 1, x: "-230px", y: "38px", zIndex: 40, direction: "left", src: alphavilleImg, alt: "Alphaville Lagoa dos Ingleses", slug: "alphaville-lagoa-dos-ingleses", label: "Alphaville", city: "Lagoa dos Ingleses" },
  { id: 3, order: 2, x: "0px", y: "0px", zIndex: 50, direction: "right", src: vilaDaSerraImg, alt: "Botânico Shopping — Vila da Serra", slug: "vila-da-serra", label: "Vila da Serra", city: "Nova Lima" },
  { id: 4, order: 3, x: "230px", y: "38px", zIndex: 40, direction: "right", src: vista2, alt: "Praça aérea — Belo Horizonte", slug: "alphaville-lagoa-dos-ingleses", label: "Alphaville", city: "Nova Lima" },
  { id: 5, order: 4, x: "460px", y: "26px", zIndex: 30, direction: "left", src: vista3, alt: "Avenida corporativa — Belo Horizonte", slug: "vila-da-serra", label: "Vila da Serra", city: "Nova Lima" },
];

interface PhotoGalleryProps {
  animationDelay?: number;
}

export const PhotoGallery = ({ animationDelay = 0.2 }: PhotoGalleryProps) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setIsLoaded(true), animationDelay * 1000 + 300);
    return () => clearTimeout(t);
  }, [animationDelay]);

  const containerVariants = {
    hidden: { opacity: 1 },
    visible: { opacity: 1, transition: { staggerChildren: 0.12, delayChildren: 0.1 } },
  };

  const photoVariants = {
    hidden: () => ({ x: 0, y: 0, rotate: 0, scale: 1 }),
    visible: (custom: { x: string; y: string; order: number }) => ({
      x: custom.x,
      y: custom.y,
      rotate: 0,
      scale: 1,
      transition: { type: "spring" as const, stiffness: 70, damping: 14, mass: 1, delay: custom.order * 0.12 },
    }),
  };

  const handleClick = (slug: string, label: string) => {
    trackNeighborhoodEvent(slug, "gallery_click", { label });
    navigate(`/bairro/${slug}`);
  };

  return (
    <div className="relative flex items-center justify-center w-full overflow-hidden" style={{ height: 460 }}>
      <motion.div
        className="relative flex items-center justify-center"
        variants={containerVariants}
        initial="hidden"
        animate={isLoaded ? "visible" : "hidden"}
      >
        {[...photos].reverse().map((p) => (
          <motion.div
            key={p.id}
            className="absolute"
            style={{ zIndex: p.zIndex }}
            variants={photoVariants}
            custom={{ x: p.x, y: p.y, order: p.order }}
          >
            <Photo
              src={p.src}
              alt={p.alt}
              direction={p.direction}
              width={310}
              height={220}
              label={p.label}
              city={p.city}
              onClick={() => handleClick(p.slug, p.label)}
            />
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
};

function getRandomNumberInRange(min: number, max: number) {
  return Math.random() * (max - min) + min;
}

interface PhotoProps {
  src: string;
  alt: string;
  direction?: Direction;
  width: number;
  height: number;
  className?: string;
  label: string;
  city: string;
  onClick: () => void;
}

const Photo = ({ src, alt, direction, width, height, className, label, city, onClick }: PhotoProps) => {
  const [rotation, setRotation] = useState(0);
  const x = useMotionValue(200);
  const y = useMotionValue(200);

  useEffect(() => {
    const r = getRandomNumberInRange(1.5, 3.5) * (direction === "left" ? -1 : 1);
    setRotation(r);
  }, [direction]);

  const handleMouse = (event: React.MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    x.set(event.clientX - rect.left);
    y.set(event.clientY - rect.top);
  };
  const resetMouse = () => { x.set(200); y.set(200); };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      whileHover={{ scale: 1.06, rotate: 0, zIndex: 60, transition: { duration: 0.25 } }}
      initial={{ rotate: 0 }}
      animate={{ rotate: rotation }}
      onMouseMove={handleMouse}
      onMouseLeave={resetMouse}
      style={{ width: width + 16, height: height + 16 }}
      className={cn(
        "group relative rounded-2xl overflow-hidden cursor-pointer",
        "bg-card p-2 shadow-[0_8px_30px_-10px_rgba(0,0,0,0.25)] border border-border/40",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
        className
      )}
      aria-label={`Ver bairro ${label}`}
    >
      <div className="relative w-full h-full overflow-hidden rounded-xl">
        <SmartImage
          src={src}
          alt={alt}
          width={width}
          height={height}
          eager
          priority="high"
          sizes={`${width}px`}
          wrapperClassName="absolute inset-0"
          draggable={false}
          className="w-full h-full object-cover pointer-events-none select-none transition-transform duration-500 group-hover:scale-110"
          skeletonVariant="shimmer"
        />
        {/* Hover overlay with label */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end p-3">
          <div className="text-left">
            <p className="text-white font-display text-sm font-semibold leading-tight">{label}</p>
            <p className="text-white/80 text-[10px] uppercase tracking-wider">{city}</p>
          </div>
        </div>
      </div>
    </motion.button>
  );
};

export default PhotoGallery;
