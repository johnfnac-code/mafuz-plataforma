import { BRAND_NAME } from "@/lib/brand";

/**
 * Identidade MAFUZ desenhada em vetor: o monograma "M" em traço fino
 * (duas hastes e um vértice central) e o nome em Jost com tracking largo.
 * Usa currentColor, então acompanha o tema claro/escuro sem trocar arquivo.
 */

interface MonogramProps {
  className?: string;
  strokeWidth?: number;
  title?: string;
}

export const MafuzMonogram = ({ className = "h-8 w-8", strokeWidth = 3.2, title }: MonogramProps) => (
  <svg
    viewBox="0 0 100 100"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="square"
    strokeLinejoin="miter"
    role={title ? "img" : undefined}
    aria-hidden={title ? undefined : true}
    aria-label={title}
  >
    <path d="M18 90V10L50 66L82 10V90" />
  </svg>
);

interface BrandLogoProps {
  className?: string;
  /** light = branco (sobre foto), dark = tinta, adaptive = cor do texto do tema */
  variant?: "light" | "dark" | "adaptive";
  showWordmark?: boolean;
  /** stacked = monograma sobre o nome (como no logo original) */
  layout?: "inline" | "stacked";
}

const TONE: Record<NonNullable<BrandLogoProps["variant"]>, string> = {
  light: "text-white",
  dark: "text-[hsl(var(--ink))]",
  adaptive: "text-foreground",
};

const BrandLogo = ({
  className = "h-8 w-auto",
  variant = "adaptive",
  showWordmark = true,
  layout = "inline",
}: BrandLogoProps) => {
  if (layout === "stacked") {
    return (
      <span className={`brand-logo inline-flex flex-col items-center justify-center ${TONE[variant]} ${className}`} aria-label={BRAND_NAME}>
        <MafuzMonogram className="h-[62%] w-auto aspect-square" strokeWidth={2.6} />
        {showWordmark && (
          <span className="brand-logo-stack-word mt-[5px] font-display font-normal uppercase leading-none tracking-[0.5em] pl-[0.5em] text-[10px] md:text-[11px]">
            {BRAND_NAME}
          </span>
        )}
      </span>
    );
  }
  return (
    <span className={`brand-logo inline-flex items-center gap-[0.55em] ${TONE[variant]} ${className}`} aria-label={BRAND_NAME}>
      <MafuzMonogram className="h-full w-auto aspect-square" strokeWidth={3.4} />
      {showWordmark && (
        <span className="font-display font-light uppercase leading-none tracking-[0.36em] whitespace-nowrap text-[0.8em]">
          {BRAND_NAME}
        </span>
      )}
    </span>
  );
};

export default BrandLogo;
