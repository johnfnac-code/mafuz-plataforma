import { Card } from "@/components/ui/card";
import { KpiCard } from "./shared/KpiCard";
import { SourceBarChart } from "./shared/SourceBarChart";
import { ExportButton } from "./shared/ExportButton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { FileCheck, FileClock, ClipboardCheck, AlertCircle, Workflow } from "lucide-react";
import { ESTEIRA_STAGES, REPORT_PERIOD } from "@/integrations/imoview/reportDataset";
import { formatNumber } from "@/integrations/imoview/format";

export default function ImoviewEsteira() {
  const total = ESTEIRA_STAGES.reduce((s, x) => s + x.value, 0);
  const aprovados = ESTEIRA_STAGES.find((s) => /aprovad/i.test(s.etapa))?.value ?? 0;
  const emAndamento = total - aprovados;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display text-xl">Esteira de Aprovação</h3>
          <p className="text-sm text-muted-foreground">Processos em andamento · {REPORT_PERIOD.label}</p>
        </div>
        <ExportButton filenamePrefix="imoview-esteira" getRows={() => ESTEIRA_STAGES} getJson={() => ({ stages: ESTEIRA_STAGES, total })} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total na esteira" value={formatNumber(total)} icon={Workflow} accentVar="--chart-1" />
        <KpiCard label="Em andamento" value={formatNumber(emAndamento)} icon={FileClock} accentVar="--chart-3" />
        <KpiCard label="Aprovados" value={formatNumber(aprovados)} icon={FileCheck} accentVar="--chart-2" />
        <KpiCard label="Etapas ativas" value={formatNumber(ESTEIRA_STAGES.length)} icon={ClipboardCheck} accentVar="--chart-5" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Distribuição por etapa</h4>
          <SourceBarChart data={ESTEIRA_STAGES.map((s) => ({ name: s.etapa, value: s.value }))} colorVar="--chart-1" height={280} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Detalhamento</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Etapa</TableHead>
                <TableHead className="text-right">Processos</TableHead>
                <TableHead className="text-right">% do total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ESTEIRA_STAGES.map((s) => (
                <TableRow key={s.etapa}>
                  <TableCell>{s.etapa}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(s.value)}</TableCell>
                  <TableCell className="text-right tabular-nums">{((s.value / total) * 100).toFixed(1)}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>

      <Card className="p-4 border-amber-500/30 bg-amber-500/5">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5" />
          <div className="text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground">SLA recomendado:</strong> documentação ≤ 3d · jurídico ≤ 5d · crédito ≤ 7d. Habilite alertas automáticos para etapas paradas há mais de 48h.
          </div>
        </div>
      </Card>
    </div>
  );
}

// ---------- Boletos ----------
import { BOLETOS_INDICATORS, BOLETOS_AGING } from "@/integrations/imoview/reportDataset";
import { formatCompactBRL, formatBRL } from "@/integrations/imoview/format";
import { Receipt, CheckCircle2, Clock, XCircle } from "lucide-react";
import { DonutChart } from "./shared/DonutChart";

export function ImoviewBoletos() {
  const inad = BOLETOS_INDICATORS.vencidos / BOLETOS_INDICATORS.emitidos;
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display text-xl">Boletos · Recebíveis</h3>
          <p className="text-sm text-muted-foreground">Aluguéis e taxas · {REPORT_PERIOD.label}</p>
        </div>
        <ExportButton filenamePrefix="imoview-boletos" getRows={() => BOLETOS_AGING} getJson={() => ({ ...BOLETOS_INDICATORS, aging: BOLETOS_AGING })} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Emitidos" value={formatNumber(BOLETOS_INDICATORS.emitidos)} icon={Receipt} accentVar="--chart-1" />
        <KpiCard label="Pagos" value={formatNumber(BOLETOS_INDICATORS.pagos)} icon={CheckCircle2} accentVar="--chart-2" />
        <KpiCard label="A vencer" value={formatNumber(BOLETOS_INDICATORS.aVencer)} icon={Clock} accentVar="--chart-3" />
        <KpiCard label="Vencidos" value={formatNumber(BOLETOS_INDICATORS.vencidos)} icon={XCircle} accentVar="--chart-5" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <KpiCard label="Total emitido" value={formatCompactBRL(BOLETOS_INDICATORS.totalEmitido)} hint={formatBRL(BOLETOS_INDICATORS.totalEmitido)} accentVar="--chart-1" />
        <KpiCard label="Total recebido" value={formatCompactBRL(BOLETOS_INDICATORS.totalRecebido)} hint={formatBRL(BOLETOS_INDICATORS.totalRecebido)} accentVar="--chart-2" />
        <KpiCard label="Inadimplência" value={`${(inad * 100).toFixed(1)}%`} hint="vencidos / emitidos" accentVar="--chart-5" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Aging dos recebíveis</h4>
          <DonutChart data={BOLETOS_AGING.map((b) => ({ name: b.faixa, value: b.value }))} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Detalhamento</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Faixa</TableHead>
                <TableHead className="text-right">Qtd</TableHead>
                <TableHead className="text-right">%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {BOLETOS_AGING.map((b) => (
                <TableRow key={b.faixa}>
                  <TableCell>{b.faixa}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(b.value)}</TableCell>
                  <TableCell className="text-right tabular-nums">{b.pct.toFixed(2)}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}

// ---------- Tickets ----------
import { TICKETS_INDICATORS, TICKETS_BY_CATEGORY } from "@/integrations/imoview/reportDataset";
import { Ticket, TimerReset, CheckCircle, MessageSquareWarning } from "lucide-react";

export function ImoviewTickets() {
  const total = TICKETS_INDICATORS.abertos + TICKETS_INDICATORS.emAndamento + TICKETS_INDICATORS.resolvidos;
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display text-xl">Tickets · Atendimento Operacional</h3>
          <p className="text-sm text-muted-foreground">Solicitações internas e externas · {REPORT_PERIOD.label}</p>
        </div>
        <ExportButton filenamePrefix="imoview-tickets" getRows={() => TICKETS_BY_CATEGORY} getJson={() => ({ ...TICKETS_INDICATORS, categorias: TICKETS_BY_CATEGORY })} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Abertos" value={formatNumber(TICKETS_INDICATORS.abertos)} icon={Ticket} accentVar="--chart-5" />
        <KpiCard label="Em andamento" value={formatNumber(TICKETS_INDICATORS.emAndamento)} icon={TimerReset} accentVar="--chart-3" />
        <KpiCard label="Resolvidos" value={formatNumber(TICKETS_INDICATORS.resolvidos)} icon={CheckCircle} accentVar="--chart-2" />
        <KpiCard label="SLA médio" value={TICKETS_INDICATORS.slaMedio} icon={MessageSquareWarning} accentVar="--chart-1" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Distribuição por categoria</h4>
          <SourceBarChart data={TICKETS_BY_CATEGORY.map((t) => ({ name: t.categoria, value: t.value }))} colorVar="--chart-3" height={260} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Resumo</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Categoria</TableHead>
                <TableHead className="text-right">Qtd</TableHead>
                <TableHead className="text-right">% do total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {TICKETS_BY_CATEGORY.map((t) => (
                <TableRow key={t.categoria}>
                  <TableCell>{t.categoria}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(t.value)}</TableCell>
                  <TableCell className="text-right tabular-nums">{((t.value / TICKETS_BY_CATEGORY.reduce((s, x) => s + x.value, 0)) * 100).toFixed(1)}%</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="font-medium">Total movimentado no mês</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{formatNumber(total)}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">100%</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}

// ---------- Referências ----------
import { REFERENCIAS } from "@/integrations/imoview/reportDataset";
import { Share2, Sparkles } from "lucide-react";

export function ImoviewReferencias() {
  const total = REFERENCIAS.reduce((s, x) => s + x.value, 0);
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display text-xl">Referências · Origem de Negócios</h3>
          <p className="text-sm text-muted-foreground">Como os clientes chegam · {REPORT_PERIOD.label}</p>
        </div>
        <ExportButton filenamePrefix="imoview-referencias" getRows={() => REFERENCIAS} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Indicações totais" value={formatNumber(total)} icon={Share2} accentVar="--chart-1" />
        {REFERENCIAS.slice(0, 3).map((r, i) => (
          <KpiCard
            key={r.tipo}
            label={r.tipo}
            value={formatNumber(r.value)}
            hint={`${((r.value / total) * 100).toFixed(0)}% do total`}
            icon={Sparkles}
            accentVar={`--chart-${i + 2}`}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Distribuição</h4>
          <SourceBarChart data={REFERENCIAS.map((r) => ({ name: r.tipo, value: r.value }))} colorVar="--chart-2" height={240} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-4">Quadro completo</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Origem</TableHead>
                <TableHead className="text-right">Qtd</TableHead>
                <TableHead className="text-right">Participação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {REFERENCIAS.map((r) => (
                <TableRow key={r.tipo}>
                  <TableCell>{r.tipo}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(r.value)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Badge variant="outline" className="font-normal">{((r.value / total) * 100).toFixed(1)}%</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
