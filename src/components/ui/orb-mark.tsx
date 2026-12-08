import { forwardRef, type SVGProps } from "react";

/**
 * Marca da inteligência Windoor (substitui o ícone genérico de "estrelinhas"
 * em toda a plataforma): uma órbita com o ponto de luz — mesmo traço dos
 * ícones lucide, aceita className e strokeWidth.
 */
type Props = SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number | string; absoluteStrokeWidth?: boolean };

export const OrbMark = forwardRef<SVGSVGElement, Props>(({ size = 24, strokeWidth = 2, className, absoluteStrokeWidth: _a, ...rest }, ref) => (
  <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...rest}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M7.2 14.2a5 5 0 0 0 8.9-1" />
    <circle cx="15.2" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
  </svg>
));
OrbMark.displayName = "OrbMark";

export default OrbMark;
