/**
 * Rascunho do anúncio — sobrevive a sair da página.
 *
 * ── O RELATO ───────────────────────────────────────────────────────────────
 * "Ao tentar cadastrar um imóvel, quando se clica no ambiente navegável de
 * demonstração para visualizar como funciona, ao terminar a navegação e clicar
 * no X para sair da tela ele fecha todo o progresso do cadastro do imóvel e
 * volta para o CRM."
 *
 * ── POR QUE ISTO E NÃO SÓ "CONSERTAR O X" ──────────────────────────────────
 * O wizard tem sete passos e guardava tudo em estado de componente: qualquer
 * desmontagem apagava o trabalho inteiro. A demonstração 3D é UM caminho para
 * isso; os outros existem e são igualmente comuns — apertar Voltar do
 * navegador, recarregar sem querer, o chunk da página ser recarregado depois de
 * um deploy (lazyWithRetry), a sessão piscar e o guard de autenticação
 * redirecionar. Todos custavam o formulário inteiro.
 *
 * Guardar o rascunho resolve a classe do problema em vez de um caminho dela.
 *
 * ── O QUE NÃO É GUARDADO ───────────────────────────────────────────────────
 * Os documentos de titularidade (`verifiedDocs`) carregam objetos `File`, que
 * não sobrevivem a JSON — e não deveriam: o navegador não permite recriar um
 * File a partir de texto, e fingir que o upload continua lá seria pior que
 * pedir de novo. Fotos são URLs (já subiram) e ficam.
 *
 * O rascunho é por usuário: em máquina compartilhada, o anúncio de um não pode
 * aparecer no formulário do outro.
 */

/** Sobe a versão quando o formato do formulário mudar de forma incompatível. */
const DRAFT_VERSION = 1;

/** Rascunho velho não vale: preço e disponibilidade mudam. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

const chave = (userId: string) => `ws_listing_draft_v${DRAFT_VERSION}_${userId}`;

/** Campos que não podem ir para o JSON (objetos File). */
const NAO_SERIALIZAVEIS = ["verifiedDocs"] as const;

export interface ListingDraft<T> {
  step: string;
  form: T;
  savedAt: number;
}

interface Guardado {
  version: number;
  step: string;
  form: Record<string, unknown>;
  savedAt: number;
}

/**
 * Guarda o rascunho. Silencioso de propósito: em janela privada o
 * localStorage lança, e não conseguir salvar o rascunho não pode interromper
 * quem está preenchendo o anúncio.
 */
export const saveListingDraft = <T extends Record<string, unknown>>(
  userId: string,
  step: string,
  form: T,
): void => {
  if (!userId) return;
  try {
    const limpo: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form)) {
      if (!(NAO_SERIALIZAVEIS as readonly string[]).includes(k)) limpo[k] = v;
    }
    const payload: Guardado = {
      version: DRAFT_VERSION,
      step,
      form: limpo,
      savedAt: Date.now(),
    };
    localStorage.setItem(chave(userId), JSON.stringify(payload));
  } catch {
    // Sem persistência: o formulário continua funcionando em memória.
  }
};

/**
 * Lê o rascunho. Devolve null quando não há, quando é de outra versão do
 * formulário, quando passou da validade ou quando o conteúdo não é utilizável —
 * em qualquer desses casos restaurar seria pior que começar limpo.
 */
export const loadListingDraft = <T>(userId: string): ListingDraft<T> | null => {
  if (!userId) return null;
  try {
    const cru = localStorage.getItem(chave(userId));
    if (!cru) return null;

    const parsed = JSON.parse(cru) as Guardado | null;
    if (!parsed || parsed.version !== DRAFT_VERSION) return null;
    if (typeof parsed.form !== "object" || parsed.form === null) return null;
    if (!Number.isFinite(parsed.savedAt) || Date.now() - parsed.savedAt > MAX_AGE_MS) return null;

    return { step: parsed.step, form: parsed.form as T, savedAt: parsed.savedAt };
  } catch {
    // JSON corrompido — trata como ausência.
    return null;
  }
};

/** Apaga o rascunho. Chamado quando o anúncio é enviado com sucesso. */
export const clearListingDraft = (userId: string): void => {
  if (!userId) return;
  try {
    localStorage.removeItem(chave(userId));
  } catch {
    // Nada a fazer.
  }
};

/**
 * O rascunho tem progresso que valha restaurar?
 *
 * Compara com o formulário VAZIO em vez de olhar "campo preenchido": o form
 * nasce com `purpose: "sell"`, `destination: "residencial"` e afins, que são
 * padrões e não trabalho de ninguém. Nome, e-mail e telefone também não contam
 * — quem preenche esses é o perfil do usuário, sozinho, no primeiro render.
 *
 * Sem essa distinção, um aviso de "rascunho recuperado" apareceria para quem
 * abriu a página e não digitou nada.
 */
export const draftHasContent = (
  form: Record<string, unknown>,
  vazio: Record<string, unknown>,
): boolean => {
  const doPerfil = new Set(["name", "email", "phone"]);
  for (const [k, v] of Object.entries(form)) {
    if (doPerfil.has(k)) continue;
    if ((NAO_SERIALIZAVEIS as readonly string[]).includes(k)) continue;
    if (JSON.stringify(v) !== JSON.stringify(vazio[k])) return true;
  }
  return false;
};

/** Dono do rascunho de quem ainda não entrou na conta. Vira do usuário depois do login. */
export const RASCUNHO_VISITANTE = "visitante";

const CHAVE_ENVIO = "mfz_anuncio_envio_pendente";
const VALIDADE_ENVIO_MS = 24 * 60 * 60 * 1000;

/**
 * O visitante terminou os passos e clicou em Enviar: falta só entrar na conta.
 * Fica no localStorage (e não na sessão) porque a confirmação de e-mail do
 * cadastro pode abrir outra aba.
 */
export const marcarEnvioPendente = (): void => {
  try { localStorage.setItem(CHAVE_ENVIO, String(Date.now())); } catch { /* sem persistência */ }
};

export const envioPendente = (): boolean => {
  try {
    const t = Number(localStorage.getItem(CHAVE_ENVIO));
    return Number.isFinite(t) && t > 0 && Date.now() - t < VALIDADE_ENVIO_MS;
  } catch {
    return false;
  }
};

export const limparEnvioPendente = (): void => {
  try { localStorage.removeItem(CHAVE_ENVIO); } catch { /* nada */ }
};
