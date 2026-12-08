import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Users, Flame, Clock, Handshake, AlertTriangle, BadgeCheck } from "lucide-react";
import { usePainelAtendimentos, type CorretorPainel } from "@/integrations/imoview/espelho";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { SourceBarChart } from "./shared/SourceBarChart";
import { RankingTable } from "./shared/RankingTable";
import { EmptyState } from "./shared/EmptyState";

/**
 * Atendimentos do Imoview, com dados reais (espelho no banco, migração 20261208130000).
 * Substitui os antigos "Funil Vendas/Aluguel", que mostravam números de exemplo.
 */
const PERIODOS = [
  { k: "30", label: "30 dias" },
  { k: "90", label: "90 dias" },
  { k: "365", label: "12 meses" },
  { k: "tudo", label: "Tudo" },
] as const;
const FINALIDADES = [
  { k: null, label: "Venda e aluguel" },
  { k: "Venda", label: "Venda" },
  { k: "Aluguel", label: "Aluguel" },
] as const;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fmt = (n: number) => n.toLocaleString("pt-BR");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

function Chips<T extends string | null>({ itens, valor, onChange }: { itens: ReadonlyArray<{ readonly k: T; readonly label: string }>; valor: NoInfer<T>; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex border border-border">
      {itens.map((i) => (
        <button
          key={String(i.k)}
          onClick={() => onChange(i.k)}
          aria-pressed={valor === i.k}
          className={`px-3 py-2 text-[11px] transition-colors ${valor === i.k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

export default function ImoviewAtendimentos() {
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]["k"]>("90");
  const [finalidade, setFinalidade] = useState<(typeof FINALIDADES)[number]["k"]>(null);
  const de = periodo === "tudo" ? null : new Date(Date.now() - Number(periodo) * 864e5).toISOString().slice(0, 10);
  const { data: p, isLoading, error } = usePainelAtendimentos({ de, finalidade });

  const porMes = useMemo(
    () => (p?.por.mes ?? []).slice(-12).map((m) => ({ name: `${MESES[Number(m.nome.slice(5, 7)) - 1]}/${m.nome.slice(2, 4)}`, value: m.n })),
    [p],
  );
  const donut = (k: "situacao" | "termometro" | "midia", max = 6) => {
    const itens = p?.por[k] ?? [];
    const top = itens.slice(0, max).map((x) => ({ name: x.nome, value: x.n }));
    const resto = itens.slice(max).reduce((s, x) => s + x.n, 0);
    return resto ? [...top, { name: "Outros", value: resto }] : top;
  };

  if (error) return <Card className="p-6"><EmptyState title="Atendimentos indisponíveis" description={(error as Error).message} /></Card>;
  if (!isLoading && p && !p.total && periodo === "tudo") {
    return <Card className="p-6"><EmptyState title="Nenhum atendimento sincronizado" description="Use Integrações › Sincronizar leads para trazer os atendimentos do Imoview." /></Card>;
  }

  const total = p?.total ?? 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Chips itens={PERIODOS} valor={periodo} onChange={(v) => setPeriodo(v as typeof periodo)} />
        <Chips itens={FINALIDADES} valor={finalidade} onChange={(v) => setFinalidade(v as typeof finalidade)} />
        {p?.atualizado_em && (
          <span className="ml-auto text-[11px] text-muted-foreground">
            Imoview sincronizado {new Date(p.atualizado_em).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <KpiCard label="Atendimentos" value={isLoading ? "…" : fmt(total)} icon={Users} accentVar="--chart-1" autoCompact={false} />
        <KpiCard label="Em atendimento" value={isLoading ? "…" : fmt(p?.em_atendimento ?? 0)} hint={pct(p?.em_atendimento ?? 0, total)} icon={Flame} accentVar="--chart-2" autoCompact={false} />
        <KpiCard
          label="Parados há 7 dias ou mais"
          value={isLoading ? "…" : fmt(p?.sem_interacao_7d ?? 0)}
          hint={`${pct(p?.sem_interacao_7d ?? 0, p?.em_atendimento ?? 0)} dos em atendimento`}
          icon={AlertTriangle}
          accentVar="--estado-atencao"
          autoCompact={false}
        />
        <KpiCard label="Qualificados" value={isLoading ? "…" : fmt(p?.qualificados ?? 0)} hint={pct(p?.qualificados ?? 0, total)} icon={BadgeCheck} accentVar="--chart-5" autoCompact={false} />
        <KpiCard label="Negócios realizados" value={isLoading ? "…" : fmt(p?.negocios ?? 0)} hint={pct(p?.negocios ?? 0, total)} icon={Handshake} accentVar="--estado-ok" autoCompact={false} />
        <KpiCard
          label="1ª resposta (mediana)"
          value={isLoading ? "…" : p?.horas_primeira_resposta == null ? "—" : p.horas_primeira_resposta < 1 ? `${Math.round(p.horas_primeira_resposta * 60)} min` : `${String(p.horas_primeira_resposta).replace(".", ",")} h`}
          icon={Clock}
          accentVar="--chart-7"
          autoCompact={false}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <h3 className="mb-3 font-display text-[11px] uppercase tracking-[0.24em]">Entrada de atendimentos por mês</h3>
          <SourceBarChart data={porMes} isLoading={isLoading} height={260} />
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 font-display text-[11px] uppercase tracking-[0.24em]">Situação</h3>
          <DonutChart data={donut("situacao")} isLoading={isLoading} centerLabel="total" centerValue={fmt(total)} legendSide="bottom" />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 font-display text-[11px] uppercase tracking-[0.24em]">De onde vêm (mídia)</h3>
          <SourceBarChart data={(p?.por.midia ?? []).slice(0, 8).map((m) => ({ name: m.nome, value: m.n }))} isLoading={isLoading} colorVar="--chart-5" />
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 font-display text-[11px] uppercase tracking-[0.24em]">Termômetro</h3>
          <DonutChart data={donut("termometro")} isLoading={isLoading} legendSide="bottom" />
          {(p?.por.termometro ?? []).find((t) => /indefinido/i.test(t.nome))?.n
            ? <p className="mt-2 text-xs text-muted-foreground">Atendimento sem termômetro não aparece nas prioridades. Vale pedir à equipe para classificar no Imoview.</p>
            : null}
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="mb-1 font-display text-[11px] uppercase tracking-[0.24em]">Corretores</h3>
        <p className="mb-4 text-xs text-muted-foreground">"Parados" são atendimentos abertos sem interação no Imoview há 7 dias ou mais.</p>
        <RankingTable<CorretorPainel>
          rows={p?.corretores ?? []}
          pageSize={12}
          searchPlaceholder="Buscar corretor"
          columns={[
            { key: "nome", header: "Corretor" },
            { key: "total", header: "Atendimentos", align: "right", render: (r) => fmt(r.total) },
            { key: "em_atendimento", header: "Abertos", align: "right", render: (r) => fmt(r.em_atendimento) },
            {
              key: "parados_7d", header: "Parados", align: "right",
              render: (r) => <span className={r.em_atendimento && r.parados_7d / r.em_atendimento > 0.5 ? "text-atencao" : ""}>{fmt(r.parados_7d)} <span className="text-muted-foreground">({pct(r.parados_7d, r.em_atendimento)})</span></span>,
            },
            { key: "negocios", header: "Negócios", align: "right", render: (r) => fmt(r.negocios) },
          ]}
          emptyText="Sem atendimentos no período."
        />
      </Card>
    </div>
  );
}
