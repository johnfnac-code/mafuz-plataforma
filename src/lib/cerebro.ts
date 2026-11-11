/**
 * 2º Cérebro da MAFUZ.
 *
 * Duas camadas:
 *  1. `coletarFatos` lê o que o usuário logado pode ver no Supabase (a RLS
 *     decide: o corretor só enxerga o que é dele) e resume em números prontos.
 *  2. `responderLocal` responde as perguntas de rotina direto desses números,
 *     sem depender de servidor. Quando o servidor da Gabi está no ar, a pergunta
 *     vai para lá com os mesmos fatos e as memórias, e a IA responde com mais
 *     contexto (conversas do WhatsApp, anotações da equipe, histórico).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as unknown as SupabaseClient;

export type Linha = Record<string, unknown>;

export interface CorretorFato {
  id: string;
  nome: string;
  leads: number;
  avancados: number;
  fechados: number;
  visitas: number;
  visitasConcluidas: number;
  conversao: number;
  respostaMin: number | null;
}

export interface VisitaFato {
  id: string;
  data: string;
  hora: string;
  cliente: string;
  imovel: string;
  status: string;
  corretor: string;
}

export interface Fatos {
  geradoEm: string;
  semana: { inicio: string; fim: string };
  leads: {
    semana: number;
    mes: number;
    trimestre: number;
    origens30: [string, number][];
    semPrimeiroContato: number;
    recentes: { nome: string; origem: string; quando: string }[];
  };
  captacoes: {
    semana: number;
    mes: number;
    anunciosSemana: number;
    carteiraSemana: number;
    lista: { titulo: string; bairro: string; quando: string; origem: string }[];
  };
  visitas: {
    hoje: VisitaFato[];
    semanaTotal: number;
    semanaConcluidas: number;
    semanaCanceladas: number;
    naoConcluidas: VisitaFato[];
    atrasadas: VisitaFato[];
  };
  corretores: CorretorFato[];
  aprovacoes: { pendentes: number; lista: { titulo: string; bairro: string; dono: string; quando: string }[] };
  buscas: { ativas: number; porDia: { dia: string; n: number }[]; porStatus: [string, number][] };
  carteira: { publicados: number; porBairro: [string, number][] };
}

const AVANCADOS = ["visit_scheduled", "visit_done", "negotiation", "documentation", "won"];

const inicioDaSemana = (d = new Date()) => {
  const x = new Date(d);
  const dia = x.getDay(); // 0 = domingo
  const delta = dia === 0 ? 6 : dia - 1; // semana começa na segunda
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - delta);
  return x;
};

const iso = (d: Date) => d.toISOString();
const diaISO = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

export const rotuloOrigem = (o: string | null | undefined) => {
  const t = (o || "").toLowerCase();
  if (!t) return "Não informado";
  if (/imoview/.test(t)) return "Imoview";
  if (/whats|gabi/.test(t)) return "WhatsApp · Gabi";
  if (/instagram|\big\b/.test(t)) return "Instagram";
  if (/facebook|meta|\bfb\b/.test(t)) return "Meta Ads";
  if (/google|cpc/.test(t)) return "Google";
  if (/calculadora|avalia|valuation/.test(t)) return "Calculadora de valor";
  if (/anunc|listing/.test(t)) return "Anuncie na Mafuz";
  if (/schedule|visita/.test(t)) return "Agendar visita";
  if (/zap|viva|olx|portal/.test(t)) return "Portais";
  if (/site|home|marketplace|page|contato|briefing|24h/.test(t)) return "Site";
  return o!.charAt(0).toUpperCase() + o!.slice(1);
};

const mediana = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const contar = <T,>(itens: T[], chave: (i: T) => string) => {
  const m = new Map<string, number>();
  for (const i of itens) m.set(chave(i), (m.get(chave(i)) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

/** Monta os fatos a partir de linhas já lidas (separado para testar sem banco). */
export function montarFatos(
  entrada: {
    agencia: Linha[];
    site: Linha[];
    corretores: Linha[];
    visitas: Linha[];
    anuncios: Linha[];
    novosImoveis: Linha[];
    publicados: Linha[];
    buscas: Linha[];
  },
  agora = new Date(),
): Fatos {
  const semanaIni = inicioDaSemana(agora);
  const semanaFim = new Date(semanaIni.getTime() + 7 * 86400000);
  const d30 = agora.getTime() - 30 * 86400000;
  const d90 = agora.getTime() - 90 * 86400000;
  const t = (v: unknown) => Date.parse(String(v || ""));
  const hoje = diaISO(agora);

  const agencia = entrada.agencia;
  const site = entrada.site;
  const todosLeads = [
    ...agencia.map((l) => ({ nome: String(l.name || "Sem nome"), origem: rotuloOrigem(String(l.external_source || l.source || "")), quando: String(l.created_at) })),
    ...site.map((l) => ({
      nome: String(l.name || "Sem nome"),
      origem: l.utm_source ? rotuloOrigem(String(l.utm_source)) : rotuloOrigem(String(l.origin || l.contact_type || "site")),
      quando: String(l.created_at),
    })),
  ].sort((a, b) => t(b.quando) - t(a.quando));

  const nomePorId = new Map<string, string>();
  const nomePorUser = new Map<string, string>();
  for (const c of entrada.corretores) {
    nomePorId.set(String(c.id), String(c.broker_name || "Corretor"));
    if (c.broker_user_id) nomePorUser.set(String(c.broker_user_id), String(c.broker_name || "Corretor"));
  }

  const visitas: VisitaFato[] = entrada.visitas.map((v) => {
    const p = (v.property || {}) as Linha;
    return {
      id: String(v.id),
      data: String(v.scheduled_date || ""),
      hora: String(v.scheduled_time || "").slice(0, 5),
      cliente: String(v.buyer_name || "Cliente"),
      imovel: [p.title, p.neighborhood].filter(Boolean).join(" · ") || "Imóvel",
      status: String(v.status || "pending"),
      corretor: nomePorUser.get(String(v.broker_id || "")) || "",
    };
  });
  const naSemana = visitas.filter((v) => {
    const d = Date.parse(`${v.data}T12:00:00`);
    return d >= semanaIni.getTime() && d < semanaFim.getTime();
  });
  const aberta = (v: VisitaFato) => v.status !== "completed" && v.status !== "cancelled";

  // Corretores (90 dias)
  const porCorretor = new Map<string, CorretorFato & { tempos: number[] }>();
  const pega = (id: string, nome: string) => {
    const r = porCorretor.get(id) || { id, nome, leads: 0, avancados: 0, fechados: 0, visitas: 0, visitasConcluidas: 0, conversao: 0, respostaMin: null, tempos: [] };
    porCorretor.set(id, r);
    return r;
  };
  for (const l of agencia) {
    if (t(l.created_at) < d90 || !l.assigned_broker_id) continue;
    const id = String(l.assigned_broker_id);
    const r = pega(id, nomePorId.get(id) || "Corretor");
    r.leads += 1;
    if (AVANCADOS.includes(String(l.stage))) r.avancados += 1;
    if (l.stage === "won") r.fechados += 1;
    if (l.last_contact_at) {
      const m = (t(l.last_contact_at) - t(l.created_at)) / 60000;
      if (m >= 0) r.tempos.push(m);
    }
  }
  const idPorUser = new Map<string, string>();
  for (const c of entrada.corretores) if (c.broker_user_id) idPorUser.set(String(c.broker_user_id), String(c.id));
  for (const v of entrada.visitas) {
    const id = idPorUser.get(String(v.broker_id || ""));
    if (!id || Date.parse(`${v.scheduled_date}T12:00:00`) < d90) continue;
    const r = pega(id, nomePorId.get(id) || "Corretor");
    r.visitas += 1;
    if (v.status === "completed") r.visitasConcluidas += 1;
  }
  const corretores = [...porCorretor.values()]
    .map(({ tempos, ...r }) => ({ ...r, respostaMin: mediana(tempos), conversao: r.leads ? Math.round((r.fechados / r.leads) * 100) : 0 }))
    .sort((a, b) => b.fechados - a.fechados || b.visitasConcluidas - a.visitasConcluidas || b.avancados - a.avancados || b.leads - a.leads);

  // Captações = anúncios recebidos + imóveis novos na carteira
  const anuncios = entrada.anuncios;
  const novos = entrada.novosImoveis;
  const naSemanaTs = (v: unknown) => t(v) >= semanaIni.getTime();
  const capLista = [
    ...anuncios.map((a) => ({ titulo: String(a.title || a.property_type || "Anúncio"), bairro: String(a.neighborhood || ""), quando: String(a.created_at), origem: "Anuncie na Mafuz" })),
    ...novos.map((p) => ({ titulo: String(p.title || "Imóvel"), bairro: String(p.neighborhood || ""), quando: String(p.created_at), origem: p.external_source ? "Imoview" : "Painel" })),
  ].sort((a, b) => t(b.quando) - t(a.quando));

  // Buscas ativas
  const buscas = entrada.buscas;
  const ativas = buscas.filter((b) => ["queued", "processing", "pending_review"].includes(String(b.status)));
  const porDia: { dia: string; n: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(agora.getTime() - i * 86400000);
    const k = diaISO(d);
    porDia.push({ dia: k, n: buscas.filter((b) => String(b.created_at || "").slice(0, 10) === k).length });
  }

  const pendentes = anuncios.filter((a) => a.status === "pending" || a.status === "pending_approval");

  return {
    geradoEm: iso(agora),
    semana: { inicio: diaISO(semanaIni), fim: diaISO(new Date(semanaFim.getTime() - 86400000)) },
    leads: {
      semana: todosLeads.filter((l) => naSemanaTs(l.quando)).length,
      mes: todosLeads.filter((l) => t(l.quando) >= d30).length,
      trimestre: todosLeads.filter((l) => t(l.quando) >= d90).length,
      origens30: contar(todosLeads.filter((l) => t(l.quando) >= d30), (l) => l.origem),
      semPrimeiroContato: agencia.filter((l) => !l.last_contact_at && t(l.created_at) >= d30).length,
      recentes: todosLeads.slice(0, 8),
    },
    captacoes: {
      semana: capLista.filter((c) => naSemanaTs(c.quando)).length,
      mes: capLista.filter((c) => t(c.quando) >= d30).length,
      anunciosSemana: anuncios.filter((a) => naSemanaTs(a.created_at)).length,
      carteiraSemana: novos.filter((p) => naSemanaTs(p.created_at)).length,
      lista: capLista.slice(0, 12),
    },
    visitas: {
      hoje: visitas.filter((v) => v.data === hoje && v.status !== "cancelled").sort((a, b) => a.hora.localeCompare(b.hora)),
      semanaTotal: naSemana.length,
      semanaConcluidas: naSemana.filter((v) => v.status === "completed").length,
      semanaCanceladas: naSemana.filter((v) => v.status === "cancelled").length,
      naoConcluidas: naSemana.filter(aberta).sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`)),
      atrasadas: naSemana.filter((v) => aberta(v) && Date.parse(`${v.data}T${v.hora || "23:59"}:00`) < agora.getTime()),
    },
    corretores,
    aprovacoes: {
      pendentes: pendentes.length,
      lista: pendentes.slice(0, 8).map((a) => ({
        titulo: String(a.title || a.property_type || "Anúncio"),
        bairro: String(a.neighborhood || ""),
        dono: String(a.owner_name || ""),
        quando: String(a.created_at),
      })),
    },
    buscas: { ativas: ativas.length, porDia, porStatus: contar(buscas, (b) => String(b.status)) },
    carteira: {
      publicados: entrada.publicados.length,
      porBairro: contar(entrada.publicados, (p) => String(p.neighborhood || "Sem bairro")).slice(0, 10),
    },
  };
}

/** Lê o banco (dentro do que a RLS libera) e devolve os fatos. */
export async function coletarFatos(agencyId: string | null): Promise<Fatos> {
  const d90 = new Date(Date.now() - 90 * 86400000).toISOString();
  const d90dia = d90.slice(0, 10);
  const vazio = { data: [] as Linha[] };
  const ok = <T,>(r: { data: T[] | null } | null) => (r?.data || []) as Linha[];

  // Cada leitura é independente: se uma tabela falhar (permissão, coluna), as outras seguem.
  const ler = async (q: () => PromiseLike<{ data: unknown[] | null }>) => {
    try {
      return await q();
    } catch {
      return vazio;
    }
  };
  const [agencia, site, corretores, visitas, anuncios, novos, publicados, buscas] = await Promise.all([
    agencyId
      ? ler(() => db.from("agency_leads").select("id, name, source, external_source, stage, assigned_broker_id, created_at, last_contact_at").eq("agency_user_id", agencyId).gte("created_at", d90).limit(5000))
      : Promise.resolve(vazio),
    ler(() => db.from("leads").select("id, name, origin, utm_source, contact_type, created_at").gte("created_at", d90).limit(5000)),
    agencyId ? ler(() => db.from("agency_brokers").select("id, broker_name, broker_user_id").eq("agency_user_id", agencyId)) : Promise.resolve(vazio),
    ler(() => db.from("appointments").select("id, status, scheduled_date, scheduled_time, buyer_name, broker_id, property:properties(title, neighborhood)").gte("scheduled_date", d90dia).limit(3000)),
    ler(() => db.from("pending_listings").select("id, title, property_type, neighborhood, status, owner_name, created_at, source").gte("created_at", d90).limit(1000)),
    ler(() => db.from("properties").select("id, title, neighborhood, created_at, external_source").gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(1000)),
    ler(() => db.from("properties").select("neighborhood").eq("status", "published").range(0, 999)),
    ler(() => db.from("property_search_queue").select("id, status, created_at").order("created_at", { ascending: false }).limit(500)),
  ]);

  // O total vem da contagem (a leitura de linhas é limitada a 1.000 pelo PostgREST).
  const totalPublicados = await ler(async () => {
    const r = await db.from("properties").select("id", { count: "exact", head: true }).eq("status", "published");
    return { data: [], count: r.count ?? null } as { data: unknown[]; count: number | null };
  });

  const fatos = montarFatos({
    agencia: ok(agencia as { data: Linha[] | null }),
    site: ok(site as { data: Linha[] | null }),
    corretores: ok(corretores as { data: Linha[] | null }),
    visitas: ok(visitas as { data: Linha[] | null }),
    anuncios: ok(anuncios as { data: Linha[] | null }),
    novosImoveis: ok(novos as { data: Linha[] | null }),
    publicados: ok(publicados as { data: Linha[] | null }),
    buscas: ok(buscas as { data: Linha[] | null }),
  });
  const total = (totalPublicados as { count?: number | null }).count;
  if (typeof total === "number" && total > fatos.carteira.publicados) fatos.carteira.publicados = total;
  return fatos;
}

/* ─── Respostas de rotina ─────────────────────────────────── */

const n = (x: number) => x.toLocaleString("pt-BR");
const quando = (s: string) => {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};
const dataCurta = (s: string) => {
  const d = new Date(`${s}T12:00:00`);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
};
export const tempoResposta = (min: number | null) => {
  if (min === null) return "sem registro";
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 48 * 60) return `${(min / 60).toFixed(1).replace(".", ",")} h`;
  return `${Math.round(min / 1440)} dias`;
};

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Resposta pronta para as perguntas de rotina; `null` quando não reconhece. */
export function responderLocal(pergunta: string, f: Fatos): string | null {
  const p = sem(pergunta);

  if (/capta|anuncio|anuncia|entrou na carteira|imoveis novos|novos imoveis/.test(p)) {
    const mes = /mes|30 dias/.test(p);
    const total = mes ? f.captacoes.mes : f.captacoes.semana;
    const linhas = f.captacoes.lista
      .filter((c) => (mes ? Date.now() - Date.parse(c.quando) < 30 * 86400000 : Date.parse(c.quando) >= Date.parse(`${f.semana.inicio}T00:00:00`)))
      .slice(0, 6)
      .map((c) => `- ${c.titulo}${c.bairro ? `, ${c.bairro}` : ""} · ${c.origem} · ${quando(c.quando)}`);
    return [
      `**${n(total)} ${total === 1 ? "captação" : "captações"} ${mes ? "nos últimos 30 dias" : "nesta semana"}.**`,
      mes ? "" : `${n(f.captacoes.anunciosSemana)} pelo Anuncie na Mafuz e ${n(f.captacoes.carteiraSemana)} novos na carteira do Imoview.`,
      linhas.length ? `\n${linhas.join("\n")}` : "",
    ].filter(Boolean).join("\n");
  }

  if (/melhor corretor|ranking|quem (mais )?(vende|converte|fecha)|desempenho|performance/.test(p)) {
    const top = f.corretores.slice(0, 5);
    if (!top.length) return "Ainda não há leads atribuídos a corretores nos últimos 90 dias, então não dá para comparar desempenho.";
    const lider = top[0];
    return [
      `**${lider.nome}** lidera nos últimos 90 dias: ${n(lider.fechados)} ${lider.fechados === 1 ? "fechamento" : "fechamentos"}, ${n(lider.visitasConcluidas)} visitas concluídas e ${n(lider.leads)} leads (conversão de ${lider.conversao}%, 1ª resposta em ${tempoResposta(lider.respostaMin)}).`,
      "",
      "| Corretor | Leads | Visitas feitas | Fechados | Conversão | 1ª resposta |",
      "|---|---:|---:|---:|---:|---:|",
      ...top.map((c) => `| ${c.nome} | ${n(c.leads)} | ${n(c.visitasConcluidas)} | ${n(c.fechados)} | ${c.conversao}% | ${tempoResposta(c.respostaMin)} |`),
      "",
      "Critério: fechamentos, depois visitas concluídas, depois leads que avançaram no funil.",
    ].join("\n");
  }

  if (/visita/.test(p)) {
    if (/hoje/.test(p)) {
      if (!f.visitas.hoje.length) return "Nenhuma visita marcada para hoje.";
      return [`**${f.visitas.hoje.length} ${f.visitas.hoje.length === 1 ? "visita hoje" : "visitas hoje"}:**`, ...f.visitas.hoje.map((v) => `- ${v.hora} · ${v.cliente} · ${v.imovel}${v.corretor ? ` · ${v.corretor}` : ""}`)].join("\n");
    }
    const abertas = f.visitas.naoConcluidas;
    return [
      `**${n(abertas.length)} ${abertas.length === 1 ? "visita ainda não concluída" : "visitas ainda não concluídas"} nesta semana**, de ${n(f.visitas.semanaTotal)} ${f.visitas.semanaTotal === 1 ? "marcada" : "marcadas"} (${n(f.visitas.semanaConcluidas)} ${f.visitas.semanaConcluidas === 1 ? "concluída" : "concluídas"}, ${n(f.visitas.semanaCanceladas)} ${f.visitas.semanaCanceladas === 1 ? "cancelada" : "canceladas"}).`,
      f.visitas.atrasadas.length
        ? f.visitas.atrasadas.length === 1
          ? "1 já passou do horário sem baixa: vale confirmar com o corretor se aconteceu."
          : `${n(f.visitas.atrasadas.length)} já passaram do horário sem baixa: vale confirmar com o corretor se aconteceram.`
        : "",
      abertas.length ? "\n" + abertas.slice(0, 8).map((v) => `- ${dataCurta(v.data)} ${v.hora} · ${v.cliente} · ${v.imovel}${v.corretor ? ` · ${v.corretor}` : ""}`).join("\n") : "",
    ].filter(Boolean).join("\n");
  }

  if (/lead|origem|de onde/.test(p)) {
    const origens = f.leads.origens30.slice(0, 6).map(([o, q]) => `- ${o}: ${n(q)}`);
    return [
      `**${n(f.leads.semana)} leads nesta semana, ${n(f.leads.mes)} nos últimos 30 dias.**`,
      origens.length ? `\nDe onde vieram (30 dias):\n${origens.join("\n")}` : "",
      f.leads.semPrimeiroContato ? `\n${n(f.leads.semPrimeiroContato)} leads do mês ainda sem primeiro contato registrado.` : "",
    ].filter(Boolean).join("\n");
  }

  if (/aprova|pendente|aguardando/.test(p)) {
    if (!f.aprovacoes.pendentes) return "Nenhum anúncio aguardando aprovação.";
    return [
      `**${n(f.aprovacoes.pendentes)} ${f.aprovacoes.pendentes === 1 ? "anúncio aguarda" : "anúncios aguardam"} aprovação.**`,
      ...f.aprovacoes.lista.map((a) => `- ${a.titulo}${a.bairro ? `, ${a.bairro}` : ""}${a.dono ? ` · ${a.dono}` : ""} · ${quando(a.quando)}`),
    ].join("\n");
  }

  if (/busca|procurando|briefing/.test(p)) {
    const ult7 = f.buscas.porDia.slice(-7).reduce((s, d) => s + d.n, 0);
    return `**${n(f.buscas.ativas)} ${f.buscas.ativas === 1 ? "busca ativa" : "buscas ativas"}** aguardando imóvel ou curadoria. ${n(ult7)} ${ult7 === 1 ? "nova" : "novas"} nos últimos 7 dias.`;
  }

  if (/carteira|quantos imoveis|estoque|bairro/.test(p)) {
    return [
      `**${n(f.carteira.publicados)} imóveis publicados.**`,
      "",
      "Bairros com mais imóveis:",
      ...f.carteira.porBairro.slice(0, 6).map(([b, q]) => `- ${b}: ${n(q)}`),
    ].join("\n");
  }

  return null;
}

export const PERGUNTAS_SUGERIDAS = [
  "Quantas captações fiz esta semana?",
  "Quem é o melhor corretor nos últimos meses?",
  "Quantas visitas ainda não foram concluídas esta semana?",
  "De onde vieram os leads este mês?",
  "Quais anúncios aguardam aprovação?",
  "Quantas visitas temos hoje?",
];

/** Resumo compacto dos fatos para mandar ao servidor (sem listas longas). */
export function fatosParaServidor(f: Fatos) {
  return {
    ...f,
    leads: { ...f.leads, recentes: f.leads.recentes.slice(0, 5) },
    captacoes: { ...f.captacoes, lista: f.captacoes.lista.slice(0, 8) },
    visitas: { ...f.visitas, naoConcluidas: f.visitas.naoConcluidas.slice(0, 12) },
    buscas: { ativas: f.buscas.ativas, porStatus: f.buscas.porStatus, ultimos7: f.buscas.porDia.slice(-7) },
  };
}
