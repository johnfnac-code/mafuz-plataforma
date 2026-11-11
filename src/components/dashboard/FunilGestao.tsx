import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAgencyId } from "@/hooks/useAgencyId";
import { usePipelineStages } from "@/hooks/usePipelineStages";

/**
 * Funil da gestão: de onde vêm os leads, quanto a equipe demora para
 * responder e quanto cada corretor converte. Lê os leads da imobiliária
 * (Imoview, WhatsApp e painel) e os do site no período escolhido.
 */

type LeadAgencia = {
  id: string;
  source: string | null;
  external_source: string | null;
  stage: string | null;
  assigned_broker_id: string | null;
  created_at: string;
  last_contact_at: string | null;
};
type LeadSite = { id: string; origin: string | null; utm_source: string | null; contact_type: string | null; created_at: string };
type Corretor = { id: string; broker_name: string };

const PERIODOS = [7, 30, 90] as const;
const AVANCADOS = ["visit_scheduled", "visit_done", "negotiation", "documentation", "won"];

const rotuloOrigem = (o: string | null | undefined) => {
  const t = (o || "").toLowerCase();
  if (!t) return "Não informado";
  if (/imoview/.test(t)) return "Imoview";
  if (/whats|gabi/.test(t)) return "WhatsApp · Gabi";
  if (/instagram|ig\b/.test(t)) return "Instagram";
  if (/facebook|meta|fb/.test(t)) return "Meta Ads";
  if (/google|cpc/.test(t)) return "Google";
  if (/calculadora|avalia/.test(t)) return "Calculadora de valor";
  if (/anunc|listing/.test(t)) return "Anuncie na Mafuz";
  if (/schedule|visita/.test(t)) return "Agendar visita (site)";
  if (/zap|viva|olx|portal/.test(t)) return "Portais";
  if (/site|home|marketplace|page|contato|briefing|24h/.test(t)) return "Site";
  return o!.charAt(0).toUpperCase() + o!.slice(1);
};

const mediana = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const tempo = (min: number | null) => {
  if (min === null) return "·";
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 48 * 60) return `${(min / 60).toFixed(1).replace(".", ",")} h`;
  return `${Math.round(min / 1440)} dias`;
};

const Barra = ({ rotulo, valor, total, extra }: { rotulo: string; valor: number; total: number; extra?: string }) => {
  const pct = total ? Math.round((valor / total) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_56px] items-center gap-x-4 gap-y-1.5 border-b border-border py-3 sm:grid-cols-[minmax(0,1.2fr)_2fr_56px_48px]">
      <span className="truncate text-sm">{rotulo}</span>
      <div className="order-3 col-span-2 h-1.5 bg-muted sm:order-none sm:col-span-1">
        <div className="h-full bg-foreground transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-right text-sm font-medium tabular-nums">{valor}</span>
      <span className="hidden text-right text-xs tabular-nums text-muted-foreground sm:block">{extra ?? `${pct}%`}</span>
    </div>
  );
};

const Numero = ({ rotulo, valor }: { rotulo: string; valor: string | number }) => (
  <div className="bg-card p-5">
    <div className="font-display text-[10px] uppercase tracking-[0.22em] text-muted-foreground">{rotulo}</div>
    <div className="mt-2 font-display text-3xl font-extralight tabular-nums">{valor}</div>
  </div>
);

const FunilGestao = () => {
  const { agencyId } = useAgencyId();
  const { stages } = usePipelineStages(agencyId ?? undefined);
  const [dias, setDias] = useState<(typeof PERIODOS)[number]>(30);
  const [carregando, setCarregando] = useState(true);
  const [agencia, setAgencia] = useState<LeadAgencia[]>([]);
  const [site, setSite] = useState<LeadSite[]>([]);
  const [corretores, setCorretores] = useState<Corretor[]>([]);

  useEffect(() => {
    if (!agencyId) return;
    let vivo = true;
    setCarregando(true);
    const desde = new Date(Date.now() - dias * 86400000).toISOString();
    Promise.all([
      supabase
        .from("agency_leads")
        .select("id, source, external_source, stage, assigned_broker_id, created_at, last_contact_at")
        .eq("agency_user_id", agencyId)
        .gte("created_at", desde)
        .limit(5000),
      supabase.from("leads").select("id, origin, utm_source, contact_type, created_at").gte("created_at", desde).limit(5000),
      supabase.from("agency_brokers").select("id, broker_name").eq("agency_user_id", agencyId),
    ]).then(([a, l, c]) => {
      if (!vivo) return;
      setAgencia((a.data as LeadAgencia[]) || []);
      setSite((l.data as LeadSite[]) || []);
      setCorretores((c.data as Corretor[]) || []);
      setCarregando(false);
    });
    return () => {
      vivo = false;
    };
  }, [agencyId, dias]);

  const dados = useMemo(() => {
    const origens = new Map<string, number>();
    for (const l of agencia) {
      const k = rotuloOrigem(l.external_source || l.source);
      origens.set(k, (origens.get(k) || 0) + 1);
    }
    for (const l of site) {
      const k = l.utm_source ? rotuloOrigem(l.utm_source) : rotuloOrigem(l.origin || l.contact_type);
      origens.set(k, (origens.get(k) || 0) + 1);
    }
    const totalLeads = agencia.length + site.length;

    const minutosResposta = agencia
      .filter((l) => l.last_contact_at)
      .map((l) => (Date.parse(l.last_contact_at!) - Date.parse(l.created_at)) / 60000)
      .filter((m) => m >= 0);

    const porEtapa = new Map<string, number>();
    for (const l of agencia) porEtapa.set(l.stage || "new", (porEtapa.get(l.stage || "new") || 0) + 1);

    const nomes = new Map(corretores.map((c) => [c.id, c.broker_name]));
    const porCorretor = new Map<string, { total: number; visita: number; ganho: number; tempos: number[] }>();
    for (const l of agencia) {
      const k = l.assigned_broker_id || "sem";
      const r = porCorretor.get(k) || { total: 0, visita: 0, ganho: 0, tempos: [] };
      r.total += 1;
      if (AVANCADOS.includes(l.stage || "")) r.visita += 1;
      if (l.stage === "won") r.ganho += 1;
      if (l.last_contact_at) r.tempos.push((Date.parse(l.last_contact_at) - Date.parse(l.created_at)) / 60000);
      porCorretor.set(k, r);
    }
    const ranking = [...porCorretor.entries()]
      .map(([id, r]) => ({ id, nome: id === "sem" ? "Sem corretor" : nomes.get(id) || "Corretor", ...r, tempo: mediana(r.tempos.filter((t) => t >= 0)) }))
      .sort((a, b) => b.ganho - a.ganho || b.visita - a.visita || b.total - a.total);

    return {
      totalLeads,
      origens: [...origens.entries()].sort((a, b) => b[1] - a[1]),
      medianaResposta: mediana(minutosResposta),
      ate15: minutosResposta.length ? Math.round((minutosResposta.filter((m) => m <= 15).length / minutosResposta.length) * 100) : null,
      visitas: agencia.filter((l) => AVANCADOS.includes(l.stage || "")).length,
      ganhos: agencia.filter((l) => l.stage === "won").length,
      porEtapa,
      ranking,
    };
  }, [agencia, site, corretores]);

  if (!agencyId) return <p className="text-sm text-muted-foreground">O funil aparece para a administração da MAFUZ.</p>;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-light uppercase tracking-[0.08em]">Funil</h2>
          <p className="mt-1 text-sm text-muted-foreground">Leads do Imoview, do WhatsApp e do site no período.</p>
        </div>
        <div className="flex border border-border" role="radiogroup" aria-label="Período">
          {PERIODOS.map((p) => (
            <button
              key={p}
              role="radio"
              aria-checked={dias === p}
              onClick={() => setDias(p)}
              className={`h-10 px-4 text-xs uppercase tracking-[0.16em] ${dias === p ? "bg-foreground text-background" : "hover:bg-muted"}`}
            >
              {p} dias
            </button>
          ))}
        </div>
      </div>

      {carregando ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px border border-border bg-border lg:grid-cols-4">
            <Numero rotulo="Leads" valor={dados.totalLeads.toLocaleString("pt-BR")} />
            <Numero rotulo="Chegaram à visita" valor={dados.visitas.toLocaleString("pt-BR")} />
            <Numero rotulo="Fechados" valor={dados.ganhos.toLocaleString("pt-BR")} />
            <Numero rotulo="1ª resposta (mediana)" valor={tempo(dados.medianaResposta)} />
          </div>

          <section>
            <h3 className="mb-2 font-display text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Origem dos leads</h3>
            {dados.origens.length ? (
              dados.origens.map(([k, v]) => <Barra key={k} rotulo={k} valor={v} total={dados.totalLeads} />)
            ) : (
              <p className="py-4 text-sm text-muted-foreground">Sem leads no período.</p>
            )}
          </section>

          <section>
            <h3 className="mb-2 font-display text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Etapas do pipeline</h3>
            {stages.map((s) => (
              <Barra key={s.key} rotulo={s.label} valor={dados.porEtapa.get(s.key) || 0} total={agencia.length} />
            ))}
          </section>

          <section>
            <h3 className="mb-2 font-display text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Conversão por corretor</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-foreground text-left font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    <th className="py-2 font-normal">Corretor</th>
                    <th className="py-2 text-right font-normal">Leads</th>
                    <th className="py-2 text-right font-normal">Visita</th>
                    <th className="py-2 text-right font-normal">Fechados</th>
                    <th className="py-2 text-right font-normal">Conversão</th>
                    <th className="py-2 text-right font-normal">1ª resposta</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.ranking.map((r) => (
                    <tr key={r.id} className="border-b border-border">
                      <td className="py-3">{r.nome}</td>
                      <td className="py-3 text-right tabular-nums">{r.total}</td>
                      <td className="py-3 text-right tabular-nums">{r.visita}</td>
                      <td className="py-3 text-right tabular-nums">{r.ganho}</td>
                      <td className="py-3 text-right tabular-nums">{r.total ? `${Math.round((r.ganho / r.total) * 100)}%` : "·"}</td>
                      <td className="py-3 text-right tabular-nums">{tempo(r.tempo)}</td>
                    </tr>
                  ))}
                  {!dados.ranking.length && (
                    <tr>
                      <td colSpan={6} className="py-4 text-muted-foreground">Sem leads atribuídos no período.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {dados.ate15 !== null && (
              <p className="mt-3 text-xs text-muted-foreground">{dados.ate15}% dos leads tiveram o primeiro contato em até 15 minutos.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default FunilGestao;
