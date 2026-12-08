import { useQuery } from "@tanstack/react-query";
import { imoview } from "./client";
import { atividadesDoEspelho, atendimentosDoEspelho } from "./espelho";
import type { ImoveisQuery, PagedQuery, AtendimentosQuery, TipoNegocio } from "./types";

const REFRESH = 60_000;
const LONG = 30 * 60_000;
const AGG = 5 * 60_000;

// ============= Listas auxiliares =============
export const useImoviewUnidades = () => useQuery({ queryKey: ["imoview", "unidades"], queryFn: imoview.unidades, staleTime: LONG });
export const useImoviewTiposImovel = () => useQuery({ queryKey: ["imoview", "tiposImovel"], queryFn: imoview.tiposImovel, staleTime: LONG });
export const useImoviewCidades = () => useQuery({ queryKey: ["imoview", "cidades"], queryFn: imoview.cidades, staleTime: LONG });
export const useImoviewEstados = () => useQuery({ queryKey: ["imoview", "estados"], queryFn: imoview.estados, staleTime: LONG });
export const useImoviewBairros = (codigoCidade: number | null) => useQuery({
  queryKey: ["imoview", "bairros", codigoCidade],
  queryFn: () => imoview.bairros(codigoCidade as number),
  enabled: codigoCidade != null, staleTime: LONG,
});
export const useImoviewTiposAtividades = () => useQuery({ queryKey: ["imoview", "tiposAtividades"], queryFn: imoview.tiposAtividades, staleTime: LONG });

// ============= Imóveis =============
export const useImoveisDisponiveis = (params: ImoveisQuery) => useQuery({
  queryKey: ["imoview", "imoveis", params],
  queryFn: () => imoview.imoveisDisponiveis(params),
  staleTime: REFRESH, refetchInterval: REFRESH, refetchOnWindowFocus: true,
});
export const useImoveisDisponiveisAll = (params: Omit<ImoveisQuery, "numeroPagina" | "numeroRegistros"> = {}) => useQuery({
  queryKey: ["imoview", "imoveisAll", params],
  queryFn: () => imoview.imoveisDisponiveisAll(params),
  staleTime: AGG,
});
export const useImovelDetalhes = (codigo: number | null) => useQuery({
  queryKey: ["imoview", "imovel", codigo],
  queryFn: () => imoview.imovelDetalhes(codigo as number),
  enabled: codigo != null, staleTime: REFRESH,
});

// ============= Condomínios =============
export const useImoviewCondominios = (params: PagedQuery) => useQuery({
  queryKey: ["imoview", "condominios", params],
  queryFn: () => imoview.condominios(params),
  staleTime: REFRESH,
});
export const useImoviewCondominiosAll = () => useQuery({
  queryKey: ["imoview", "condominiosAll"],
  queryFn: () => imoview.condominiosAll(),
  staleTime: AGG,
});

// ============= Vistorias =============
export const useImoviewVistorias = (params: PagedQuery = { numeroPagina: 1, numeroRegistros: 20 }) => useQuery({
  queryKey: ["imoview", "vistorias", params],
  queryFn: () => imoview.vistorias(params),
  staleTime: REFRESH,
});
export const useImoveisVistoria = (params: PagedQuery) => useQuery({
  queryKey: ["imoview", "imoveisVistoria", params],
  queryFn: () => imoview.imoveisVistoria(params),
  staleTime: REFRESH,
});

// ============= Atendimentos =============
export const useImoviewAtendimentos = (params: AtendimentosQuery) => useQuery({
  queryKey: ["imoview", "atendimentos", params],
  queryFn: () => imoview.atendimentos(params),
  staleTime: REFRESH,
});
export const useImoviewAtendimentosAll = (params: Omit<AtendimentosQuery, "numeroPagina" | "numeroRegistros"> = {}) => useQuery({
  queryKey: ["imoview", "atendimentosAll", params],
  // Atendimentos vêm do espelho no banco (a API não tem a versão "App_" que estas telas chamavam).
  queryFn: () => atendimentosDoEspelho(params),
  staleTime: AGG,
});

// ============= Clientes =============
export const useImoviewPessoas = (params: PagedQuery = { numeroPagina: 1, numeroRegistros: 20 }) => useQuery({
  queryKey: ["imoview", "pessoas", params],
  queryFn: () => imoview.pessoas(params),
  staleTime: REFRESH,
});
export const useImoviewPessoasAll = () => useQuery({
  queryKey: ["imoview", "pessoasAll"],
  queryFn: () => imoview.pessoasAll(),
  staleTime: AGG,
});
export const useImoviewEmpresas = (params: PagedQuery = { numeroPagina: 1, numeroRegistros: 20 }) => useQuery({
  queryKey: ["imoview", "empresas", params],
  queryFn: () => imoview.empresas(params),
  staleTime: REFRESH,
});

// ============= Usuários =============
export const useImoviewUsuarios = (params: PagedQuery = { numeroPagina: 1, numeroRegistros: 20 }) => useQuery({
  queryKey: ["imoview", "usuarios", params],
  queryFn: () => imoview.usuarios(params),
  staleTime: REFRESH,
});
export const useImoviewUsuariosAll = () => useQuery({
  queryKey: ["imoview", "usuariosAll"],
  queryFn: () => imoview.usuariosAll(),
  staleTime: AGG,
});
export const useImoviewCorretores = () => useQuery({
  queryKey: ["imoview", "corretores"],
  queryFn: () => imoview.corretores(),
  staleTime: LONG,
});

// ============= Agenda =============
export const useImoviewAtividades = (params: PagedQuery & { dataInicio?: string; dataFim?: string }) => useQuery({
  queryKey: ["imoview", "atividades", params],
  queryFn: () => imoview.atividades(params),
  staleTime: REFRESH,
});
export const useImoviewAtividadesAll = (params: { dataInicio?: string; dataFim?: string } = {}) => useQuery({
  queryKey: ["imoview", "atividadesAll", params],
  // Agenda vem do espelho no banco (a API devolve agrupada por dia e pagina por atividade).
  queryFn: () => atividadesDoEspelho(params),
  staleTime: AGG,
});

// ============= Movimentos =============
export const useImoviewMovimentos = (params: PagedQuery & { dataInicio?: string; dataFim?: string }) => useQuery({
  queryKey: ["imoview", "movimentos", params],
  queryFn: () => imoview.movimentos(params),
  staleTime: REFRESH,
});

// ============= Indicadores agregados =============
/** Último dia válido do mês (handles fev/30/31). */
function lastDayOfMonth(mes: number, ano: number): number {
  return new Date(ano, mes, 0).getDate();
}

export function useImoviewIndicators(tipo: TipoNegocio, mes?: number, ano?: number) {
  const finalidade = tipo === "venda" ? 2 : 1;
  const dataInicio = mes && ano ? `01/${String(mes).padStart(2, "0")}/${ano}` : undefined;
  const dataFim = mes && ano ? `${lastDayOfMonth(mes, ano)}/${String(mes).padStart(2, "0")}/${ano}` : undefined;
  const atendimentos = useImoviewAtendimentosAll({ tipo, dataInicio, dataFim });
  const imoveis = useImoveisDisponiveisAll({ finalidade });
  return {
    atendimentos, imoveis,
    isLoading: atendimentos.isLoading || imoveis.isLoading,
    error: atendimentos.error || imoveis.error,
  };
}
