import { supabase } from "@/integrations/supabase/client";
import type {
  ImoveisQuery, ImoveisResponse, ImovelDetalheResponse,
  CondominiosResponse, ListaResponse, PagedQuery,
  AtendimentosQuery, AtendimentosResponse,
  ClientesResponse, UsuariosResponse, EmpreendimentosResponse,
} from "./types";
import { fetchImoveisFromDb } from "./dbAdapter";

const FUNCTION_NAME = "imoview";
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;

interface CallOpts { aggregate?: boolean }

async function callImoview<T>(
  endpoint: string,
  params: Record<string, string | number> = {},
  opts: CallOpts = {},
): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
  }
  if (opts.aggregate) qs.append("__all", "1");

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Não autenticado. Faça login para acessar o Imoview.");

  const url = `${SUPABASE_URL}/functions/v1/${FUNCTION_NAME}/${endpoint}${qs.toString() ? "?" + qs.toString() : ""}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => res.statusText);
    throw new Error(`Imoview ${res.status}: ${txt.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

const wrap = (q: object) => ({ parametros: JSON.stringify(q) });

export const imoview = {
  // Listas auxiliares
  unidades: () => callImoview<ListaResponse>("Imovel/RetornarListaUnidades"),
  tiposImovel: () => callImoview<ListaResponse>("Imovel/RetornarListaTiposImoveis"),
  cidades: () => callImoview<ListaResponse>("Imovel/RetornarCidadesDisponiveis"),
  estados: () => callImoview<string[]>("Imovel/RetornarEstadosDisponiveis"),
  destinacoes: () => callImoview<ListaResponse<string>>("Imovel/RetornarListaDestinacoes"),
  finalidades: () => callImoview<ListaResponse<string>>("Imovel/RetornarListaFinalidades"),
  bairros: (codigoCidade: number) =>
    callImoview<ListaResponse>("Imovel/RetornarBairrosDisponiveis", wrap({ codigoCidade })),
  tiposGarantia: () => callImoview<ListaResponse>("Movimento/RetornarTiposGarantias"),
  tiposChaves: () => callImoview<ListaResponse>("Imovel/RetornarListaTiposChaves"),
  tiposAtividades: () => callImoview<ListaResponse>("Agenda/RetornarTiposAtividades"),

  // Imóveis — lê de public.properties (sincronizado pelo cron imoview-sync) em vez
  // de chamar a API ao vivo. Vira ~1 query SQL no lugar de ~109 chamadas upstream.
  // Veja src/integrations/imoview/dbAdapter.ts para limitações (finalidade, captação).
  imoveisDisponiveis: (p: ImoveisQuery) => fetchImoveisFromDb(p),
  /** Versão agregada — retorna até 5000 rows do DB (sem paginação upstream). */
  imoveisDisponiveisAll: (p: Omit<ImoveisQuery, "numeroPagina" | "numeroRegistros"> = {}) =>
    fetchImoveisFromDb(p, { aggregate: true }),

  imovelDetalhes: (codigoImovel: number) =>
    callImoview<ImovelDetalheResponse>("Imovel/RetornarDetalhesImovelDisponivel", wrap({ codigoImovel })),

  imoveisVistoria: (p: PagedQuery) =>
    callImoview<ImoveisResponse>("Imovel/RetornarImoveisVistoria", wrap(p)),

  // Condomínios
  condominios: (p: PagedQuery) =>
    callImoview<CondominiosResponse>("Imovel/RetornarCondominiosDisponiveis", wrap(p)),
  condominiosAll: () =>
    callImoview<CondominiosResponse>("Imovel/RetornarCondominiosDisponiveis", wrap({}), { aggregate: true }),

  // Atendimentos / CRM (endpoint oficial Imoview: App_RetornarAtendimentos)
  atendimentos: (p: AtendimentosQuery) =>
    callImoview<AtendimentosResponse>("Atendimento/App_RetornarAtendimentos", wrap({ numeroPagina: 1, numeroRegistros: 20, ...p })),
  atendimentosAll: (p: Omit<AtendimentosQuery, "numeroPagina" | "numeroRegistros"> = {}) =>
    callImoview<AtendimentosResponse>("Atendimento/App_RetornarAtendimentos", wrap(p), { aggregate: true }),

  // Clientes (App_RetornarPessoas / Empresas — endpoints oficiais)
  pessoas: (p: PagedQuery) =>
    callImoview<ClientesResponse>("Cliente/App_RetornarPessoas", wrap({ numeroPagina: 1, numeroRegistros: 20, ...p })),
  pessoasAll: () =>
    callImoview<ClientesResponse>("Cliente/App_RetornarPessoas", wrap({}), { aggregate: true }),
  empresas: (p: PagedQuery) =>
    callImoview<ClientesResponse>("Cliente/App_RetornarEmpresas", wrap({ numeroPagina: 1, numeroRegistros: 20, ...p })),

  // Usuários (App_RetornarUsuarios)
  usuarios: (p: PagedQuery) =>
    callImoview<UsuariosResponse>("Usuario/App_RetornarUsuarios", wrap({ numeroPagina: 1, numeroRegistros: 20, ...p })),
  usuariosAll: () =>
    callImoview<UsuariosResponse>("Usuario/App_RetornarUsuarios", wrap({}), { aggregate: true }),
  corretores: () => callImoview<UsuariosResponse>("Usuario/App_RetornarCorretores"),

  // Agenda
  atividades: (p: PagedQuery & { dataInicio?: string; dataFim?: string }) =>
    callImoview<ListaResponse>("Agenda/RetornarAtividades", wrap({ numeroPagina: 1, numeroRegistros: 20, ...p })),
  atividadesAll: (p: { dataInicio?: string; dataFim?: string } = {}) =>
    callImoview<ListaResponse>("Agenda/RetornarAtividades", wrap(p), { aggregate: true }),

  // Movimentos
  movimentos: (p: PagedQuery & { dataInicio?: string; dataFim?: string }) =>
    callImoview<ListaResponse>("Movimento/RetornarMovimentos", wrap({ numeroPagina: 1, numeroRegistros: 20, ...p })),

  // Vistorias
  vistorias: (p: PagedQuery) =>
    callImoview<ListaResponse>("Vistoria/App_RetornarLista", wrap({ numeroPagina: 1, numeroRegistros: 20, ...p })),
};
