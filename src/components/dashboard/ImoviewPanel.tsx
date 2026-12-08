import { lazy, Suspense, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { useQueryClient, useIsFetching } from "@tanstack/react-query";
import { RefreshCw, Lock } from "lucide-react";

const ImoviewOverview = lazy(() => import("./imoview/ImoviewOverview"));
const ImoviewAtendimentos = lazy(() => import("./imoview/ImoviewAtendimentos"));
const ImoviewProperties = lazy(() => import("./imoview/ImoviewProperties"));
const ImoviewSalesIndicators = lazy(() => import("./imoview/ImoviewSalesIndicators"));
const ImoviewRentIndicators = lazy(() => import("./imoview/ImoviewRentIndicators"));
const ImoviewLaunchIndicators = lazy(() => import("./imoview/ImoviewLaunchIndicators"));
const ImoviewExecutiveReport = lazy(() => import("./imoview/ImoviewExecutiveReport"));
const ImoviewCondominiums = lazy(() => import("./imoview/ImoviewCondominiums"));
const ImoviewCapture = lazy(() => import("./imoview/ImoviewCapture"));
const ImoviewAgenda = lazy(() => import("./imoview/ImoviewAgenda"));
const CorretoresImoview = lazy(() => import("./CorretoresImoview"));

type TabDef = { id: string; label: string };
type GroupDef = { id: string; label: string; tabs: TabDef[] };

/**
 * Só abas com dado real do Imoview. Atendimentos e agenda vêm do espelho no
 * banco (migração 20261208130000); imóveis vêm da API pela função `imoview`.
 * O que o Imoview só libera com login de integração fica explicado, sem número
 * de exemplo.
 */
const GROUPS: GroupDef[] = [
  { id: "estrategica", label: "Visão Estratégica", tabs: [
    { id: "overview", label: "Visão Geral" },
    { id: "atendimentos", label: "Atendimentos" },
    { id: "ind-vendas", label: "Indicadores Vendas" },
    { id: "ind-aluguel", label: "Indicadores Aluguel" },
    { id: "ind-lancamentos", label: "Lançamentos" },
    { id: "diagnostico", label: "Relatório abr/26 (fixo)" },
  ]},
  { id: "estoque", label: "Estoque", tabs: [
    { id: "imoveis", label: "Imóveis" },
    { id: "captacao", label: "Captação" },
    { id: "condominios", label: "Condomínios" },
  ]},
  { id: "pessoas", label: "Equipe & Agenda", tabs: [
    { id: "corretores", label: "Corretores do Imoview" },
    { id: "agenda", label: "Agenda" },
  ]},
  { id: "financeiro", label: "Clientes & Financeiro", tabs: [
    { id: "login-integracao", label: "Clientes, contratos e financeiro" },
  ]},
];

function LoginIntegracao() {
  return (
    <Card className="p-8">
      <Lock className="mb-3 h-6 w-6 text-muted-foreground" />
      <h3 className="mb-2 font-display text-xl">Clientes, contratos, boletos e vistorias</h3>
      <p className="max-w-2xl text-sm text-muted-foreground">
        A chave do Imoview já libera imóveis, atendimentos (leads) e agenda, e tudo isso está espelhado no painel.
        Clientes, contratos, financeiro e vistorias o Imoview só entrega com o <strong>login de integração</strong>: um
        usuário do Imoview reservado para a integração, com o código de acesso guardado no servidor, como a chave.
      </p>
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        Para ligar: crie no Imoview um usuário "Integração MAFUZ" com perfil de leitura e repasse o acesso ao responsável técnico, fora do chat.
      </p>
    </Card>
  );
}

export default function ImoviewPanel() {
  const [groupId, setGroupId] = useState<string>("estrategica");
  const [tab, setTab] = useState<string>("overview");
  const qc = useQueryClient();
  const fetching = useIsFetching({ queryKey: ["imoview"] });

  const refresh = () => qc.invalidateQueries({ queryKey: ["imoview"] });
  const currentGroup = GROUPS.find((g) => g.id === groupId) ?? GROUPS[0];

  const switchGroup = (gid: string) => {
    setGroupId(gid);
    const g = GROUPS.find((x) => x.id === gid);
    if (g && !g.tabs.some((t) => t.id === tab)) setTab(g.tabs[0].id);
  };

  return (
    <div className="space-y-6">
      {/* Grupos do Imoview */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="-mx-1 overflow-x-auto px-1">
          <div className="inline-flex border border-border" role="tablist" aria-label="Áreas do Imoview">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                role="tab"
                aria-selected={groupId === g.id}
                onClick={() => switchGroup(g.id)}
                className={`whitespace-nowrap px-4 py-2.5 font-display text-[10px] uppercase tracking-[0.2em] transition-colors ${
                  groupId === g.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          <span className="flex items-center gap-1.5" title="Chave do Imoview guardada no servidor; o painel só lê">
            <Lock className="h-3 w-3" /> somente leitura
          </span>
          <button onClick={refresh} className="flex items-center gap-1.5 hover:text-foreground">
            <RefreshCw className={`h-3 w-3 ${fetching ? "animate-spin" : ""}`} /> {fetching ? "atualizando" : "atualizar"}
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <Tabs value={tab} onValueChange={setTab}>
        <div className="overflow-x-auto -mx-1 px-1">
          <TabsList className="h-auto w-max gap-1 rounded-none border-b border-border bg-transparent p-0">
            {currentGroup.tabs.map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="rounded-none border-b border-transparent px-3 py-2.5 text-xs data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none">{t.label}</TabsTrigger>
            ))}
          </TabsList>
        </div>

        <Suspense fallback={<Skeleton className="h-[400px] w-full mt-6 rounded-xl" />}>
          {/* Visão Estratégica */}
          <TabsContent value="overview" className="mt-6"><ImoviewOverview /></TabsContent>
          <TabsContent value="atendimentos" className="mt-6"><ImoviewAtendimentos /></TabsContent>
          <TabsContent value="ind-vendas" className="mt-6"><ImoviewSalesIndicators /></TabsContent>
          <TabsContent value="ind-aluguel" className="mt-6"><ImoviewRentIndicators /></TabsContent>
          <TabsContent value="ind-lancamentos" className="mt-6"><ImoviewLaunchIndicators /></TabsContent>
          <TabsContent value="diagnostico" className="mt-6">
            <p className="mb-4 border-l-2 border-atencao pl-3 text-xs text-muted-foreground">
              Relatório executivo fixo de abril/2026, guardado como referência. Os números vivos estão em Atendimentos e nos Indicadores.
            </p>
            <ImoviewExecutiveReport />
          </TabsContent>

          {/* Estoque */}
          <TabsContent value="imoveis" className="mt-6"><ImoviewProperties /></TabsContent>
          <TabsContent value="captacao" className="mt-6"><ImoviewCapture /></TabsContent>
          <TabsContent value="condominios" className="mt-6"><ImoviewCondominiums /></TabsContent>

          {/* Equipe e agenda */}
          <TabsContent value="corretores" className="mt-6"><CorretoresImoview /></TabsContent>
          <TabsContent value="agenda" className="mt-6"><ImoviewAgenda /></TabsContent>

          {/* Precisa do login de integração do Imoview */}
          <TabsContent value="login-integracao" className="mt-6"><LoginIntegracao /></TabsContent>
        </Suspense>
      </Tabs>
    </div>
  );
}
