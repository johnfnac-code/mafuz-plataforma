/**
 * Espelho do Imoview no banco da MAFUZ (migração 20261208130000).
 *
 * A função imoview-leads-sync grava cada atendimento COMPLETO e a agenda; o
 * painel lê daqui em uma consulta, em vez de paginar a API do Imoview a cada
 * tela. A chave do Imoview nunca chega ao navegador.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AtendimentoResumo, AtendimentosResponse } from "./types";

const db = supabase as unknown as {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

export type ContagemItem = { nome: string; n: number };
export type CorretorPainel = { nome: string; total: number; em_atendimento: number; negocios: number; parados_7d: number };
export type PainelAtendimentos = {
  total: number;
  em_atendimento: number;
  negocios: number;
  descartados: number;
  qualificados: number;
  sem_interacao_7d: number;
  horas_primeira_resposta: number | null;
  por: Partial<Record<"funil" | "situacao" | "midia" | "termometro" | "unidade" | "mes", ContagemItem[]>>;
  corretores: CorretorPainel[];
  atualizado_em: string | null;
};

/** Converte "dd/mm/aaaa" (como as telas do Imoview usam) em "aaaa-mm-dd". */
export function dataISO(br?: string | null): string | null {
  const m = String(br ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d{2}-\d{2}$/.test(String(br ?? "")) ? String(br) : null;
}

export const usePainelAtendimentos = (f: { de?: string | null; ate?: string | null; finalidade?: "Venda" | "Aluguel" | null }) =>
  useQuery({
    queryKey: ["imoview", "espelho", "painel", f],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("mafuz_painel_atendimentos", { _de: f.de ?? null, _ate: f.ate ?? null, _finalidade: f.finalidade ?? null });
      if (error) throw new Error(error.message.includes("sem_permissao") ? "Só a administração vê os atendimentos do Imoview." : error.message);
      return data as PainelAtendimentos;
    },
  });

export type Interacao = { datahora?: string; descricao?: string; usuario?: string };
export type ImovelDoAtendimento = {
  codigo?: number; titulo?: string; tipo?: string; valor?: string; bairro?: string; cidade?: string; urlfotoprincipal?: string;
  numeroquartos?: number; areaprincipal?: string; datavisita?: string; parecer?: string;
};
export type AtendimentoCompleto = {
  atendimento: Record<string, unknown> & {
    codigo: number; funil?: string; situacao?: string; termometro?: string; midia?: string; campanha?: string; utm?: string; corretor?: string;
    unidadenome?: string; leadqualificado?: boolean; mql?: string; datahoraentradalead?: string; datahoraultimainteracao?: string;
    dataprevisaofechamento?: string; perfil?: Record<string, unknown>; lead?: Record<string, unknown>;
    imoveiscarrinho?: ImovelDoAtendimento[] | Record<string, never>; imoveisvisita?: ImovelDoAtendimento[] | Record<string, never>;
    imoveisproposta?: ImovelDoAtendimento[] | Record<string, never>; imoveisnegocio?: ImovelDoAtendimento[] | Record<string, never>;
    interacoes?: Interacao[];
  };
  sincronizado_em: string;
  agenda: Array<{ codigo?: number; titulo?: string; nometipo?: string; datahorainicio?: string; realizada?: boolean; nomeusuario?: string; resumoimovel?: string; notas?: Array<{ texto?: string; nomeusuario?: string; datahora?: string }> }>;
};

export const useAtendimentoDoLead = (leadId: string | null | undefined) =>
  useQuery({
    queryKey: ["imoview", "espelho", "lead", leadId],
    enabled: !!leadId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("mafuz_atendimento_do_lead", { _lead: leadId });
      if (error) return null; // sem permissão ou lead sem atendimento: a seção simplesmente não aparece
      return (data ?? null) as AtendimentoCompleto | null;
    },
  });

/** Lista do Imoview (que às vezes vem como {} quando vazia) como array. */
export const comoLista = <T,>(v: T[] | Record<string, never> | null | undefined): T[] => (Array.isArray(v) ? v : []);

/**
 * Atendimentos do espelho no formato AtendimentoResumo que as telas de
 * indicadores usam (etapa, mídia, termômetro, corretor, datas dd/mm/aaaa).
 * Só colunas leves: o atendimento completo fica para a ficha do lead.
 */
export async function atendimentosDoEspelho(p: { tipo?: "venda" | "aluguel" | string; finalidade?: 1 | 2; dataInicio?: string; dataFim?: string }): Promise<AtendimentosResponse> {
  const br = (iso: string | null) => {
    if (!iso) return undefined;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? undefined : d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
  };
  const fin = p.finalidade === 1 || p.tipo === "aluguel" ? "Aluguel" : p.finalidade === 2 || p.tipo === "venda" ? "Venda" : null;
  const lista: AtendimentoResumo[] = [];
  for (let de = 0; de < 20000; de += 1000) {
    let q = db.from("imoview_atendimentos")
      .select("codigo, finalidade, situacao, etapa, termometro, midia, corretor, corretor_codigo, unidade, campanha, entrada_em, ultima_interacao_em")
      .order("entrada_em", { ascending: false })
      .range(de, de + 999);
    if (fin) q = q.ilike("finalidade", fin);
    const ini = dataISO(p.dataInicio), fim = dataISO(p.dataFim);
    if (ini) q = q.gte("entrada_em", `${ini}T00:00:00-03:00`);
    if (fim) q = q.lte("entrada_em", `${fim}T23:59:59-03:00`);
    const { data, error } = await q;
    if (error) throw new Error(error.message.includes("permission") ? "Só a administração vê os atendimentos do Imoview." : error.message);
    for (const r of data ?? []) {
      const aberto = /em atendimento/i.test(r.situacao ?? "");
      lista.push({
        codigo: r.codigo, tipo: r.finalidade, tiponegocio: r.finalidade, etapa: r.etapa, motivodescarte: /descartado/i.test(r.situacao ?? "") ? r.situacao : undefined,
        termometro: r.termometro ?? "Indefinido", midiaorigem: r.midia, corretor: r.corretor || undefined,
        codigocorretor: r.corretor_codigo ?? undefined, unidade: r.unidade, ativo: aberto, ehativo: aberto,
        datacadastro: br(r.entrada_em), datacriacao: br(r.entrada_em), dataultimainteracao: br(r.ultima_interacao_em), ultimainteracao: br(r.ultima_interacao_em),
      });
    }
    if ((data ?? []).length < 1000) break;
  }
  return { quantidade: lista.length, lista };
}

/** Agenda do espelho no formato que as telas antigas esperavam (lista plana). */
export async function atividadesDoEspelho(p: { dataInicio?: string; dataFim?: string }) {
  let q = db.from("imoview_atividades").select("dados, tipo, usuario, inicio_em, realizada").order("inicio_em", { ascending: false }).limit(5000);
  const de = dataISO(p.dataInicio), ate = dataISO(p.dataFim);
  if (de) q = q.gte("inicio_em", `${de}T00:00:00-03:00`);
  if (ate) q = q.lte("inicio_em", `${ate}T23:59:59-03:00`);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const lista = (data ?? []).map((r: { dados: Record<string, unknown>; tipo: string | null; usuario: string | null; realizada: boolean | null }) => ({
    ...r.dados, tipo: r.tipo ?? undefined, responsavel: r.usuario ?? undefined, realizada: r.realizada,
  }));
  return { quantidade: lista.length, lista };
}
