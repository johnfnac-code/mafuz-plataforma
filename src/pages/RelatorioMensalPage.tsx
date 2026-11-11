import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { MafuzMonogram } from "@/components/BrandLogo";
import { ORIGEM_INFO, origemDoLead, type OrigemLead } from "@/lib/origemLead";
import { agruparPorCliente } from "@/lib/clienteUnico";
import { brlCurto, lerComissao, valorDoLead } from "@/lib/funilValores";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";
import type { Qualidade } from "@/components/dashboard/QualidadeConversas";

/**
 * Relatório mensal da MAFUZ (painel › Relatório do mês): leads por origem e
 * por corretor, andamento do funil com valores, captações, visitas e o
 * atendimento da Gabi. Pronto para imprimir ou salvar em PDF (Ctrl + P).
 * Só números reais do painel e do servidor da Gabi.
 */

type LeadMes = { id: string; source: string | null; stage: string; assigned_broker_id: string | null; created_at: string; phone: string; email: string | null; budget_range: string | null; interest: string | null };

const ETAPAS: [string, string][] = [
  ["new", "Novo"],
  ["contacted", "Em contato"],
  ["visit_scheduled", "Visita agendada"],
  ["visit_done", "Visita feita"],
  ["negotiation", "Negociação"],
  ["documentation", "Documentação"],
  ["won", "Fechado"],
  ["lost", "Perdido"],
];

const mesesAtras = (n: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() - n, 1);
};
const nomeMes = (d: Date) => d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const num = (v: number) => v.toLocaleString("pt-BR");

const Linha = ({ rotulo, valor, total }: { rotulo: string; valor: number; total: number }) => {
  const pct = total ? Math.round((valor / total) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)_72px] items-center gap-4 border-b border-border py-2.5 text-sm">
      <span className="truncate">{rotulo}</span>
      <span className="h-1.5 bg-muted">
        <span className="block h-full bg-foreground" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-right tabular-nums text-muted-foreground">
        {num(valor)} · {pct}%
      </span>
    </div>
  );
};

const Secao = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="break-inside-avoid border-t border-foreground/80 pt-5">
    <h2 className="font-display text-[11px] uppercase tracking-[0.28em]">{titulo}</h2>
    <div className="mt-4">{children}</div>
  </section>
);

const RelatorioMensalPage = () => {
  const { user, roles, loading } = useAuth();
  const { agencyId } = useAgencyId();
  const [deslocamento, setDeslocamento] = useState(0);
  const ini = useMemo(() => mesesAtras(deslocamento), [deslocamento]);
  const fim = useMemo(() => new Date(ini.getFullYear(), ini.getMonth() + 1, 1), [ini]);
  const mesAtual = deslocamento === 0;
  const comissao = lerComissao();

  useEffect(() => {
    document.title = `Relatório de ${nomeMes(ini)} · MAFUZ`;
  }, [ini]);

  const dados = useQuery({
    queryKey: ["relatorio-mensal", agencyId, ini.toISOString()],
    enabled: !!agencyId,
    queryFn: async () => {
      const faixa = { de: ini.toISOString(), ate: fim.toISOString() };
      const [leads, corretores, captacoes, visitas, publicados] = await Promise.all([
        supabase.from("agency_leads").select("id, source, stage, assigned_broker_id, created_at, phone, email, budget_range, interest").eq("agency_user_id", agencyId!).gte("created_at", faixa.de).lt("created_at", faixa.ate).range(0, 9999),
        supabase.from("agency_brokers").select("id, broker_name").eq("agency_user_id", agencyId!),
        supabase.from("pending_listings").select("id, status, source").gte("created_at", faixa.de).lt("created_at", faixa.ate).limit(2000),
        supabase.from("appointments").select("id, status").gte("scheduled_date", faixa.de.slice(0, 10)).lt("scheduled_date", faixa.ate.slice(0, 10)).limit(2000),
        supabase.from("properties").select("id, external_source", { count: "exact" }).eq("status", "published").gte("created_at", faixa.de).lt("created_at", faixa.ate).limit(5000),
      ]);
      return {
        leads: (leads.data || []) as LeadMes[],
        corretores: (corretores.data || []) as { id: string; broker_name: string }[],
        captacoes: (captacoes.data || []) as { id: string; status: string; source: string | null }[],
        visitas: (visitas.data || []) as { id: string; status: string }[],
        publicados: (publicados.data || []) as { id: string; external_source: string | null }[],
      };
    },
  });

  const gabi = useQuery({
    queryKey: ["relatorio-gabi", ini.toISOString()],
    enabled: !!GABI_BASE && mesAtual,
    queryFn: () => chamarPainel<Qualidade>(`/painel/whatsapp/qualidade?dias=${Math.max(7, new Date().getDate())}`),
    retry: 0,
  });

  if (!loading && !user) return <Navigate to="/login" replace />;
  if (!loading && user && !roles.some((r) => r === "agency" || r === "super_admin")) return <Navigate to="/painel" replace />;

  const d = dados.data;
  const leads = d?.leads || [];
  const total = leads.length;
  const porOrigem: Record<OrigemLead, number> = { imoview: 0, site: 0, whatsapp: 0, meta: 0, manual: 0 };
  for (const l of leads) porOrigem[origemDoLead(l.source)]++;
  const porEtapa = Object.fromEntries(ETAPAS.map(([k]) => [k, leads.filter((l) => l.stage === k).length]));
  const avancaram = leads.filter((l) => ["visit_scheduled", "visit_done", "negotiation", "documentation", "won"].includes(l.stage)).length;
  const nomes = new Map((d?.corretores || []).map((c) => [c.id, c.broker_name]));
  const porCorretor: Record<string, { total: number; avancados: number; ganhos: number }> = {};
  for (const l of leads) {
    const k = l.assigned_broker_id ? nomes.get(l.assigned_broker_id) || "Corretor" : "Sem corretor";
    porCorretor[k] = porCorretor[k] || { total: 0, avancados: 0, ganhos: 0 };
    porCorretor[k].total++;
    if (["visit_scheduled", "visit_done", "negotiation", "documentation", "won"].includes(l.stage)) porCorretor[k].avancados++;
    if (l.stage === "won") porCorretor[k].ganhos++;
  }
  const venda = leads.filter((l) => !/rent|alug|loca/i.test(String(l.interest || "")));
  const vgv = (lista: LeadMes[]) => lista.reduce((a, l) => a + (valorDoLead(l.budget_range) || 0), 0);
  const vgvAberto = vgv(venda.filter((l) => !["won", "lost"].includes(l.stage)));
  const vgvGanho = vgv(venda.filter((l) => l.stage === "won"));
  const clientes = agruparPorCliente(leads).length;
  const g = gabi.data;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <style>{`@media print { .no-print { display: none !important; } @page { size: A4; margin: 16mm; } body { background: #fff; } }`}</style>
      <div className="no-print sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[900px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link to="/painel" className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground hover:text-foreground">
            Voltar ao painel
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="relatorio-mes"
              value={deslocamento}
              onChange={(e) => setDeslocamento(+e.target.value)}
              className="h-10 border border-border bg-background px-3 text-sm capitalize"
            >
              {Array.from({ length: 12 }).map((_, i) => (
                <option key={i} value={i}>
                  {nomeMes(mesesAtras(i))}
                </option>
              ))}
            </select>
            <button onClick={() => window.print()} className="h-10 bg-foreground px-5 font-display text-[10px] uppercase tracking-[0.22em] text-background">
              Imprimir ou salvar PDF
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[900px] space-y-10 px-4 py-10">
        <header className="flex items-end justify-between gap-6">
          <div>
            <p className="flex items-center gap-3 font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} /> MAFUZ · Relatório mensal
            </p>
            <h1 className="mt-4 font-display text-4xl font-extralight uppercase tracking-[0.06em] first-letter:uppercase">{nomeMes(ini)}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {mesAtual ? `Até ${new Date().toLocaleDateString("pt-BR")}` : "Mês completo"} · gerado em {new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
        </header>

        {dados.isLoading || !d ? (
          <p className="text-sm text-muted-foreground">{dados.isError ? "Não foi possível carregar os dados." : "Carregando"}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-4">
              {[
                ["Leads novos", num(total)],
                ["Clientes únicos", num(clientes)],
                ["Avançaram para visita ou mais", `${num(avancaram)} · ${total ? Math.round((avancaram / total) * 100) : 0}%`],
                ["Fechados", num(porEtapa.won || 0)],
                ["Imóveis publicados", num(d.publicados.length)],
                ["Captações recebidas", num(d.captacoes.length)],
                ["Visitas na agenda", num(d.visitas.filter((v) => v.status !== "cancelled").length)],
                ["VGV em aberto (leads do mês)", brlCurto(vgvAberto)],
              ].map(([k, v]) => (
                <div key={k} className="bg-background px-4 py-4">
                  <p className="font-display text-2xl font-extralight tabular-nums leading-none">{v}</p>
                  <p className="mt-2 text-[11px] text-muted-foreground">{k}</p>
                </div>
              ))}
            </div>

            <Secao titulo="Leads por origem">
              {(Object.keys(porOrigem) as OrigemLead[])
                .filter((o) => porOrigem[o] || o !== "manual")
                .map((o) => (
                  <Linha key={o} rotulo={ORIGEM_INFO[o].label} valor={porOrigem[o]} total={total} />
                ))}
            </Secao>

            <Secao titulo="Onde os leads do mês estão hoje">
              {ETAPAS.map(([k, r]) => (
                <Linha key={k} rotulo={r} valor={porEtapa[k] || 0} total={total} />
              ))}
            </Secao>

            <Secao titulo="Por corretor">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] text-muted-foreground">
                    <th className="py-2 font-normal">Corretor</th>
                    <th className="py-2 text-right font-normal">Leads</th>
                    <th className="py-2 text-right font-normal">Visita ou mais</th>
                    <th className="py-2 text-right font-normal">Fechados</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(porCorretor)
                    .sort((a, b) => b[1].total - a[1].total)
                    .map(([nome, x]) => (
                      <tr key={nome} className="border-t border-border">
                        <td className="py-2.5">{nome}</td>
                        <td className="py-2.5 text-right tabular-nums">{num(x.total)}</td>
                        <td className="py-2.5 text-right tabular-nums">{num(x.avancados)}</td>
                        <td className="py-2.5 text-right tabular-nums">{num(x.ganhos)}</td>
                      </tr>
                    ))}
                  {!total && (
                    <tr>
                      <td className="py-3 text-muted-foreground" colSpan={4}>
                        Nenhum lead no mês.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Secao>

            <Secao titulo="Funil com valores">
              <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">VGV em aberto</dt>
                  <dd className="mt-1 font-display text-2xl font-extralight tabular-nums">{brlCurto(vgvAberto)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Comissão potencial ({comissao}%)</dt>
                  <dd className="mt-1 font-display text-2xl font-extralight tabular-nums">{brlCurto(vgvAberto * (comissao / 100))}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">VGV dos fechados</dt>
                  <dd className="mt-1 font-display text-2xl font-extralight tabular-nums">{brlCurto(vgvGanho)}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-muted-foreground">Ponto médio da faixa de orçamento dos leads de venda criados no mês. Leads sem faixa não entram na soma.</p>
            </Secao>

            {mesAtual && g && (
              <Secao titulo="Atendimento da Gabi no WhatsApp">
                <div className="grid gap-8 sm:grid-cols-2">
                  <div>
                    {g.funil.map((f) => (
                      <Linha key={f.etapa} rotulo={f.etapa} valor={f.total} total={g.conversas} />
                    ))}
                  </div>
                  <div className="space-y-4 text-sm">
                    <p>
                      <span className="text-muted-foreground">Bairros mais pedidos: </span>
                      {g.bairros.slice(0, 5).map((b) => b.nome).join(", ") || "·"}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Faixas de valor: </span>
                      {g.faixas.slice(0, 3).map((b) => b.nome).join(", ") || "·"}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Onde as conversas param: </span>
                      {g.perdas.slice(0, 3).map((b) => `${b.nome} (${b.total})`).join(", ") || "·"}
                    </p>
                    {g.nota_pos_visita !== null && (
                      <p>
                        <span className="text-muted-foreground">Nota média do pós-visita: </span>
                        {g.nota_pos_visita} / 5 ({g.notas_pos_visita} respostas)
                      </p>
                    )}
                  </div>
                </div>
              </Secao>
            )}
          </>
        )}
        <footer className="border-t border-border pt-4 text-[11px] text-muted-foreground">Mafuz Imóveis de Luxo · dados do painel e do atendimento da Gabi.</footer>
      </main>
    </div>
  );
};

export default RelatorioMensalPage;
