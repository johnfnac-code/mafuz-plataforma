import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient, useIsFetching } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { coletarFatos, type Fatos } from "@/lib/cerebro";
import { carregarSite, type ResumoSite } from "@/lib/dadosSite";
import { useImoveisDisponiveis, useImoveisDisponiveisAll } from "@/integrations/imoview/hooks";
import { useQuery } from "@tanstack/react-query";
import { IconeBase, IconeSeta, IconeSite, IconeWhatsApp } from "@/components/icones/IconesMafuz";
import { supabase } from "@/integrations/supabase/client";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";
import { dataHora } from "@/lib/origemLead";
import { Link } from "react-router-dom";
import QualidadeConversas from "@/components/dashboard/QualidadeConversas";
import SaudeSincronizacao from "@/components/dashboard/SaudeSincronizacao";

/**
 * Painel de controle da MAFUZ.
 *
 * Três fontes, sempre separadas:
 *  · Imoview · CRM — o espelho do Imoview (estoque, indicadores, funis,
 *    atendimentos, captação, agenda e o diagnóstico executivo).
 *  · Site · mafuzimoveisdeluxo.com — o que entrou pelo site: leads por canal e por
 *    campanha, anúncios recebidos, visitas pedidas e buscas ativas.
 *  · WhatsApp · Gabi — conversas atendidas pela Gabi e os leads que ela
 *    levou para o pipeline.
 */

const ImoviewPanel = lazy(() => import("@/components/dashboard/ImoviewPanel"));

type Props = { irPara?: (aba: string) => void };
type Fonte = "imoview" | "site" | "whatsapp";

const n = (x: number) => x.toLocaleString("pt-BR");

const Bloco = ({ titulo, acao, onAcao, children, className = "" }: { titulo: string; acao?: string; onAcao?: () => void; children: React.ReactNode; className?: string }) => (
  <section className={`flex flex-col bg-background ${className}`}>
    <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5 md:px-6">
      <h3 className="font-display text-[11px] uppercase tracking-[0.26em]">{titulo}</h3>
      {acao && onAcao && (
        <button onClick={onAcao} className="flex items-center gap-1.5 font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground">
          {acao} <IconeSeta size={12} />
        </button>
      )}
    </header>
    <div className="flex-1 px-5 py-4 md:px-6">{children}</div>
  </section>
);

/** Barras por dia (30 dias), desenhadas na mesma escala do eixo. */
const GraficoDias = ({ dados, rotulo }: { dados: { dia: string; n: number }[]; rotulo: string }) => {
  const max = Math.max(1, ...dados.map((d) => d.n));
  const teto = Math.max(2, Math.ceil(max / 2) * 2);
  const L = 600;
  const A = 140;
  const X0 = 26;
  const larg = (L - X0) / Math.max(1, dados.length);
  const [foco, setFoco] = useState<number | null>(null);
  const ativo = foco !== null ? dados[foco] : null;
  const dia = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return (
    <div>
      <p className="h-5 text-right text-xs tabular-nums text-muted-foreground">{ativo ? `${dia(ativo.dia)} · ${ativo.n} ${rotulo}` : ""}</p>
      <svg viewBox={`0 0 ${L} ${A + 22}`} className="mt-1 h-40 w-full" role="img" aria-label={`${rotulo} por dia nos últimos 30 dias`} onMouseLeave={() => setFoco(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={X0} x2={L} y1={A - A * f} y2={A - A * f} stroke="hsl(var(--border))" strokeWidth={1} />
            <text x={0} y={A - A * f + 3.5} className="fill-muted-foreground" fontSize={10}>
              {Math.round(teto * f)}
            </text>
          </g>
        ))}
        {dados.map((d, i) => {
          const h = (d.n / teto) * A;
          return (
            <g key={d.dia} onMouseEnter={() => setFoco(i)}>
              <rect x={X0 + i * larg} y={0} width={larg} height={A} fill="transparent" />
              <rect x={X0 + i * larg + larg * 0.18} y={A - h} width={larg * 0.64} height={Math.max(h, d.n ? 2 : 0)} fill="hsl(var(--foreground))" opacity={foco === null || foco === i ? 0.9 : 0.35} />
            </g>
          );
        })}
        {[0, Math.floor(dados.length / 2), dados.length - 1].map((i) => (
          <text key={i} x={X0 + i * larg + larg / 2} y={A + 16} textAnchor={i === 0 ? "start" : i === dados.length - 1 ? "end" : "middle"} className="fill-muted-foreground" fontSize={10}>
            {dados[i] ? dia(dados[i].dia) : ""}
          </text>
        ))}
      </svg>
    </div>
  );
};

const Barras = ({ itens, total }: { itens: [string, number][]; total: number }) =>
  itens.length ? (
    <div>
      {itens.map(([k, v]) => {
        const pct = total ? Math.round((v / total) * 100) : 0;
        return (
          <div key={k} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_64px] items-center gap-4 py-2.5 text-sm">
            <span className="truncate">{k}</span>
            <span className="h-1 bg-muted">
              <span className="block h-full bg-foreground transition-[width] duration-700" style={{ width: `${pct}%` }} />
            </span>
            <span className="text-right text-xs tabular-nums text-muted-foreground">
              {v} · {pct}%
            </span>
          </div>
        );
      })}
    </div>
  ) : (
    <p className="py-6 text-sm text-muted-foreground">Sem dados no período.</p>
  );

/** Cartão de fonte: três números; clicar abre a fonte embaixo. */
const CartaoFonte = ({
  ativo, onClick, Icone, titulo, subtitulo, numeros, vivo,
}: {
  ativo: boolean;
  onClick: () => void;
  Icone: typeof IconeBase;
  titulo: string;
  subtitulo: string;
  numeros: { rotulo: string; valor: string }[];
  vivo?: boolean;
}) => (
  <button
    type="button"
    role="tab"
    onClick={onClick}
    aria-selected={ativo}
    className={`flex flex-col gap-6 p-5 text-left transition-colors md:p-6 ${ativo ? "bg-foreground text-background" : "bg-background hover:bg-muted/50"}`}
  >
    <span className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-3">
        <Icone size={20} traco={1.1} />
        <span>
          <span className="block font-display text-[11px] uppercase tracking-[0.26em]">{titulo}</span>
          <span className={`block text-xs ${ativo ? "text-background/60" : "text-muted-foreground"}`}>{subtitulo}</span>
        </span>
      </span>
      {vivo !== undefined && (
        <span className={`hidden items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] sm:flex ${ativo ? "text-background/70" : "text-muted-foreground"}`}>
          <span className={`h-1.5 w-1.5 bg-emerald-500 ${vivo ? "animate-pulse" : ""}`} /> ao vivo
        </span>
      )}
    </span>
    <span className="grid grid-cols-3 gap-4 border-t border-current/10 pt-5">
      {numeros.map((x) => (
        <span key={x.rotulo}>
          <span className="block font-display text-3xl font-extralight tabular-nums leading-none">{x.valor}</span>
          <span className={`mt-2 block text-[11px] leading-tight ${ativo ? "text-background/60" : "text-muted-foreground"}`}>{x.rotulo}</span>
        </span>
      ))}
    </span>
  </button>
);

const PainelSite = ({ site, fatos, irPara }: { site: ResumoSite | null; fatos: Fatos | null; irPara?: (aba: string) => void }) => {
  if (!site) return <p className="py-10 text-sm text-muted-foreground">Carregando os dados do site</p>;
  const quando = (s: string) => {
    const d = new Date(s);
    return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  };
  return (
    <div className="space-y-8">
      <div className="grid gap-px border border-border bg-border xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Bloco titulo="Leads do site · 30 dias">
          <p className="font-display text-5xl font-extralight tabular-nums leading-none">{n(site.total30)}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {n(site.total7)} nos últimos 7 dias · {n(site.hoje)} hoje
          </p>
          <GraficoDias dados={site.porDia} rotulo="leads" />
        </Bloco>
        <Bloco titulo="Por canal do site">
          <Barras itens={site.porCanal} total={site.total30} />
        </Bloco>
      </div>

      <div className="grid gap-px border border-border bg-border lg:grid-cols-3">
        <Bloco titulo="Por campanha (UTM)">
          <Barras itens={site.porCampanha.slice(0, 6)} total={site.total30} />
        </Bloco>
        <Bloco titulo="Anúncios recebidos" acao="Aprovar" onAcao={irPara && (() => irPara("pending_listings"))}>
          <div className="grid grid-cols-3 gap-4 border-b border-border pb-4">
            {(
              [
                ["30 dias", site.anuncios.total30],
                ["aguardando", site.anuncios.pendentes],
                ["aprovados", site.anuncios.aprovados],
              ] as [string, number][]
            ).map(([r, v]) => (
              <div key={r}>
                <p className="font-display text-2xl font-extralight tabular-nums">{n(v)}</p>
                <p className="text-[11px] text-muted-foreground">{r}</p>
              </div>
            ))}
          </div>
          <ul className="divide-y divide-border">
            {site.anuncios.recentes.map((a) => (
              <li key={a.id} className="py-2.5 text-sm">
                <span className="block truncate">{a.title || "Anúncio"}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[a.neighborhood, a.status === "approved" ? "aprovado" : a.status === "rejected" ? "recusado" : "aguardando"].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
            {!site.anuncios.recentes.length && <li className="py-4 text-sm text-muted-foreground">Nenhum anúncio no período.</li>}
          </ul>
        </Bloco>
        <Bloco titulo="Buscas ativas">
          {fatos ? (
            <>
              <p className="font-display text-4xl font-extralight tabular-nums leading-none">{n(fatos.buscas.ativas)}</p>
              <p className="mt-2 text-xs text-muted-foreground">pedidos de curadoria aguardando imóvel</p>
              <GraficoDias dados={fatos.buscas.porDia} rotulo="buscas" />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Carregando</p>
          )}
        </Bloco>
      </div>

      <section className="border border-border">
        <header className="flex items-center justify-between border-b border-border px-5 py-3.5 md:px-6">
          <h3 className="font-display text-[11px] uppercase tracking-[0.26em]">Últimos leads do site</h3>
          {irPara && (
            <button onClick={() => irPara("lead_registry")} className="flex items-center gap-1.5 font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground">
              Todos <IconeSeta size={12} />
            </button>
          )}
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                <th className="px-5 py-2.5 font-normal md:px-6">Quando</th>
                <th className="py-2.5 font-normal">Nome</th>
                <th className="py-2.5 font-normal">Canal</th>
                <th className="py-2.5 pr-5 font-normal md:pr-6">Campanha</th>
              </tr>
            </thead>
            <tbody>
              {site.recentes.map((l) => (
                <tr key={l.id} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted-foreground md:px-6">{quando(l.created_at)}</td>
                  <td className="max-w-[220px] truncate py-3">{l.name || "Sem nome"}</td>
                  <td className="py-3">{l.canal}</td>
                  <td className="py-3 pr-5 text-muted-foreground md:pr-6">{l.campanha}</td>
                </tr>
              ))}
              {!site.recentes.length && (
                <tr>
                  <td colSpan={4} className="px-6 py-6 text-muted-foreground">Nenhum lead do site nos últimos 90 dias.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {fatos && (
        <div className="grid gap-px border border-border bg-border lg:grid-cols-2">
          <Bloco titulo="Hoje na agenda" acao="Visitas" onAcao={irPara && (() => irPara("calendar"))}>
            {fatos.visitas.hoje.length ? (
              <ul className="divide-y divide-border">
                {fatos.visitas.hoje.map((v) => (
                  <li key={v.id} className="grid grid-cols-[52px_minmax(0,1fr)] gap-3 py-3">
                    <span className="font-display text-lg font-light tabular-nums">{v.hora}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{v.cliente}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {v.imovel}
                        {v.corretor ? ` · ${v.corretor}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">Nenhuma visita marcada para hoje.</p>
            )}
          </Bloco>
          <Bloco titulo="Aguardando aprovação" acao="Aprovar" onAcao={irPara && (() => irPara("pending_listings"))}>
            {fatos.aprovacoes.lista.length ? (
              <ul className="divide-y divide-border">
                {fatos.aprovacoes.lista.slice(0, 5).map((a, i) => (
                  <li key={i} className="py-2.5 text-sm">
                    <span className="block truncate">{a.titulo}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[a.bairro, a.dono].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">Nada pendente.</p>
            )}
          </Bloco>
        </div>
      )}
    </div>
  );
};


type ResumoWhats = {
  dias: number;
  conversas_total: number;
  conversas_periodo: number;
  novas_hoje: number;
  ativas_hoje: number;
  leads_no_painel: number;
  qualificados: number;
  visitas: number;
  encaminhadas: number;
  com_corretor: number;
  temperatura: Record<string, number>;
  por_dia: { dia: string; n: number }[];
  recentes: { fone: string; nome: string; exibicao: string; atualizadaEm: number; status: string; visitas: number; ultima: { papel: string; texto: string } | null }[];
  whatsapp?: { conectado?: boolean; numero?: string } | null;
};

/** Leads da Gabi gravados no pipeline (vale mesmo com o servidor da Gabi fora do ar). */
function useLeadsWhats() {
  return useQuery({
    queryKey: ["leads-whatsapp-30d"],
    queryFn: async () => {
      const desde = new Date(Date.now() - 30 * 86400000).toISOString();
      const { data } = await supabase
        .from("agency_leads")
        .select("id, name, created_at, stage, source, priority")
        .in("source", ["whatsapp_gabi", "whatsapp_captacao", "whatsapp", "gabi"])
        .gte("created_at", desde)
        .order("created_at", { ascending: false })
        .limit(500);
      return (data || []) as { id: string; name: string | null; created_at: string; stage: string | null; source: string; priority: string | null }[];
    },
    refetchInterval: 60000,
  });
}

function useResumoWhats() {
  return useQuery({
    queryKey: ["gabi-whatsapp-resumo"],
    queryFn: () => chamarPainel<ResumoWhats>("/painel/whatsapp/resumo?dias=30"),
    enabled: !!GABI_BASE,
    refetchInterval: 60000,
    retry: 1,
  });
}

const TEMP: Record<string, string> = { quente: "Quente", morno: "Morno", frio: "Frio", hot: "Quente", warm: "Morno", cold: "Frio" };

const PainelWhatsApp = ({ irPara }: { irPara?: (aba: string) => void }) => {
  const r = useResumoWhats();
  const leads = useLeadsWhats();
  const d = r.data;
  const lista = leads.data || [];
  const captacoes = lista.filter((l) => l.source === "whatsapp_captacao").length;
  const porDia = d?.por_dia?.length
    ? d.por_dia
    : (() => {
        const m: Record<string, number> = {};
        for (let i = 29; i >= 0; i--) m[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] = 0;
        lista.forEach((l) => {
          const k = l.created_at.slice(0, 10);
          if (k in m) m[k]++;
        });
        return Object.entries(m).map(([dia, n]) => ({ dia, n }));
      })();
  const temp = Object.entries(d?.temperatura || {}).map(([k, v]) => [TEMP[k] || k, v] as [string, number]);
  const numeros: [string, number | undefined][] = [
    ["conversas em 30 dias", d?.conversas_periodo],
    ["ativas hoje", d?.ativas_hoje],
    ["leads no pipeline", d ? Math.max(d.leads_no_painel, lista.length) : lista.length],
    ["qualificados (Imoview)", d?.qualificados],
    ["visitas marcadas", d?.visitas],
    ["captações", captacoes],
  ];
  return (
    <div className="space-y-8">
      {!GABI_BASE || r.isError ? (
        <p className="border border-atencao/40 bg-atencao/5 px-5 py-3 text-sm">
          O servidor da Gabi não respondeu agora. Os leads abaixo vêm do pipeline; os números de conversa voltam assim que a conexão voltar.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-px border border-border bg-border md:grid-cols-3 xl:grid-cols-6">
        {numeros.map(([rot, v]) => (
          <div key={rot} className="bg-background px-5 py-5">
            <p className="font-display text-3xl font-extralight tabular-nums leading-none">{typeof v === "number" ? n(v) : "·"}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">{rot}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-px border border-border bg-border xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Bloco titulo="Conversas novas por dia · 30 dias" acao="Abrir conversas" onAcao={irPara && (() => irPara("conversas"))}>
          <GraficoDias dados={porDia} rotulo={d ? "conversas" : "leads"} />
        </Bloco>
        <Bloco titulo="Temperatura dos atendimentos">
          <Barras itens={temp} total={temp.reduce((a, [, v]) => a + v, 0)} />
          {d && (
            <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
              {n(d.com_corretor)} com corretor agora · {n(d.encaminhadas)} encaminhadas no período
            </p>
          )}
        </Bloco>
      </div>
      <QualidadeConversas />
      <section className="border border-border">
        <header className="flex items-center justify-between border-b border-border px-5 py-3.5 md:px-6">
          <h3 className="font-display text-[11px] uppercase tracking-[0.26em]">Leads que a Gabi levou ao pipeline</h3>
          {irPara && (
            <button onClick={() => irPara("lead_registry")} className="flex items-center gap-1.5 font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground">
              Todos <IconeSeta size={12} />
            </button>
          )}
        </header>
        <ul className="divide-y divide-border">
          {lista.slice(0, 8).map((l) => (
            <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-sm md:px-6">
              <span className="min-w-0">
                <span className="block truncate">{l.name || "Cliente WhatsApp"}</span>
                <span className="block truncate text-xs text-muted-foreground">{l.source === "whatsapp_captacao" ? "Captação" : "Atendimento"} · {l.stage || "novo"}</span>
              </span>
              <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{dataHora(l.created_at)}</span>
            </li>
          ))}
          {!lista.length && <li className="px-6 py-6 text-sm text-muted-foreground">Nenhum lead do WhatsApp nos últimos 30 dias.</li>}
        </ul>
      </section>
    </div>
  );
};

const PainelVisaoGeral = ({ irPara }: Props) => {
  const { profile } = useAuth();
  const { agencyId } = useAgencyId();
  const [fatos, setFatos] = useState<Fatos | null>(null);
  const [site, setSite] = useState<ResumoSite | null>(null);
  const [fonte, setFonte] = useState<Fonte>(() => {
    try {
      const f = localStorage.getItem("mfz-painel-fonte");
      return f === "site" || f === "whatsapp" ? f : "imoview";
    } catch {
      return "imoview";
    }
  });
  const qc = useQueryClient();
  const buscandoImoview = useIsFetching({ queryKey: ["imoview"] }) > 0;
  const estoque = useImoveisDisponiveisAll();
  const venda = useImoveisDisponiveis({ numeroPagina: 1, numeroRegistros: 1, finalidade: 2 });
  const aluguel = useImoveisDisponiveis({ numeroPagina: 1, numeroRegistros: 1, finalidade: 1 });

  useEffect(() => {
    let vivo = true;
    coletarFatos(agencyId).then((f) => vivo && setFatos(f)).catch(() => {});
    carregarSite().then((s) => vivo && setSite(s)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [agencyId]);

  const atualizar = () => {
    coletarFatos(agencyId).then(setFatos).catch(() => {});
    carregarSite().then(setSite).catch(() => {});
    qc.invalidateQueries({ queryKey: ["imoview"] });
  };

  const escolher = (f: Fonte) => {
    setFonte(f);
    try {
      localStorage.setItem("mfz-painel-fonte", f);
    } catch {
      /* navegação privada */
    }
  };

  const hoje = useMemo(() => new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }), []);
  const h = new Date().getHours();
  const saud = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const nome = (profile?.full_name || "").split(" ")[0];
  const fmt = (v?: number) => (typeof v === "number" ? n(v) : "·");
  const whats = useResumoWhats();
  const leadsWhats = useLeadsWhats();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground first-letter:uppercase">{hoje}</p>
          <h2 className="mt-3 font-italico text-4xl italic leading-none md:text-5xl">
            {saud}
            {nome ? `, ${nome}` : ""}.
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={atualizar} className="flex h-10 items-center gap-2 border border-border px-4 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground">
            {buscandoImoview ? "Atualizando" : "Atualizar"}
          </button>
          <Link to="/painel/relatorio" className="flex h-10 items-center gap-2 border border-border px-4 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground">
            Relatório do mês
          </Link>
          <Link to="/painel/apresentacao" className="flex h-10 items-center gap-2 border border-border px-4 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground">
            Apresentação para cliente
          </Link>
          {irPara && (
            <button onClick={() => irPara("internal_ai")} className="flex h-10 items-center gap-2 border border-border px-4 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground">
              Perguntar ao 2º Cérebro <IconeSeta size={12} />
            </button>
          )}
        </div>
      </div>

      <SaudeSincronizacao />

      <div className="grid gap-px border border-border bg-border lg:grid-cols-3" role="tablist" aria-label="Fonte dos dados">
        <CartaoFonte
          ativo={fonte === "imoview"}
          onClick={() => escolher("imoview")}
          Icone={IconeBase}
          titulo="Imoview · CRM"
          subtitulo="Espelho do Imoview, atualizado a cada 15 min"
          vivo={buscandoImoview}
          numeros={[
            { rotulo: "imóveis disponíveis", valor: fmt(estoque.data?.quantidade) },
            { rotulo: "à venda", valor: fmt(venda.data?.quantidade) },
            { rotulo: "para locação", valor: fmt(aluguel.data?.quantidade) },
          ]}
        />
        <CartaoFonte
          ativo={fonte === "site"}
          onClick={() => escolher("site")}
          Icone={IconeSite}
          titulo="Site · mafuzimoveisdeluxo.com"
          subtitulo="Leads, anúncios e buscas que entraram pelo site"
          numeros={[
            { rotulo: "leads em 30 dias", valor: site ? n(site.total30) : "·" },
            { rotulo: "anúncios aguardando", valor: site ? n(site.anuncios.pendentes) : "·" },
            { rotulo: "buscas ativas", valor: fatos ? n(fatos.buscas.ativas) : "·" },
          ]}
        />
        <CartaoFonte
          ativo={fonte === "whatsapp"}
          onClick={() => escolher("whatsapp")}
          Icone={IconeWhatsApp}
          titulo="WhatsApp · Gabi"
          subtitulo="Conversas da Gabi e leads que ela qualificou"
          vivo={!!whats.data}
          numeros={[
            { rotulo: "conversas em 30 dias", valor: whats.data ? n(whats.data.conversas_periodo) : "·" },
            { rotulo: "ativas hoje", valor: whats.data ? n(whats.data.ativas_hoje) : "·" },
            { rotulo: "leads no pipeline", valor: leadsWhats.data ? n(leadsWhats.data.length) : "·" },
          ]}
        />
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={fonte} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          {fonte === "imoview" ? (
            <Suspense fallback={<div className="h-[400px] animate-pulse bg-muted/50" />}>
              <ImoviewPanel />
            </Suspense>
          ) : fonte === "site" ? (
            <PainelSite site={site} fatos={fatos} irPara={irPara} />
          ) : (
            <PainelWhatsApp irPara={irPara} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default PainelVisaoGeral;
