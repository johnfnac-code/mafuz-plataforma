import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const LANGS = [
  { code: "pt", label: "PT", name: "Português", flag: "🇧🇷" },
  { code: "en", label: "EN", name: "English", flag: "🇺🇸" },
  { code: "es", label: "es", name: "Español", flag: "🇪🇸" },
] as const;

const LanguageSwitcher = ({ compact = false }: { compact?: boolean }) => {
  const { i18n } = useTranslation();
  const current = (i18n.resolvedLanguage || i18n.language || "pt").slice(0, 2);
  const active = LANGS.find((l) => l.code === current) ?? LANGS[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Idioma"
        className="h-7 w-7 rounded-full border border-border/40 hover:border-foreground/40 transition-all flex items-center justify-center text-sm leading-none"
      >
        <span className="grayscale-[20%] opacity-90" aria-hidden>{active.flag}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[150px]">
        {LANGS.map((l) => (
          <DropdownMenuItem
            key={l.code}
            onClick={() => i18n.changeLanguage(l.code)}
            className={`gap-2 ${l.code === current ? "font-semibold text-primary" : ""}`}
          >
            <span className="text-base leading-none" aria-hidden>{l.flag}</span>
            <span className="text-sm">{l.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default LanguageSwitcher;