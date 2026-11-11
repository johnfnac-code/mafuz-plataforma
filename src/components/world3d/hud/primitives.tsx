/**
 * Primitivas visuais do HUD do Mundo 3D.
 *
 * O HUD flutua sobre uma cena 3D escura e ocupa o mesmo espaço do conteúdo —
 * por isso ele tem a própria linguagem de vidro escuro em vez de herdar os
 * tokens claros do site. O dourado da marca é o único acento.
 */

import { forwardRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Painel de vidro escuro — base de todos os blocos do HUD. */
export const Panel = forwardRef<HTMLDivElement, { className?: string; children: ReactNode }>(
  ({ className, children }, ref) => (
    <div
      ref={ref}
      className={cn(
        "rounded-2xl border border-white/10 bg-[#0c121a]/85 text-[#dfe9f2] shadow-2xl backdrop-blur-md",
        className,
      )}
    >
      {children}
    </div>
  ),
);
Panel.displayName = "Panel";

type HudButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "gold" | "ghost";
  active?: boolean;
};

export const HudButton = forwardRef<HTMLButtonElement, HudButtonProps>(
  ({ className, variant = "ghost", active = false, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
        "disabled:pointer-events-none disabled:opacity-45",
        variant === "gold"
          ? "bg-[#8c8a85] text-[#1a1408] hover:brightness-110"
          : "border border-white/12 bg-white/5 text-[#cfdeea] hover:border-[#8c8a85]/70 hover:text-white",
        active && variant === "ghost" && "border-[#8c8a85] bg-[#8c8a85]/15 text-white",
        className,
      )}
      {...props}
    />
  ),
);
HudButton.displayName = "HudButton";

/** Chip de atalho (bairros e camadas). */
export const Chip = ({
  children,
  active = false,
  onClick,
}: {
  children: ReactNode;
  active?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "rounded-none border px-3 py-1 text-[11.5px] transition-colors",
      active
        ? "border-[#8c8a85] bg-[#8c8a85]/15 text-white"
        : "border-white/12 bg-white/5 text-[#cfdeea] hover:border-[#8c8a85]/70 hover:text-white",
    )}
  >
    {children}
  </button>
);

/** Seção retrátil do painel principal. */
export const Section = ({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-white/10 pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#8c8a85]"
      >
        {title}
        <ChevronDown
          className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open && <div className="mt-2 space-y-2">{children}</div>}
    </div>
  );
};

/** Linha rotulada com um controle à direita (sliders, selects). */
export const ControlRow = ({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children: ReactNode;
}) => (
  <div className="flex items-center gap-2">
    <span className="w-[86px] shrink-0 text-[11.5px] text-[#9db4c8]">{label}</span>
    <div className="min-w-0 flex-1">{children}</div>
    {value && <span className="w-14 shrink-0 text-right text-[11px] tabular-nums text-[#c9d9e6]">{value}</span>}
  </div>
);
