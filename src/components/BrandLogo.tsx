import { BRAND_NAME } from "@/lib/brand";

/**
 * Logo oficial da MAFUZ em vetor, traçado a partir do arquivo original:
 * monograma "M" (duas hastes e diagonais que não se encontram) e o nome MAFUZ.
 * Usa currentColor: no tema claro sai em tinta, no escuro sai em branco.
 * Arquivos soltos (SVG e PNG, branco e preto) em public/brand/.
 */

const MONO_PATH = "M635.8 36.6 635.8 374.0 667.7 374.0 667.7 5.8 667.7 0.0 635.8 0.0 633.4 0.0 501.5 126.9 521.0 147.1ZM317.4 0.0 313.8 0.0 281.8 0.0 281.8 4.5 281.8 374.0 313.8 374.0 313.8 35.5 429.5 147.6 449.0 127.4Z";
const WORD_PATH = "M174.0 659.5 193.5 659.5 193.5 449.0 174.0 449.0 174.0 456.7 98.5 624.7 19.5 456.6 19.5 449.0 0.0 449.0 0.0 659.5 19.5 659.5 19.5 502.4 89.9 652.1 107.6 652.0 174.0 504.3ZM306.6 449.0 230.1 656.1 239.3 659.5 249.6 659.5 272.6 597.3 364.2 597.3 387.3 659.5 397.8 659.5 406.9 656.1 330.0 449.0ZM280.2 576.8 318.3 473.6 356.6 576.8ZM459.5 659.5 459.5 563.8 560.8 563.8 560.8 544.2 459.5 544.2 459.5 468.5 579.7 468.5 579.7 449.0 440.0 449.0 440.0 659.5ZM810.7 468.5 932.0 468.5 805.9 640.0 802.7 640.0 802.7 659.5 960.7 659.5 960.7 640.0 832.0 640.0 958.1 468.5 958.7 468.5 958.7 449.0 810.7 449.0ZM634.0 449.0 614.5 449.0 614.5 604.2 615.0 609.5 615.8 614.1 617.3 619.3 619.5 624.5 621.1 627.5 622.9 630.4 624.8 633.3 627.1 636.2 629.4 638.8 632.7 642.0 638.3 646.7 644.4 650.8 647.6 652.6 651.9 654.8 659.0 657.8 662.6 659.0 667.4 660.4 675.2 662.1 679.0 662.7 684.1 663.2 688.1 663.4 693.2 663.5 701.2 663.1 706.3 662.5 710.1 661.8 717.8 660.1 722.6 658.6 726.2 657.3 733.1 654.3 739.8 650.7 743.7 648.1 746.7 646.0 752.1 641.3 756.9 636.2 759.2 633.3 761.1 630.4 762.9 627.5 764.5 624.5 765.9 621.4 767.0 618.2 768.0 615.0 768.7 611.7 769.3 607.3 769.5 602.9 769.5 449.0 750.0 449.0 750.0 603.6 749.8 606.2 749.4 608.9 748.7 611.5 747.8 614.1 746.2 617.3 744.3 620.5 742.0 623.6 739.8 626.0 736.8 628.9 734.1 631.1 730.4 633.6 727.2 635.5 722.9 637.6 719.3 639.1 714.6 640.7 710.6 641.8 705.6 642.8 701.4 643.4 696.2 643.9 692.0 644.0 687.8 643.9 682.6 643.4 678.4 642.8 673.4 641.8 669.4 640.7 664.7 639.1 660.2 637.2 656.0 635.0 652.1 632.6 648.6 630.0 645.4 627.2 642.6 624.2 640.1 621.2 638.1 618.0 636.5 614.8 635.3 611.5 634.3 606.9 634.0 602.9Z";
const MONO_VB = "281.8 0 386.0 374.0";
const WORD_VB = "0 449.0 960.7 214.5";


/* ------------------------------------------------------------------
   Mesma logo em partes, para animar (abertura do site e Gabi IA).
   O monograma em traços (cada haste e cada diagonal desenha na ordem)
   e o nome letra por letra. As medidas saem do mesmo traçado acima.
   ------------------------------------------------------------------ */
export const LOGO_ANIM = {
  monoViewBox: MONO_VB,
  /** recorte do monograma: as diagonais nascem no topo das hastes */
  monoClip: { x: 281.75, y: 0, width: 386.00, height: 374.00 },
  /** traços na ordem do desenho: haste esquerda sobe, diagonal desce, diagonal sobe, haste direita desce */
  monoStrokes: [
    { d: "M297.75 374V0", width: 32 },
    { d: "M297.2 0L439.25 137.5", width: 28 },
    { d: "M511.25 137L653.7 0", width: 28 },
    { d: "M651.75 0V374", width: 32 },
  ],
  wordViewBox: WORD_VB,
  /** M, A, F, U, Z */
  letters: ["M193.5 659.5 193.5 449.0 174.0 449.0 174.0 456.7 98.5 624.7 19.5 456.6 19.5 449.0 0.0 449.0 0.0 659.5 19.5 659.5 19.5 502.4 89.9 652.1 107.6 652.0 174.0 504.3 174.0 659.5Z", "M230.1 656.1 239.3 659.5 249.6 659.5 272.6 597.3 364.2 597.3 387.3 659.5 397.8 659.5 406.9 656.1 330.0 449.0 306.6 449.0ZM318.3 473.6 356.6 576.8 280.2 576.8Z", "M459.5 563.8 560.8 563.8 560.8 544.2 459.5 544.2 459.5 468.5 579.7 468.5 579.7 449.0 440.0 449.0 440.0 659.5 459.5 659.5Z", "M614.5 449.0 614.5 604.2 615.0 609.5 615.8 614.1 617.3 619.3 619.5 624.5 621.1 627.5 622.9 630.4 624.8 633.3 627.1 636.2 629.4 638.8 632.7 642.0 638.3 646.7 644.4 650.8 647.6 652.6 651.9 654.8 659.0 657.8 662.6 659.0 667.4 660.4 675.2 662.1 679.0 662.7 684.1 663.2 688.1 663.4 693.2 663.5 701.2 663.1 706.3 662.5 710.1 661.8 717.8 660.1 722.6 658.6 726.2 657.3 733.1 654.3 739.8 650.7 743.7 648.1 746.7 646.0 752.1 641.3 756.9 636.2 759.2 633.3 761.1 630.4 762.9 627.5 764.5 624.5 765.9 621.4 767.0 618.2 768.0 615.0 768.7 611.7 769.3 607.3 769.5 602.9 769.5 449.0 750.0 449.0 750.0 603.6 749.8 606.2 749.4 608.9 748.7 611.5 747.8 614.1 746.2 617.3 744.3 620.5 742.0 623.6 739.8 626.0 736.8 628.9 734.1 631.1 730.4 633.6 727.2 635.5 722.9 637.6 719.3 639.1 714.6 640.7 710.6 641.8 705.6 642.8 701.4 643.4 696.2 643.9 692.0 644.0 687.8 643.9 682.6 643.4 678.4 642.8 673.4 641.8 669.4 640.7 664.7 639.1 660.2 637.2 656.0 635.0 652.1 632.6 648.6 630.0 645.4 627.2 642.6 624.2 640.1 621.2 638.1 618.0 636.5 614.8 635.3 611.5 634.3 606.9 634.0 602.9 634.0 449.0Z", "M932.0 468.5 805.9 640.0 802.7 640.0 802.7 659.5 960.7 659.5 960.7 640.0 832.0 640.0 958.1 468.5 958.7 468.5 958.7 449.0 810.7 449.0 810.7 468.5Z"],
};

interface MonogramProps {
  className?: string;
  /** mantido por compatibilidade; o traço agora é o do logo oficial */
  strokeWidth?: number;
  title?: string;
}

export const MafuzMonogram = ({ className = "h-8 w-8", title }: MonogramProps) => (
  <svg
    viewBox={MONO_VB}
    className={className}
    fill="currentColor"
    preserveAspectRatio="xMidYMid meet"
    role={title ? "img" : undefined}
    aria-hidden={title ? undefined : true}
    aria-label={title}
  >
    <path d={MONO_PATH} />
  </svg>
);

export const MafuzWordmark = ({ className = "h-3 w-auto" }: { className?: string }) => (
  <svg viewBox={WORD_VB} className={className} fill="currentColor" fillRule="evenodd" aria-hidden>
    <path d={WORD_PATH} />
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
      <span className={`brand-logo inline-flex flex-col items-center justify-center ${TONE[variant]} ${className}`} aria-label={BRAND_NAME} role="img">
        <MafuzMonogram className="h-[56%] w-auto" />
        {showWordmark && <MafuzWordmark className="mt-[9%] h-[24%] w-auto" />}
      </span>
    );
  }
  return (
    <span className={`brand-logo inline-flex items-center gap-[0.55em] ${TONE[variant]} ${className}`} aria-label={BRAND_NAME} role="img">
      <MafuzMonogram className="h-full w-auto" />
      {showWordmark && <MafuzWordmark className="h-[46%] w-auto" />}
    </span>
  );
};

export default BrandLogo;
