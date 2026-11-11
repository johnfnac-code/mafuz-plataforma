import { storageKey } from "@/lib/brand";
import { PASSWORD_ERROR_MESSAGE } from "@/lib/passwordPolicy";

/**
 * Ida e volta do login social.
 *
 * O `redirect_to` enviado ao Supabase precisa estar na allowlist do projeto
 * (Authentication → URL Configuration). Quando não está, o GoTrue **não**
 * devolve erro: ele manda o usuário para o Site URL — a home — e ele aterrissa
 * deslogado, sem mensagem nenhuma. Era exatamente o sintoma relatado ("volta
 * pro site sem nada"), e acontecia porque o destino ia embutido no redirect
 * (`/dashboard`, `/anunciar`, o que viesse no `?redirect=`): cada variação
 * precisava estar liberada uma a uma no painel.
 *
 * Aqui o `redirect_to` é FIXO — uma única URL a liberar — e o destino real
 * viaja no sessionStorage, que o provedor não tem como descartar.
 */
export const OAUTH_CALLBACK_PATH = "/auth/callback";

const DEST_KEY = storageKey("post-login-dest");
const DEFAULT_DEST = "/painel";

/**
 * Aceita só caminho interno. `//evil.com` é rejeitado de propósito: o navegador
 * lê isso como protocol-relative, e concatenado a uma origem vira um destino
 * que não é nosso.
 */
export const safeInternalPath = (path: string | null | undefined): string | null => {
  if (!path) return null;
  if (!path.startsWith("/")) return null;
  if (path.startsWith("//")) return null;
  if (path.startsWith("/\\")) return null;
  return path;
};

/** URL fixa de retorno do provedor — a única que precisa estar na allowlist. */
export const oauthRedirectTo = (): string =>
  `${window.location.origin}${OAUTH_CALLBACK_PATH}`;

export const rememberPostLoginDest = (path: string | null | undefined): void => {
  const dest = safeInternalPath(path);
  try {
    if (dest) sessionStorage.setItem(DEST_KEY, dest);
    else sessionStorage.removeItem(DEST_KEY);
  } catch {
    // sessionStorage indisponível (modo privado) — cai no destino padrão.
  }
};

/** Lê e consome o destino: um retorno de login só vale uma vez. */
export const consumePostLoginDest = (): string => {
  try {
    const dest = safeInternalPath(sessionStorage.getItem(DEST_KEY));
    sessionStorage.removeItem(DEST_KEY);
    return dest || DEFAULT_DEST;
  } catch {
    return DEFAULT_DEST;
  }
};

const extractUrlError = (): string | null => {
  if (typeof window === "undefined") return null;
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  return (
    query.get("error_description") ||
    query.get("error") ||
    hash.get("error_description") ||
    hash.get("error") ||
    null
  );
};

/**
 * Capturado UMA vez, na carga do módulo. Erro de OAuth só chega em navegação de
 * página inteira, então a foto tirada no boot é a verdade — e ler de um valor
 * imutável evita a corrida entre quem mostra o toast e quem decide para onde ir,
 * que era o risco de cada tela reler `window.location` no seu próprio efeito.
 */
const CAPTURED_URL_ERROR = extractUrlError();

export const readAuthUrlError = (): string | null => CAPTURED_URL_ERROR;

/**
 * Tira o erro da barra de endereços. Só é chamado quando há erro — nunca quando
 * há `access_token` no hash, que é o que o supabase-js ainda precisa ler.
 */
export const clearAuthUrlError = (): void => {
  if (typeof window === "undefined" || !CAPTURED_URL_ERROR) return;
  window.history.replaceState({}, "", window.location.pathname);
};

export const mapAuthError = (msg: string): string => {
  const m = (msg || "").toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  // Erros de OAuth: sem estas linhas o usuário via só a mensagem crua do
  // Google/Supabase, que não diz o que fazer.
  if (m.includes("provider is not enabled") || m.includes("unsupported provider"))
    return "Login com Google indisponível no momento. Use e-mail e senha ou fale com o suporte.";
  if (m.includes("redirect_uri_mismatch") || m.includes("requested path is invalid"))
    return "Falha na configuração do login social. Já estamos avisados — use e-mail e senha por enquanto.";
  if (m.includes("access_denied") || m.includes("consent"))
    return "Você cancelou a autorização no Google. Tente novamente ou use e-mail e senha.";
  if (m.includes("server_error") || m.includes("unexpected_failure"))
    return "O provedor de login falhou. Tente novamente em instantes ou use e-mail e senha.";
  // Vinculação de contas — o usuário já tem cadastro por e-mail e senha.
  if (m.includes("identity_already_exists") || m.includes("identity is already linked"))
    return "Esta conta Google já está vinculada a um usuário.";
  if (m.includes("manual_linking_disabled"))
    return "A vinculação de contas está desativada no servidor. Fale com o suporte.";
  if (m.includes("email_exists") || m.includes("email address is already"))
    return "Já existe uma conta com este e-mail. Entre com e-mail e senha e vincule o Google em Configurações → Segurança.";
  if (m.includes("single_identity_not_deletable") || m.includes("only identity"))
    return "Esta é a única forma de acesso da conta. Cadastre uma senha antes de desvincular.";
  if (m.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.";
  if (m.includes("password should be") || m.includes("weak password")) return PASSWORD_ERROR_MESSAGE;
  if (m.includes("user already registered") || m.includes("already been registered")) return "Este e-mail já está cadastrado.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
  if (m.includes("network") || m.includes("failed to fetch")) return "Falha de conexão. Verifique sua internet e tente novamente.";
  if (m.includes("over_email_send_rate_limit")) return "Limite de envio de e-mails atingido. Aguarde alguns instantes.";
  return msg || "Não foi possível concluir. Tente novamente.";
};
