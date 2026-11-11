import { useState, useEffect, useRef, ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { imagemCdn, srcSetCdn, cdnAtivo, hostOtimizavel } from "@/lib/imagemOtimizada";

interface SmartImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "loading" | "srcSet"> {
  src: string;
  alt: string;
  /** Provided sizes attribute, e.g. "(min-width: 1024px) 33vw, 100vw" */
  sizes?: string;
  /** Aspect ratio (w/h) used to render placeholder area; default 4/3 */
  aspectRatio?: number;
  /** Eager-load (above-the-fold). Defaults to false (lazy). */
  eager?: boolean;
  /** fetchPriority hint */
  priority?: "high" | "low" | "auto";
  /** wrapper className */
  wrapperClassName?: string;
  /** Skeleton variant */
  skeletonVariant?: "shimmer" | "blur" | "minimal";
}

/**
 * Premium responsive image:
 * - Generates srcSet for Unsplash & Supabase Storage URLs (width param) when supported
 * - Skeleton + fade-in
 * - Lazy/eager + fetchPriority + decoding=async
 * - decode() before reveal to avoid jank
 */
const isUnsplash = (u: string) => /images\.unsplash\.com/.test(u);
const isSupabaseStorage = (u: string) => /\/storage\/v1\/object\/public\//.test(u);

const widthify = (url: string, w: number): string => {
  // No site publicado, Imoview e Storage passam pela CDN de imagens (WebP na largura certa).
  if (cdnAtivo() && hostOtimizavel(url)) return imagemCdn(url, w, w > 1200 ? 70 : 72);
  try {
    if (isUnsplash(url)) {
      const u = new URL(url);
      u.searchParams.set("w", String(w));
      u.searchParams.set("q", w > 1200 ? "75" : "70");
      u.searchParams.set("auto", "format");
      u.searchParams.set("fit", "crop");
      return u.toString();
    }
    if (isSupabaseStorage(url)) {
      // Supabase image transformation (if enabled): /render/image/public/...
      const u = new URL(url);
      u.searchParams.set("width", String(w));
      u.searchParams.set("quality", w > 1200 ? "75" : "65");
      return u.toString();
    }
  } catch {
    /* ignore */
  }
  return url;
};

const buildSrcSet = (url: string): string | undefined => {
  const cdn = srcSetCdn(url);
  if (cdn) return cdn;
  if (!isUnsplash(url) && !isSupabaseStorage(url)) return undefined;
  const widths = [400, 640, 960, 1280, 1600, 1920];
  return widths.map((w) => `${widthify(url, w)} ${w}w`).join(", ");
};

const SmartImage = ({
  src,
  alt,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
  aspectRatio,
  eager = false,
  priority = "auto",
  wrapperClassName,
  skeletonVariant = "shimmer",
  className,
  onLoad,
  onError,
  ...rest
}: SmartImageProps) => {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Se a CDN de imagens falhar (ex.: publicado fora da Netlify), volta para a foto original.
  const [semCdn, setSemCdn] = useState(false);
  useEffect(() => setSemCdn(false), [src]);
  const srcSet = semCdn ? undefined : buildSrcSet(src);
  // Use a sensible default fallback width
  const optimizedSrc = semCdn ? src : isUnsplash(src) || isSupabaseStorage(src) || (cdnAtivo() && hostOtimizavel(src)) ? widthify(src, 1280) : src;

  useEffect(() => {
    const el = imgRef.current;
    if (!el) return;
    if (el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [src]);

  const handleLoad: ImgHTMLAttributes<HTMLImageElement>["onLoad"] = (e) => {
    // Decode for smoother reveal
    const img = e.currentTarget;
    if (img.decode) {
      img.decode().then(() => setLoaded(true)).catch(() => setLoaded(true));
    } else {
      setLoaded(true);
    }
    onLoad?.(e);
  };

  return (
    <div
      className={cn("relative overflow-hidden bg-muted/40", wrapperClassName)}
      style={aspectRatio ? { aspectRatio: `${aspectRatio}` } : undefined}
    >
      {/* Skeleton */}
      {!loaded && (
        <div
          className={cn(
            "absolute inset-0",
            skeletonVariant === "shimmer" &&
              "bg-gradient-to-br from-muted/30 via-muted/60 to-muted/30 animate-pulse",
            skeletonVariant === "blur" && "bg-muted/50 backdrop-blur-xl",
            skeletonVariant === "minimal" && "bg-muted/30"
          )}
          aria-hidden="true"
        >
          {skeletonVariant === "shimmer" && (
            <div
              className="absolute inset-0 -translate-x-full animate-[shimmer_1.6s_infinite] bg-gradient-to-r from-transparent via-white/10 to-transparent"
              style={{ animationName: "shimmer" }}
            />
          )}
        </div>
      )}

      <img
        ref={imgRef}
        src={optimizedSrc}
        srcSet={srcSet}
        sizes={sizes}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        // @ts-expect-error fetchpriority is valid lowercase HTML
        fetchpriority={priority}
        onLoad={handleLoad}
        onError={(e) => {
          if (!semCdn && optimizedSrc !== src) setSemCdn(true);
          onError?.(e);
        }}
        className={cn(
          "transition-opacity duration-500",
          loaded ? "opacity-100" : "opacity-0",
          className
        )}
        {...rest}
      />
    </div>
  );
};

export default SmartImage;
