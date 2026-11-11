/**
 * Política de senha do cadastro.
 *
 * O mínimo anterior era 6 caracteres sem nenhuma outra exigência, e uma conta
 * de teste passou com uma senha trivial. Como a plataforma guarda CPF, CRECI,
 * biometria e a carteira de dados de lead, a conta de um corretor comprometida
 * expõe a carteira inteira — daí o requisito de composição, não só tamanho.
 *
 * Regra aplicada no cadastro e na redefinição de senha. O login NÃO revalida:
 * quem já tem conta com senha antiga continua entrando (e é empurrado para
 * trocar quando redefine), senão a mudança tranca usuários existentes fora.
 */

export const PASSWORD_MIN_LENGTH = 8;

/** A partir daqui a senha conta como "forte" no medidor. */
export const PASSWORD_RECOMMENDED_LENGTH = 12;

export const PASSWORD_MAX_LENGTH = 128;

export interface PasswordRule {
  id: string;
  /** Texto mostrado na checklist abaixo do campo. */
  label: string;
  test: (password: string) => boolean;
}

export const PASSWORD_RULES: PasswordRule[] = [
  {
    id: "length",
    label: `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres`,
    test: (p) => p.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: "lowercase",
    label: "Uma letra minúscula (a-z)",
    test: (p) => /[a-z]/.test(p),
  },
  {
    id: "uppercase",
    label: "Uma letra maiúscula (A-Z)",
    test: (p) => /[A-Z]/.test(p),
  },
  {
    id: "number",
    label: "Um número (0-9)",
    test: (p) => /\d/.test(p),
  },
  {
    id: "symbol",
    label: "Um símbolo (@ # $ ! * …)",
    // Qualquer coisa que não seja letra, número ou espaço. Cobre acentuação
    // como símbolo? Não: letras acentuadas são \p{L} e ficam de fora.
    test: (p) => /[^\p{L}\p{N}\s]/u.test(p),
  },
];

export interface PasswordCheck {
  valid: boolean;
  /** Ids das regras ainda não atendidas, na ordem de PASSWORD_RULES. */
  failed: string[];
  /** Primeira mensagem de erro, para exibir junto ao campo. */
  message: string | null;
}

export const checkPassword = (password: string): PasswordCheck => {
  const value = password ?? "";
  const failed = PASSWORD_RULES.filter((r) => !r.test(value)).map((r) => r.id);

  if (value.length > PASSWORD_MAX_LENGTH) {
    return {
      valid: false,
      failed: [...failed, "max"],
      message: `A senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.`,
    };
  }

  return {
    valid: failed.length === 0,
    failed,
    message: failed.length === 0 ? null : PASSWORD_ERROR_MESSAGE,
  };
};

export const isStrongPassword = (password: string): boolean =>
  checkPassword(password).valid;

export const PASSWORD_ERROR_MESSAGE =
  `A senha precisa de ao menos ${PASSWORD_MIN_LENGTH} caracteres, com maiúscula, minúscula, número e símbolo.`;

export type PasswordStrength = "weak" | "medium" | "strong";

/**
 * Medidor mostrado ao usuário. "strong" exige, além de todas as regras, o
 * comprimento recomendado — é o empurrão para 12+ sem bloquear em 8.
 */
export const passwordStrength = (password: string): PasswordStrength => {
  const value = password ?? "";
  const passed = PASSWORD_RULES.filter((r) => r.test(value)).length;

  if (!checkPassword(value).valid) {
    return passed >= 3 ? "medium" : "weak";
  }
  return value.length >= PASSWORD_RECOMMENDED_LENGTH ? "strong" : "medium";
};

export const PASSWORD_STRENGTH_LABEL: Record<PasswordStrength, string> = {
  weak: "Fraca",
  medium: "Boa",
  strong: "Forte",
};
