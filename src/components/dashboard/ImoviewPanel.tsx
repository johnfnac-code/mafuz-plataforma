import { lazy, Suspense, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { useQueryClient, useIsFetching } from "@tanstack/react-query";
import { RefreshCw, Lock, Sparkles } from "lucide-react";
import { BRAND_LEGAL_NAME } from "@/lib/brand";

const ImoviewOverview = lazy(() => import("./imoview/ImoviewOverview"));
const ImoviewProperties = lazy(() => import("./imoview/ImoviewProperties"));
const ImoviewSalesIndicators = lazy(() => import("./imoview/ImoviewSalesIndicators"));
const ImoviewRentIndicators = lazy(() => import("./imoview/ImoviewRentIndicators"));
const ImoviewLaunchIndicators = lazy(() => import("./imoview/ImoviewLaunchIndicators"));
const ImoviewExecutiveReport = lazy(() => import("./imoview/ImoviewExecutiveReport"));
const ImoviewCondominiums = lazy(() => import("./imoview/ImoviewCondominiums"));
const ImoviewClients = lazy(() => import("./imoview/ImoviewClients"));
const ImoviewUsers = lazy(() => import("./imoview/ImoviewUsers"));
const ImoviewBrokers = lazy(() => import("./imoview/ImoviewBrokers"));
const ImoviewSalesFunnel = lazy(() => import("./imoview/ImoviewSalesFunnel").then((m) => ({ default: m.ImoviewSalesFunnel })));
const ImoviewRentFunnel = lazy(() => import("./imoview/ImoviewSalesFunnel").then((m) => ({ default: m.ImoviewRentFunnel })));
const ImoviewCapture = lazy(() => import("./imoview/ImoviewCapture"));
const ImoviewAgenda = lazy(() => import("./imoview/ImoviewAgenda"));
const ImoviewVistorias = lazy(() => import("./imoview/ImoviewVistorias"));
const ImoviewMovimentos = lazy(() => import("./imoview/ImoviewMovimentos"));
const ImoviewEsteira = lazy(() => import("./imoview/ImoviewOperacional"));
const ImoviewBoletos = lazy(() => import("./imoview/ImoviewOperacional").then((m) => ({ default: m.ImoviewBoletos })));
const ImoviewTickets = lazy(() => import("./imoview/ImoviewOperacional").then((m) => ({ default: m.ImoviewTickets })));
const ImoviewReferencias = lazy(() => import("./imoview/ImoviewOperacional").then((m) => ({ default: m.ImoviewReferencias })));

type TabDef = { id: string; label: string };
type GroupDef = { id: string; label: string; tabs: TabDef[] };

const GROUPS: GroupDef[] = [
  { id: "estrategica", label: "Visão Estratégica", tabs: [
    { id: "overview", label: "Visão Geral" },
    { id: "diagnostico", label: "Diagnóstico Executivo" },
    { id: "ind-vendas", label: "Indicadores Vendas" },
    { id: "ind-aluguel", label: "Indicadores Aluguel" },
    { id: "ind-lancamentos", label: "Indicadores Lançamentos" },
  ]},
  { id: "estoque", label: "Estoque", tabs: [
    { id: "imoveis", label: "Imóveis" },
    { id: "empreendimentos", label: "Empreendimentos" },
    { id: "condominios", label: "Condomínios" },
  ]},
  { id: "pessoas", label: "Pessoas", tabs: [
    { id: "clientes", label: "Clientes" },
    { id: "corretores", label: "Corretores" },
    { id: "usuarios", label: "Usuários" },
  ]},
  { id: "funis", label: "Funis & Atendimentos", tabs: [
    { id: "funil-vendas", label: "Funil Vendas" },
    { id: "funil-aluguel", label: "Funil Aluguel" },
    { id: "captacao", label: "Captação" },
  ]},
  { id: "operacional", label: "Operacional", tabs: [
    { id: "vistorias", label: "Vistorias" },
    { id: "agenda", label: "Agenda" },
    { id: "esteira", label: "Esteira" },
    { id: "movimentos", label: "Movimentos" },
    { id: "boletos", label: "Boletos" },
    { id: "tickets", label: "Tickets" },
    { id: "referencias", label: "Referências" },
  ]},
];

function ComingSoon({ name }: { name: string }) {
  return (
    <Card className="p-12 text-center">
      <Sparkles className="w-8 h-8 mx-auto text-[#a8a49c]/60 mb-3" />
      <h3 className="font-display text-xl mb-1">{name}</h3>
      <p className="text-sm text-muted-foreground">Esta sub-aba será habilitada na próxima fase da integração.</p>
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
          <TabsContent value="diagnostico" className="mt-6"><ImoviewExecutiveReport /></TabsContent>
          <TabsContent value="ind-vendas" className="mt-6"><ImoviewSalesIndicators /></TabsContent>
          <TabsContent value="ind-aluguel" className="mt-6"><ImoviewRentIndicators /></TabsContent>
          <TabsContent value="ind-lancamentos" className="mt-6"><ImoviewLaunchIndicators /></TabsContent>

          {/* Estoque */}
          <TabsContent value="imoveis" className="mt-6"><ImoviewProperties /></TabsContent>
          <TabsContent value="empreendimentos" className="mt-6"><ImoviewLaunchIndicators /></TabsContent>
          <TabsContent value="condominios" className="mt-6"><ImoviewCondominiums /></TabsContent>

          {/* Pessoas */}
          <TabsContent value="clientes" className="mt-6"><ImoviewClients /></TabsContent>
          <TabsContent value="corretores" className="mt-6"><ImoviewBrokers /></TabsContent>
          <TabsContent value="usuarios" className="mt-6"><ImoviewUsers /></TabsContent>

          {/* Funis */}
          <TabsContent value="funil-vendas" className="mt-6"><ImoviewSalesFunnel /></TabsContent>
          <TabsContent value="funil-aluguel" className="mt-6"><ImoviewRentFunnel /></TabsContent>
          <TabsContent value="captacao" className="mt-6"><ImoviewCapture /></TabsContent>

          {/* Operacional */}
          <TabsContent value="vistorias" className="mt-6"><ImoviewVistorias /></TabsContent>
          <TabsContent value="agenda" className="mt-6"><ImoviewAgenda /></TabsContent>
          <TabsContent value="esteira" className="mt-6"><ImoviewEsteira /></TabsContent>
          <TabsContent value="movimentos" className="mt-6"><ImoviewMovimentos /></TabsContent>
          <TabsContent value="boletos" className="mt-6"><ImoviewBoletos /></TabsContent>
          <TabsContent value="tickets" className="mt-6"><ImoviewTickets /></TabsContent>
          <TabsContent value="referencias" className="mt-6"><ImoviewReferencias /></TabsContent>
        </Suspense>
      </Tabs>
    </div>
  );
}
