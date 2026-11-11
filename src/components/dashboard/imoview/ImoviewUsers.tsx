import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Users, Briefcase, UserCheck, ShieldCheck } from "lucide-react";
import { useImoviewUsuariosAll, useImoviewCorretores } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { ExportButton } from "./shared/ExportButton";
import { EmptyState } from "./shared/EmptyState";
import { ImoviewLoadingSkeleton } from "./shared/ImoviewLoadingSkeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

export default function ImoviewUsers() {
  const { data, isLoading, error } = useImoviewUsuariosAll();
  const corretores = useImoviewCorretores();
  const lista: any[] = data?.lista ?? [];

  const stats = useMemo(() => {
    const ativos = lista.filter((u) => /ativ/i.test(u.situacao ?? "true")).length;
    const desativados = lista.length - ativos;
    const diretores = lista.filter((u) => /diretor/i.test(u.cargo ?? "")).length;
    const corretoresQtd = lista.filter((u) => /corretor/i.test(u.cargo ?? "")).length;
    return { ativos, desativados, diretores, corretoresQtd };
  }, [lista]);

  if (isLoading) return <ImoviewLoadingSkeleton kpis={4} charts={0} />;
  if (error) return <EmptyState title="Não foi possível carregar usuários" description={String(error)} />;
  if (!lista.length) return <EmptyState title="Nenhum usuário encontrado" description="A base não retornou registros." />;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display text-xl">Usuários · Equipe</h3>
          <p className="text-sm text-muted-foreground">{formatNumber(lista.length)} usuários cadastrados</p>
        </div>
        <ExportButton
          filenamePrefix="imoview-usuarios"
          getRows={() => lista.map((u) => ({
            codigo: u.codigo, nome: u.nome, cargo: u.cargo, perfil: u.perfil, setor: u.setor,
            email: u.email, telefone: u.telefone, creci: u.creci, situacao: u.situacao,
          }))}
          getJson={() => lista}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total" value={formatNumber(lista.length)} icon={Users} accentVar="--chart-1" />
        <KpiCard label="Ativos" value={formatNumber(stats.ativos)} icon={UserCheck} accentVar="--chart-3" />
        <KpiCard label="Corretores" value={formatNumber(stats.corretoresQtd || (corretores.data?.lista?.length ?? 0))} icon={Briefcase} accentVar="--chart-2" />
        <KpiCard label="Diretores" value={formatNumber(stats.diretores)} icon={ShieldCheck} accentVar="--chart-4" />
      </div>

      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Código</TableHead>
                <TableHead>Nome</TableHead>
                {/* Colunas secundárias ocultas no mobile */}
                <TableHead className="hidden sm:table-cell">Cargo</TableHead>
                <TableHead className="hidden sm:table-cell">Perfil</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead className="hidden sm:table-cell">Telefone</TableHead>
                <TableHead className="text-right">Situação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.slice(0, 100).map((u) => (
                <TableRow key={u.codigo ?? u.email}>
                  <TableCell className="text-xs text-muted-foreground tabular-nums">{u.codigo ?? "—"}</TableCell>
                  <TableCell className="font-medium">{u.nome ?? "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell text-sm text-muted-foreground">{u.cargo ?? "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell text-sm text-muted-foreground">{u.perfil ?? "—"}</TableCell>
                  <TableCell className="text-xs">{u.email ?? "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell text-xs tabular-nums">{u.telefone ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <Badge variant="outline" className={/desativ/i.test(u.situacao ?? "") ? "text-muted-foreground" : "text-emerald-700 border-emerald-200 bg-emerald-50"}>
                      {u.situacao ?? "Ativo"}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
