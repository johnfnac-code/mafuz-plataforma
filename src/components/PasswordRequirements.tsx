import { Check, X } from "lucide-react";
import {
  PASSWORD_RULES,
  PASSWORD_STRENGTH_LABEL,
  passwordStrength,
  type PasswordStrength,
} from "@/lib/passwordPolicy";

/**
 * Checklist viva dos requisitos de senha.
 *
 * Mostrar as regras só no erro do submit faz o usuário adivinhar o que falta e
 * tentar de novo; aqui cada item marca em verde enquanto ele digita. Só aparece
 * depois do primeiro caractere para não poluir o formulário em branco.
 */

const BAR_CLASS: Record<PasswordStrength, string> = {
  weak: "w-1/3 bg-destructive",
  medium: "w-2/3 bg-amber-500",
  strong: "w-full bg-green-600",
};

const TEXT_CLASS: Record<PasswordStrength, string> = {
  weak: "text-destructive",
  medium: "text-amber-600",
  strong: "text-green-600",
};

interface PasswordRequirementsProps {
  password: string;
  /** Oculta a lista enquanto o campo está vazio. */
  show?: boolean;
  className?: string;
}

const PasswordRequirements = ({
  password,
  show,
  className = "",
}: PasswordRequirementsProps) => {
  const visible = show ?? password.length > 0;
  if (!visible) return null;

  const strength = passwordStrength(password);

  return (
    <div className={`mt-2 ${className}`} data-testid="password-requirements">
      {/* Medidor */}
      <div className="flex items-center gap-2 mb-2">
        <div className="flex-1 h-1 rounded-full bg-border overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${BAR_CLASS[strength]}`}
          />
        </div>
        <span className={`text-[10px] uppercase tracking-wider ${TEXT_CLASS[strength]}`}>
          {PASSWORD_STRENGTH_LABEL[strength]}
        </span>
      </div>

      <ul className="space-y-1">
        {PASSWORD_RULES.map((rule) => {
          const ok = rule.test(password);
          return (
            <li
              key={rule.id}
              data-testid={`password-rule-${rule.id}`}
              data-ok={ok}
              className={`flex items-center gap-1.5 text-[11px] transition-colors ${
                ok ? "text-green-600" : "text-muted-foreground"
              }`}
            >
              {ok ? (
                <Check className="w-3 h-3 shrink-0" aria-hidden />
              ) : (
                <X className="w-3 h-3 shrink-0 opacity-50" aria-hidden />
              )}
              <span>{rule.label}</span>
              <span className="sr-only">{ok ? "requisito atendido" : "requisito pendente"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default PasswordRequirements;
