import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";
import { ORIGEM_INFO, canalDetalhado, origemDoLead } from "@/lib/origemLead";
import { chaveFone } from "@/lib/clienteUnico";

/**
 * Visão 360 e histórico do lead.
 *
 * Junta, pelo telefone do cliente, tudo o que a MAFUZ sabe dele em uma linha do
 * tempo: entradas como lead (Imoview, site, WhatsApp, Meta Ads), mudanças de
 * etapa e de corretor, notas, formulários do site, visitas, a conversa com a
 * Gabi (buscas, imóveis enviados, seleções, visitas, pós-visita) e a memória de
 * longo prazo dela (perfil, descartados, objeções e favoritos).
 */

type Evento = { ts: number; tipo: string; titulo: string; detalhe?: string };

type LeadBase = { id: string; name: string; phone: string; email: string | null; created_at: string; notes: string | null; source: string | null };

type Resposta360 = {
  conversa: { nome: string; fone: string; mensagens: number; status: string; inicio: number; atualizadaEm: number; prontidao?: { pontos: number; faixa: string } } | null;
  memoria: {
    perfil?: Record<string, unknown>;
    vistos?: string[];
    descartados?: string[];
    objecoes?: string[];
    favoritos?: string[];
    conversas?: number;
    primeiroContato?: number;
  } | null;
  visitas: { id: string; codigo: string; bairro: string; data: string; hora: string; status: string; nota: number | null; criadaEm: string }[];
  eventos: { ts: string; tipo: string; codigo: string | null; motivo: string | null }[];
};

const ETAPA: Record<string, string> = {
  new: "Novo", contacted: "Em contato", visit_scheduled: "Visita agendada", visit_done: "Visita feita",
  negotiation: "Negociação", documentation: "Documentação", won: "Fechado", lost: "Perdido",
};

const ACAO: Record<string, (a: { old_value: string | null; new_value: string | null }) => string> = {
  stage_changed: (a) => `Etapa: ${ETAPA[a.old_value || ""] || a.old_value || "·"} → ${ETAPA[a.new_value || ""] || a.new_value}`,
  lead_created: () => "Lead cadastrado no painel",
  ai_qualification: (a) => `Prioridade sugerida pela IA: ${a.new_value}`,
  broker_assigned: (a) => `Corretor: ${a.new_value || "sem corretor"}`,
  priority_changed: (a) => `Prioridade: ${a.old_value || "·"} → ${a.new_value}`,
  lost_reason: (a) => `Motivo da perda: ${a.new_value}`,
};

const EVENTO_GABI: Record<string, string> = {
  busca: "A Gabi buscou imóveis",
  lead: "A Gabi registrou o lead",
  visita: "Visita pedida pelo WhatsApp",
  transferencia: "Encaminhado a corretor",
  selecao: "Seleção personalizada enviada",
  radar: "Aviso do Radar (imóvel novo ou reduzido)",
  reengajamento: "Retomada da conversa pela Gabi",
  humano_assumiu: "Corretor assumiu a conversa",
  painel_resposta: "Resposta enviada pelo painel",
  captacao: "Captação registrada",
  lembrete_visita: "Lembrete de visita",
};

const quando = (ts: number) =>
  new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Notas "• [dd/mm/aaaa hh:mm] texto" viram eventos datados. */
export function notasComoEventos(notas: string | null): Evento[] {
  const out: Evento[] = [];
  for (const linha of String(notas || "").split("\n")) {
    const m = linha.match(/\[(\d{2})\/(\d{2})\/(\d{4}),?\s+(\d{2}):(\d{2})\]\s*(.+)$/);
    if (m) out.push({ ts: new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime(), tipo: "nota", titulo: "Nota", detalhe: m[6].trim() });
    const d = linha.match(/^Distribuição automática: (.+?) \((\d{2})\/(\d{2}),? (\d{2}):(\d{2})\)(.*)$/);
    if (d) {
      const ano = new Date().getFullYear();
      out.push({ ts: new Date(ano, +d[3] - 1, +d[2], +d[4], +d[5]).getTime(), tipo: "distribuicao", titulo: `Distribuído para ${d[1]}`, detalhe: d[6].replace(/^,\s*/, "") || undefined });
    }
  }
  return out;
}

const Cliente360 = ({ lead }: { lead: LeadBase }) => {
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [gabi, setGabi] = useState<Resposta360 | null>(null);
  const [outros, setOutros] = useState<{ id: string; source: string | null; created_at: string; stage: string }[]>([]);

  useEffect(() => {
    let vivo = true;
    const chave = chaveFone(lead.phone);
    const fim4 = String(lead.phone || "").replace(/\D/g, "").slice(-4);
    (async () => {
      const lista: Evento[] = [];
      // Outras entradas do mesmo cliente (mesmo telefone), em todas as origens.
      let irmaos: { id: string; source: string | null; created_at: string; stage: string; phone: string }[] = [];
      if (fim4.length === 4) {
        const { data } = await supabase.from("agency_leads").select("id, source, created_at, stage, phone").ilike("phone", `%${fim4}%`).limit(200);
        irmaos = ((data || []) as typeof irmaos).filter((l) => chaveFone(l.phone) === chave);
      }
      if (!irmaos.some((l) => l.id === lead.id)) irmaos.push({ id: lead.id, source: lead.source, created_at: lead.created_at, stage: "", phone: lead.phone });
      for (const l of irmaos) {
        const o = origemDoLead(l.source);
        lista.push({ ts: Date.parse(l.created_at), tipo: "entrada", titulo: `Entrou como lead · ${ORIGEM_INFO[o].label}`, detalhe: canalDetalhado(l.source) });
      }
      const ids = irmaos.map((l) => l.id);
      const [audit, siteLeads, visitasSite] = await Promise.all([
        supabase.from("lead_audit_trail").select("action, old_value, new_value, created_at").in("lead_id", ids).order("created_at", { ascending: false }).limit(200),
        fim4.length === 4 ? supabase.from("leads").select("contact_type, origin, created_at, phone, notes").ilike("phone", `%${fim4}%`).limit(100) : Promise.resolve({ data: [] }),
        fim4.length === 4 ? supabase.from("appointments").select("scheduled_date, scheduled_time, status, buyer_phone, created_at").ilike("buyer_phone", `%${fim4}%`).limit(50) : Promise.resolve({ data: [] }),
      ]);
      for (const a of (audit.data || []) as { action: string; old_value: string | null; new_value: string | null; created_at: string }[]) {
        lista.push({ ts: Date.parse(a.created_at), tipo: "alteracao", titulo: (ACAO[a.action] || ((x) => `${a.action}: ${x.new_value || ""}`))(a) });
      }
      for (const s of ((siteLeads.data || []) as { contact_type: string | null; origin: string | null; created_at: string; phone: string; notes: string | null }[]).filter((x) => chaveFone(x.phone) === chave)) {
        lista.push({ ts: Date.parse(s.created_at), tipo: "site", titulo: `Formulário no site · ${canalDetalhado(s.contact_type || s.origin || "contato")}`, detalhe: s.notes ? s.notes.slice(0, 140) : undefined });
      }
      for (const v of ((visitasSite.data || []) as { scheduled_date: string; scheduled_time: string; status: string; buyer_phone: string | null; created_at: string }[]).filter((x) => chaveFone(x.buyer_phone || "") === chave)) {
        lista.push({ ts: Date.parse(v.created_at), tipo: "visita", titulo: `Visita agendada no site para ${v.scheduled_date.split("-").reverse().join("/")} às ${v.scheduled_time.slice(0, 5)}`, detalhe: v.status });
      }
      lista.push(...notasComoEventos(lead.notes));
      if (vivo) {
        setOutros(irmaos.filter((l) => l.id !== lead.id));
        setEventos(lista);
      }
      // Conversa e memória da Gabi.
      if (GABI_BASE && chave) {
        try {
          const g = await chamarPainel<Resposta360>(`/painel/cliente?fone=${encodeURIComponent(String(lead.phone).replace(/\D/g, ""))}`, { timeoutMs: 12000 });
          if (!vivo) return;
          setGabi(g);
          const extra: Evento[] = [];
          if (g.conversa) extra.push({ ts: g.conversa.inicio, tipo: "whatsapp", titulo: "Conversa com a Gabi no WhatsApp", detalhe: `${g.conversa.mensagens} mensagens` });
          for (const v of g.visitas) extra.push({ ts: Date.parse(v.criadaEm), tipo: "visita", titulo: `Visita pedida à Gabi: cód. ${v.codigo} em ${v.data.split("-").reverse().join("/")} às ${v.hora}`, detalhe: v.nota ? `Nota do pós-visita: ${v.nota}/5` : v.status.replace(/_/g, " ") });
          for (const e of g.eventos) {
            if (!EVENTO_GABI[e.tipo] || e.tipo === "visita") continue;
            extra.push({ ts: Date.parse(e.ts), tipo: "gabi", titulo: EVENTO_GABI[e.tipo], detalhe: e.codigo ? `cód. ${e.codigo}` : e.motivo || undefined });
          }
          setEventos((atual) => [...(atual || []), ...extra]);
        } catch {
          /* servidor da Gabi fora do ar: segue só com o painel */
        }
      }
    })();
    return () => {
      vivo = false;
    };
  }, [lead.id, lead.phone, lead.notes, lead.source, lead.created_at]);

  const ordenados = (eventos || []).filter((e) => Number.isFinite(e.ts)).sort((a, b) => b.ts - a.ts);
  const m = gabi?.memoria;

  return (
    <div className="space-y-4" data-cliente-360>
      {(outros.length > 0 || m || gabi?.conversa) && (
        <div className="border border-border p-4">
          <p className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Visão 360</p>
          <dl className="mt-3 space-y-2 text-sm">
            {outros.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <dt className="text-muted-foreground">Também veio por</dt>
                {outros.map((o) => {
                  const info = ORIGEM_INFO[origemDoLead(o.source)];
                  return (
                    <dd key={o.id} className={`border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] ${info.chip}`}>
                      {info.label}
                    </dd>
                  );
                })}
              </div>
            )}
            {gabi?.conversa && (
              <div>
                <dt className="inline text-muted-foreground">WhatsApp: </dt>
                <dd className="inline">
                  {gabi.conversa.mensagens} mensagens, última em {quando(gabi.conversa.atualizadaEm)}
                  {gabi.conversa.prontidao ? ` · prontidão ${gabi.conversa.prontidao.pontos}/100` : ""}
                </dd>
              </div>
            )}
            {m?.perfil && Object.keys(m.perfil).length > 0 && (
              <div>
                <dt className="inline text-muted-foreground">Procura: </dt>
                <dd className="inline">
                  {[m.perfil.finalidade, m.perfil.tipo, ([] as unknown[]).concat((m.perfil.bairros as unknown[]) || []).join(", ") || m.perfil.cidade, m.perfil.preco_max ? `até R$ ${Number(m.perfil.preco_max).toLocaleString("pt-BR")}` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </dd>
              </div>
            )}
            {m?.favoritos && m.favoritos.length > 0 && (
              <div>
                <dt className="inline text-muted-foreground">Favoritos no site: </dt>
                <dd className="inline tabular-nums">{m.favoritos.slice(-8).join(", ")}</dd>
              </div>
            )}
            {m?.descartados && m.descartados.length > 0 && (
              <div>
                <dt className="inline text-muted-foreground">Descartou: </dt>
                <dd className="inline tabular-nums">{m.descartados.join(", ")}</dd>
              </div>
            )}
            {m?.objecoes && m.objecoes.length > 0 && (
              <div>
                <dt className="inline text-muted-foreground">Objeções: </dt>
                <dd className="inline">{m.objecoes.join(", ")}</dd>
              </div>
            )}
          </dl>
        </div>
      )}

      <div className="border border-border p-4">
        <p className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Histórico</p>
        {eventos === null ? (
          <p className="mt-3 text-xs text-muted-foreground">Carregando</p>
        ) : (
          <ol className="mt-3 max-h-80 space-y-3 overflow-y-auto border-l border-border pl-4">
            {ordenados.map((e, i) => (
              <li key={`${e.ts}-${i}`} className="relative">
                <span
                  className={`absolute -left-[21px] top-1.5 h-2 w-2 ${e.tipo === "alteracao" || e.tipo === "distribuicao" ? "bg-amber-500" : e.tipo === "whatsapp" || e.tipo === "gabi" ? "bg-emerald-600" : e.tipo === "visita" ? "bg-sky-600" : "bg-foreground"}`}
                  aria-hidden
                />
                <p className="text-xs">{e.titulo}</p>
                {e.detalhe && <p className="text-[11px] text-muted-foreground">{e.detalhe}</p>}
                <p className="text-[10px] tabular-nums text-muted-foreground">{quando(e.ts)}</p>
              </li>
            ))}
            {!ordenados.length && <li className="text-xs text-muted-foreground">Sem registros.</li>}
          </ol>
        )}
      </div>
    </div>
  );
};

export default Cliente360;
