import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Building2, UserCheck, AlertCircle } from "lucide-react";
import { useImoviewPessoasAll, useImoviewEmpresas } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { ExportButton } from "./shared/ExportButton";
import { DonutChart } from "./shared/DonutChart";
import { SourceBarChart } from "./shared/SourceBarChart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  CLIENTS_INDICATORS, CLIENTS_RELATIONSHIPS, CLIENTS_RATINGS, REPORT_PERIOD,
} from "@/integrations/imoview/reportDataset";

export default function ImoviewClients() {
  const pessoas = useImoviewPessoasAll();
  const empresas = useImoviewEmpresas({ numeroPagina: 1, numeroRegistros: 20 });
  const lista: any[] = pessoas.data?.lista ?? [];
  const empresasLista: any[] = empresas.data?.lista ?? [];

  const ind = CLIENTS_INDICATORS;
  const totalLive = lista.length || ind.pessoas;
  const empresasLive = empresasLista.length || ind.empresas;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display text-xl">Clientes · Base de Relacionamento</h3>
          <p className="text-sm text-muted-foreground">
            {formatNumber(ind.total)} clientes cadastrados · {REPORT_PERIOD.label}
          </p>
        </div>
        <ExportButton
          filenamePrefix="imoview-clientes"
          getRows={() => lista.map((c) => ({ codigo: c.codigo, nome: c.nome, email: c.email, telefone: c.telefone, tipo: c.tipo, cidade: c.cidade }))}
          getJson={() => ({ live: { pessoas: lista, empresas: empresasLista }, snapshot: ind, relationships: CLIENTS_RELATIONSHIPS, ratings: CLIENTS_RATINGS })}
        />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Pessoas" value={formatNumber(ind.pessoas)} icon={Users} accentVar="--chart-1" />
        <KpiCard label="Empresas" value={formatNumber(ind.empresas)} icon={Building2} accentVar="--chart-2" />
        <KpiCard label="Homens" value={formatNumber(ind.homens)} icon={UserCheck} accentVar="--chart-3" />
        <KpiCard label="Mulheres" value={formatNumber(ind.mulheres)} icon={UserCheck} accentVar="--chart-4" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Sem renda" value={formatNumber(ind.semRenda)} hint="100% das pessoas" accentVar="--chart-5" />
        <KpiCard label="Sem profissão" value={formatNumber(ind.semProfissao)} hint="98,98% da base" accentVar="--chart-5" />
        <KpiCard label="Sem estado civil" value={formatNumber(ind.semEstadoCivil)} accentVar="--chart-7" />
        <KpiCard label="Sem idade" value={formatNumber(ind.semIdade)} accentVar="--chart-7" />
      </div>

      {/* Relacionamentos + Avaliações */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-1">Tipos de relacionamento</h4>
          <p className="text-xs text-muted-foreground mb-4">Distribuição funcional da base</p>
          <SourceBarChart
            data={CLIENTS_RELATIONSHIPS.map((r) => ({ name: r.tipo, value: r.value }))}
            colorVar="--chart-1"
            height={Math.max(220, CLIENTS_RELATIONSHIPS.length * 28)}
          />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-1">Avaliações de clientes</h4>
          <p className="text-xs text-muted-foreground mb-4">Sistema de classificação subutilizado</p>
          <DonutChart data={CLIENTS_RATINGS.filter((r) => r.value > 0).map((r) => ({ name: r.rating, value: r.value }))} />
        </Card>
      </div>

      {/* Diagnóstico */}
      <Card className="p-4 border-amber-500/30 bg-amber-500/5">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <div className="text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Diagnóstico:</strong> base volumosa com baixa qualidade cadastral.
            Renda ausente em 100% das pessoas físicas, profissão em 98,98% e classificação em 99,94%.
            Recomendado enriquecer progressivamente durante atendimentos e aplicar etiquetas comerciais padronizadas.
          </div>
        </div>
      </Card>

      {/* Live preview */}
      {pessoas.isLoading ? <Skeleton className="h-[320px] rounded-xl" /> : (
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
            <div>
              <h4 className="font-display text-lg">Amostra ao vivo</h4>
              <p className="text-xs text-muted-foreground">{formatNumber(totalLive)} pessoas · {formatNumber(empresasLive)} empresas (Imoview)</p>
            </div>
            <Badge variant="outline" className="font-normal">primeiros 100</Badge>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Código</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Telefone</TableHead>
                  <TableHead>Cidade</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lista.slice(0, 100).map((c) => (
                  <TableRow key={c.codigo ?? c.email}>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">{c.codigo ?? "—"}</TableCell>
                    <TableCell className="font-medium">{c.nome ?? "—"}</TableCell>
                    <TableCell className="text-xs">{c.email ?? "—"}</TableCell>
                    <TableCell className="text-xs tabular-nums">{c.telefone ?? "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{c.cidade ?? "—"}</TableCell>
                  </TableRow>
                ))}
                {lista.length === 0 && (
                  <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-6">Aguardando retorno da API Imoview…</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
    </div>
  );
}
