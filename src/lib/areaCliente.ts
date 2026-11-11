import { GABI_BASE } from "@/lib/gabiApi";

/**
 * Área do cliente (mafuz.site/minha-area) com login pelo WhatsApp.
 *
 * O cliente informa o celular, recebe um código de 6 dígitos no WhatsApp da
 * MAFUZ e entra. O acesso (token assinado pelo servidor da Gabi, 30 dias) fica
 * só neste navegador. Não existe senha nem conta no site.
 */

const CHAVE = "mafuz-area-acesso";
const EVENTO = "mafuz-area";

export type AlertaArea = {
  filtros: { finalidade?: "venda" | "locacao"; tipo?: string; cidade?: string; bairros?: string[]; preco_min?: number; preco_max?: number; dormitorios_min?: number };
  ativo: boolean;
  ultimoEnvio: number | null;
};

export type DadosArea = {
  nome: string;
  fone: string;
  favoritos: string[];
  alerta: AlertaArea | null;
  visitas: { codigo: string; bairro: string; data: string; hora: string; url: string | null; status: "confirmada" | "aguardando_confirmacao" | "cancelada" }[];
  selecoes: { url: string; titulo: string; imoveis: number; ts: number }[];
  vistos: string[];
};

export const areaDisponivel = () => !!GABI_BASE;

export const tokenArea = (): string | null => {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
};

const avisar = () => {
  try {
    window.dispatchEvent(new Event(EVENTO));
  } catch {
    /* sem janela */
  }
};

export const salvarToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(CHAVE, t);
    else localStorage.removeItem(CHAVE);
  } catch {
    /* navegação privada */
  }
  avisar();
};

export const aoMudarArea = (fn: () => void) => {
  window.addEventListener(EVENTO, fn);
  return () => window.removeEventListener(EVENTO, fn);
};

export class ErroArea extends Error {
  status: number;
  constructor(m: string, status = 0) {
    super(m);
    this.status = status;
  }
}

async function chamar<T>(caminho: string, init: RequestInit = {}, comToken = true): Promise<T> {
  if (!GABI_BASE) throw new ErroArea("A área do cliente está indisponível no momento.");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const tk = tokenArea();
  if (comToken && tk) headers.Authorization = `Bearer ${tk}`;
  let r: Response;
  try {
    r = await fetch(`${GABI_BASE}${caminho}`, { ...init, headers: { ...headers, ...((init.headers as Record<string, string>) || {}) } });
  } catch {
    throw new ErroArea("Sem conexão. Tente de novo em instantes.");
  }
  const j = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (r.status === 401 && comToken) salvarToken(null);
  if (!r.ok) throw new ErroArea(j.erro || `Erro ${r.status}`, r.status);
  return j;
}

export const pedirCodigo = (telefone: string) => chamar<{ ok: boolean }>("/site/codigo", { method: "POST", body: JSON.stringify({ telefone }) }, false);

export const entrarComCodigo = async (telefone: string, codigo: string) => {
  const j = await chamar<DadosArea & { token: string }>("/site/entrar", { method: "POST", body: JSON.stringify({ telefone, codigo }) }, false);
  salvarToken(j.token);
  return j;
};

export const minhaArea = () => chamar<DadosArea>("/site/minha-area");

export const favoritarNaArea = async (codigo: string, acao: "adicionar" | "remover") => {
  const j = await chamar<{ favoritos: string[] }>("/site/favoritos", { method: "POST", body: JSON.stringify({ codigo, acao }) });
  avisar();
  return j.favoritos;
};

export const definirAlerta = (dados: { filtros?: AlertaArea["filtros"]; ativo?: boolean }) =>
  chamar<{ alerta: AlertaArea | null }>("/site/alerta", { method: "POST", body: JSON.stringify(dados) }).then((j) => j.alerta);

export const sairDaArea = () => salvarToken(null);

/** (31) 99999-9999 a partir de 5531999999999. */
export const foneBonito = (f: string) => {
  const d = String(f || "").replace(/\D/g, "").replace(/^55/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : f;
};
