import { useState, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertTriangle, TrendingDown, TrendingUp, Building2, Users, Home, Tag,
  Coins, ShieldAlert, Activity, Target, Briefcase, MapPin, Calendar,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell,
  LineChart, Line, Legend, CartesianGrid,
} from "recharts";
import { KpiCard } from "./shared/KpiCard";
import { formatBRL, formatNumber } from "@/integrations/imoview/format";
import { BRAND_NAME } from "@/lib/brand";
import { useIsMobile } from "@/hooks/use-mobile";

// Trunca rótulos longos do eixo Y de categorias (usado só no mobile)
const truncTick = (v: unknown) => (typeof v === "string" && v.length > 12 ? v.slice(0, 11) + "…" : String(v ?? ""));

/**
 * Diagnóstico Executivo — Abril/2026
 * Snapshot oficial extraído da conta Imoview.
 * Os dados aqui são uma fotografia auditada e curada do mês,
 * complementando os dados em tempo real das demais sub-abas.
 */

const PALETTE = {
  gold: "hsl(var(--chart-1))",
  bronze: "hsl(var(--chart-2))",
  green: "hsl(var(--chart-3))",
  blue: "hsl(var(--chart-4))",
  red: "hsl(var(--chart-5))",
  graphite: "hsl(var(--chart-6))",
};

const SEVERITY: Record<string, { label: string; cls: string }> = {
  critico: { label: "Crítico", cls: "bg-red-50 text-red-700 border-red-200" },
  alto: { label: "Alto", cls: "bg-orange-50 text-orange-700 border-orange-200" },
  medio: { label: "Médio", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  baixo: { label: "Baixo", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};
function Sev({ level }: { level: keyof typeof SEVERITY }) {
  const s = SEVERITY[level];
  return <Badge variant="outline" className={`${s.cls} text-[10px] uppercase tracking-wider`}>{s.label}</Badge>;
}

// ============= DADOS =============
const FUNIL_VENDAS_SEMANAL = [
  { semana: "Sem 1", atendimentos: 6, visitas: 0, descartes: 1 },
  { semana: "Sem 2", atendimentos: 30, visitas: 0, descartes: 6 },
  { semana: "Sem 3", atendimentos: 24, visitas: 0, descartes: 2 },
  { semana: "Sem 4", atendimentos: 27, visitas: 0, descartes: 3 },
  { semana: "Sem 5", atendimentos: 12, visitas: 2, descartes: 8 },
];

const FUNIL_ALUGUEL_SEMANAL = [
  { semana: "Sem 1", atendimentos: 2 },
  { semana: "Sem 2", atendimentos: 10 },
  { semana: "Sem 3", atendimentos: 11 },
  { semana: "Sem 4", atendimentos: 15 },
  { semana: "Sem 5", atendimentos: 2 },
];

const ETAPAS_VENDAS = [
  { etapa: "Pré-atendimento", v: 1 },
  { etapa: "Seleção do Perfil", v: 4 },
  { etapa: "Seleção dos Imóveis", v: 1519 },
  { etapa: "Lead qualificado", v: 51 },
  { etapa: "Agendamento", v: 15 },
  { etapa: "Visita", v: 9 },
  { etapa: "Visitas sem parecer", v: 21 },
];
const ETAPAS_ALUGUEL = [
  { etapa: "Seleção do Perfil", v: 4 },
  { etapa: "Seleção dos Imóveis", v: 1328 },
  { etapa: "Lead qualificado", v: 9 },
  { etapa: "Agendamento", v: 17 },
  { etapa: "Visita", v: 2 },
  { etapa: "Visitas sem parecer", v: 16 },
];

const TEMPERATURA_VENDAS = [
  { name: "Indefinido", value: 1422, cor: PALETTE.graphite },
  { name: "Frio", value: 106, cor: PALETTE.blue },
  { name: "Morno", value: 42, cor: PALETTE.bronze },
  { name: "Quente", value: 29, cor: PALETTE.red },
];
const TEMPERATURA_ALUGUEL = [
  { name: "Indefinido", value: 1320, cor: PALETTE.graphite },
  { name: "Frio", value: 23, cor: PALETTE.blue },
  { name: "Morno", value: 9, cor: PALETTE.bronze },
  { name: "Quente", value: 8, cor: PALETTE.red },
];

const DESCARTES_VENDAS = [
  { motivo: "Não responde contato", v: 94 },
  { motivo: "Repique", v: 90 },
  { motivo: "Sem condições compra/aluguel", v: 54 },
  { motivo: "Desistiu de comprar/alugar", v: 48 },
  { motivo: "Corretor se passando por cliente", v: 24 },
  { motivo: "Comprou/alugou com terceiros", v: 23 },
  { motivo: "Cancelamento do negócio", v: 4 },
];

const ESTOQUE_VENDA_TIPOS = [
  { tipo: "Casa", qtd: 683, valor: 2_692_112_075 },
  { tipo: "Apartamento", qtd: 342, valor: 960_369_580 },
  { tipo: "Lote", qtd: 118, valor: 106_956_000 },
  { tipo: "Terreno", qtd: 108, valor: 247_178_283 },
  { tipo: "Cobertura", qtd: 62, valor: 266_380_114 },
];

const ESTOQUE_VENDA_BAIRROS = [
  { bairro: "Vila da Serra", qtd: 128, valor: 346_008_066 },
  { bairro: "Alphaville Lagoa dos Ingleses", qtd: 102, valor: 435_664_200 },
  { bairro: "Cond. Alphaville Vespasiano", qtd: 73, valor: 166_751_560 },
  { bairro: "Cond. Gran Royalle", qtd: 65, valor: 129_403_000 },
  { bairro: "Cond. Gran Park Toscana", qtd: 50, valor: 95_457_200 },
];

const CAPTADORES_VENDA = [
  { nome: "Diego Guimarães", qtd: 650, valor: 1_647_111_310 },
  { nome: "Diretoria Mafuz", qtd: 204, valor: 842_457_985 },
  { nome: "Felipe Fagundes Lima", qtd: 95, valor: 409_864_000 },
  { nome: "Marcella Pinho", qtd: 92, valor: 353_280_310 },
  { nome: "Elides E. C. Rocha", qtd: 70, valor: 302_453_200 },
];

const ATUALIZACAO_VENDA = [
  { faixa: "Até 45 dias", v: 231, cor: PALETTE.green },
  { faixa: "46–90 dias", v: 162, cor: PALETTE.bronze },
  { faixa: "Acima de 91 dias", v: 1018, cor: PALETTE.red },
];
const ATUALIZACAO_ALUGUEL = [
  { faixa: "Até 45 dias", v: 27, cor: PALETTE.green },
  { faixa: "46–90 dias", v: 22, cor: PALETTE.bronze },
  { faixa: "Acima de 91 dias", v: 151, cor: PALETTE.red },
];

const CADASTRO_VENDA = [
  { faixa: "Incompleto (0–49)", v: 200, cor: PALETTE.red },
  { faixa: "Médio (50–69)", v: 148, cor: PALETTE.bronze },
  { faixa: "Bom (70–89)", v: 909, cor: PALETTE.gold },
  { faixa: "Muito bom (90–100)", v: 154, cor: PALETTE.green },
];

const RELACIONAMENTOS = [
  { rel: "Lead", v: 3396 },
  { rel: "Proprietário", v: 2936 },
  { rel: "Locador", v: 898 },
  { rel: "Locatário", v: 102 },
  { rel: "Fiador", v: 23 },
  { rel: "Fornecedor", v: 15 },
  { rel: "Comprador", v: 4 },
];

const RISCOS = [
  { area: "Funil Vendas", obs: "0 propostas e 0 negócios em abril", sev: "critico" as const, icon: TrendingDown },
  { area: "Funil Aluguel", obs: "0 visitas, 0 propostas, 0 negócios em abril", sev: "critico" as const, icon: TrendingDown },
  { area: "CRM Vendas", obs: "91,31% dos atendimentos ativos sem interação >31d", sev: "critico" as const, icon: ShieldAlert },
  { area: "CRM Aluguel", obs: "95,88% dos atendimentos ativos sem interação >31d", sev: "critico" as const, icon: ShieldAlert },
  { area: "Estoque Venda", obs: "72,15% dos imóveis sem atualização há 91+ dias", sev: "critico" as const, icon: AlertTriangle },
  { area: "Exclusividade", obs: "Apenas 6 imóveis exclusivos em 1.411 (0,43%)", sev: "critico" as const, icon: ShieldAlert },
  { area: "Lançamentos", obs: "94,44% dos empreendimentos desatualizados", sev: "critico" as const, icon: AlertTriangle },
  { area: "Base Clientes", obs: "100% sem renda, 99% sem profissão", sev: "alto" as const, icon: Users },
  { area: "Condomínios", obs: "0 condomínios com foto, 100% sem região", sev: "alto" as const, icon: Building2 },
  { area: "Captação Venda", obs: "27 cancelamentos = R$ 68,9 mi perdidos em 2026", sev: "alto" as const, icon: TrendingDown },
];

// ============= COMPONENTES =============
function Section({ title, kicker, children }: { title: string; kicker?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <header className="border-l-2 border-[hsl(var(--chart-1))] pl-3">
        {kicker && <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground font-semibold">{kicker}</div>}
        <h3 className="font-display text-2xl text-foreground">{title}</h3>
      </header>
      {children}
    </section>
  );
}

function ChartCard({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-3">
        <h4 className="font-display text-base">{title}</h4>
        {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      {children}
    </Card>
  );
}

export default function ImoviewExecutiveReport() {
  const [scope, setScope] = useState<"resumo" | "vendas" | "aluguel" | "estoque" | "lancamentos" | "clientes" | "captacao" | "riscos">("resumo");
  // Eixos Y de categoria comem metade do card no mobile — largura reduzida + rótulos truncados
  const isMobile = useIsMobile();

  return (
    <div className="space-y-8">
      {/* Header executivo */}
      <Card className="p-6 bg-gradient-to-br from-[hsl(var(--chart-1)/0.05)] to-transparent border-[hsl(var(--chart-1)/0.2)]">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-[hsl(var(--chart-1))] font-semibold mb-1">
              Diagnóstico Operacional & Comercial
            </div>
            <h2 className="font-display text-3xl text-foreground">Relatório Executivo · Abril/2026</h2>
            <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
              Snapshot consolidado da conta Imoview da {BRAND_NAME}, com indicadores de vendas, aluguéis, lançamentos, estoque, captação e base de clientes. Curado para leitura de diretoria.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Calendar className="w-3.5 h-3.5" />
            <span>Período: Abril/2026 · Acumulado 2026 quando aplicável</span>
          </div>
        </div>
      </Card>

      <Tabs value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
        <div className="overflow-x-auto -mx-1 px-1">
          <TabsList className="w-max">
            <TabsTrigger value="resumo" className="text-xs">Sumário Executivo</TabsTrigger>
            <TabsTrigger value="vendas" className="text-xs">Funil Vendas</TabsTrigger>
            <TabsTrigger value="aluguel" className="text-xs">Funil Aluguel</TabsTrigger>
            <TabsTrigger value="estoque" className="text-xs">Estoque</TabsTrigger>
            <TabsTrigger value="lancamentos" className="text-xs">Lançamentos</TabsTrigger>
            <TabsTrigger value="clientes" className="text-xs">Clientes</TabsTrigger>
            <TabsTrigger value="captacao" className="text-xs">Captação</TabsTrigger>
            <TabsTrigger value="riscos" className="text-xs">Riscos</TabsTrigger>
          </TabsList>
        </div>

        {/* ============= SUMÁRIO ============= */}
        <TabsContent value="resumo" className="mt-6 space-y-8">
          <Section kicker="Macro" title="Indicadores principais do mês">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="VGV Venda" value={formatBRL(4_511_006_818)} hint="1.411 imóveis disponíveis" icon={Coins} accentVar="--chart-1" />
              <KpiCard label="VGA Aluguel" value={formatBRL(4_108_329)} hint="200 imóveis disponíveis" icon={Home} accentVar="--chart-4" />
              <KpiCard label="VGV Lançamentos" value={formatBRL(463_143_470)} hint="18 empreendimentos · 279 unidades" icon={Building2} accentVar="--chart-2" />
              <KpiCard label="Base de clientes" value={formatNumber(9_249)} hint="9.164 PF · 85 PJ" icon={Users} accentVar="--chart-3" />
            </div>
          </Section>

          <Section kicker="Funil do mês" title="Conversão comercial — Abril/2026">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <KpiCard label="Atendimentos Venda" value={99} hint="entradas no mês" icon={Activity} accentVar="--chart-1" />
              <KpiCard label="Visitas Venda" value={2} hint="2,02% de conversão" icon={Target} accentVar="--chart-5" />
              <KpiCard label="Propostas Venda" value={0} hint="zero no período" icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Negócios Venda" value={0} hint="zero no período" icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Descartes Venda" value={20} hint="20,20% dos atendimentos" icon={AlertTriangle} accentVar="--chart-2" />
              <KpiCard label="Atendimentos Aluguel" value={40} hint="entradas no mês" icon={Activity} accentVar="--chart-4" />
              <KpiCard label="Visitas Aluguel" value={0} hint="nenhuma" icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Propostas Aluguel" value={0} hint="nenhuma" icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Negócios Aluguel" value={0} hint="nenhum" icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Descartes Aluguel" value={0} hint="—" icon={Activity} accentVar="--chart-6" />
            </div>
          </Section>

          <Section kicker="CRM" title="Saúde da base ativa">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ChartCard title="Atendimentos ativos · Vendas" hint="1.599 ativos no total">
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div className="text-center"><div className="font-display text-2xl">65</div><div className="text-[11px] text-muted-foreground">Até 15d</div></div>
                  <div className="text-center"><div className="font-display text-2xl">74</div><div className="text-[11px] text-muted-foreground">16–30d</div></div>
                  <div className="text-center"><div className="font-display text-2xl text-red-600">1.460</div><div className="text-[11px] text-muted-foreground">+31d (91,31%)</div></div>
                </div>
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie data={[{ n: "Até 15d", v: 65, c: PALETTE.green }, { n: "16–30d", v: 74, c: PALETTE.bronze }, { n: "+31d", v: 1460, c: PALETTE.red }]} dataKey="v" innerRadius={40} outerRadius={70}>
                      {[PALETTE.green, PALETTE.bronze, PALETTE.red].map((c, i) => <Cell key={i} fill={c} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Atendimentos ativos · Aluguel" hint="1.360 ativos no total">
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div className="text-center"><div className="font-display text-2xl">32</div><div className="text-[11px] text-muted-foreground">Até 15d</div></div>
                  <div className="text-center"><div className="font-display text-2xl">24</div><div className="text-[11px] text-muted-foreground">16–30d</div></div>
                  <div className="text-center"><div className="font-display text-2xl text-red-600">1.304</div><div className="text-[11px] text-muted-foreground">+31d (95,88%)</div></div>
                </div>
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie data={[{ n: "Até 15d", v: 32 }, { n: "16–30d", v: 24 }, { n: "+31d", v: 1304 }]} dataKey="v" innerRadius={40} outerRadius={70}>
                      {[PALETTE.green, PALETTE.bronze, PALETTE.red].map((c, i) => <Cell key={i} fill={c} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </Section>

          <Section kicker="Diagnóstico" title="Leitura central">
            <Card className="p-6 bg-muted/30 border-dashed">
              <p className="text-sm leading-relaxed text-foreground/90">
                A {BRAND_NAME} não sofre por falta de ativos: possui <strong>1.411 imóveis para venda</strong> com VGV de <strong>R$ 4,5 bi</strong> e ticket médio de <strong>R$ 3,2 mi</strong>. O problema é de <strong>ativação comercial</strong> sobre os ativos existentes. O CRM está inflado (mais de 90% da base ativa sem interação há 31+ dias), a temperatura dos leads não é classificada (88–97% indefinidos), o estoque está desatualizado (72% das vendas e 75% dos aluguéis há 91+ dias) e a exclusividade é praticamente inexistente (0,43% em venda, 1% em aluguel).
              </p>
              <p className="text-sm leading-relaxed text-foreground/90 mt-3">
                Prioridade imediata: <strong>governança</strong> — higienização do funil, automações de follow-up, classificação obrigatória de temperatura, rotina de atualização de estoque e meta de exclusividade.
              </p>
            </Card>
          </Section>
        </TabsContent>

        {/* ============= VENDAS ============= */}
        <TabsContent value="vendas" className="mt-6 space-y-8">
          <Section kicker="Funil mensal" title="Vendas — Abril/2026">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
              <KpiCard label="Atendimentos" value={99} icon={Activity} accentVar="--chart-1" />
              <KpiCard label="Visitas" value={2} hint="2,02%" icon={Target} accentVar="--chart-2" />
              <KpiCard label="Propostas" value={0} icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Negócios" value={0} icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Descartes" value={20} icon={AlertTriangle} accentVar="--chart-2" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ChartCard title="Distribuição semanal">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={FUNIL_VENDAS_SEMANAL}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="semana" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="atendimentos" stroke={PALETTE.gold} strokeWidth={2} />
                    <Line type="monotone" dataKey="visitas" stroke={PALETTE.green} strokeWidth={2} />
                    <Line type="monotone" dataKey="descartes" stroke={PALETTE.red} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Etapas do atendimento" hint="Concentração em Seleção dos Imóveis">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={ETAPAS_VENDAS} layout="vertical" margin={{ left: 20 }}>
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="etapa" type="category" width={isMobile ? 90 : 140} tick={{ fontSize: isMobile ? 10 : 11 }} tickFormatter={isMobile ? truncTick : undefined} />
                    <Tooltip />
                    <Bar dataKey="v" fill={PALETTE.gold} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Temperatura dos leads" hint="88,93% indefinidos">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={TEMPERATURA_VENDAS} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} label={(d) => d.name}>
                      {TEMPERATURA_VENDAS.map((d, i) => <Cell key={i} fill={d.cor} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Motivos de descarte">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={DESCARTES_VENDAS} layout="vertical" margin={{ left: 30 }}>
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="motivo" type="category" width={isMobile ? 90 : 180} tick={{ fontSize: 10 }} tickFormatter={isMobile ? truncTick : undefined} />
                    <Tooltip />
                    <Bar dataKey="v" fill={PALETTE.red} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </Section>

          <Section kicker="Atividades" title="Governança operacional">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="Sem atividade" value={formatNumber(1561)} hint="atendimentos órfãos" icon={ShieldAlert} accentVar="--chart-5" />
              <KpiCard label="Vencidas" value={31} hint="34 atividades" icon={AlertTriangle} accentVar="--chart-2" />
              <KpiCard label="A vencer" value={9} hint="12 atividades" icon={Calendar} accentVar="--chart-1" />
              <KpiCard label="Para hoje" value={1} hint="1 atividade" icon={Activity} accentVar="--chart-3" />
            </div>
          </Section>
        </TabsContent>

        {/* ============= ALUGUEL ============= */}
        <TabsContent value="aluguel" className="mt-6 space-y-8">
          <Section kicker="Funil mensal" title="Aluguel — Abril/2026">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
              <KpiCard label="Atendimentos" value={40} icon={Activity} accentVar="--chart-4" />
              <KpiCard label="Visitas" value={0} icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Propostas" value={0} icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Negócios" value={0} icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Descartes" value={0} icon={Activity} accentVar="--chart-6" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ChartCard title="Distribuição semanal de atendimentos">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={FUNIL_ALUGUEL_SEMANAL}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="semana" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="atendimentos" fill={PALETTE.blue} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Etapas do atendimento">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={ETAPAS_ALUGUEL} layout="vertical" margin={{ left: 20 }}>
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="etapa" type="category" width={isMobile ? 90 : 140} tick={{ fontSize: isMobile ? 10 : 11 }} tickFormatter={isMobile ? truncTick : undefined} />
                    <Tooltip />
                    <Bar dataKey="v" fill={PALETTE.blue} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Temperatura dos leads" hint="97,06% indefinidos">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={TEMPERATURA_ALUGUEL} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} label={(d) => d.name}>
                      {TEMPERATURA_ALUGUEL.map((d, i) => <Cell key={i} fill={d.cor} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Atividades programadas">
                <div className="grid grid-cols-2 gap-3 pt-4">
                  <KpiCard label="Sem atividade" value={formatNumber(1343)} icon={ShieldAlert} accentVar="--chart-5" size="sm" />
                  <KpiCard label="Vencidas" value={17} hint="17 atividades" icon={AlertTriangle} accentVar="--chart-2" size="sm" />
                </div>
              </ChartCard>
            </div>
          </Section>
        </TabsContent>

        {/* ============= ESTOQUE ============= */}
        <TabsContent value="estoque" className="mt-6 space-y-8">
          <Section kicker="Estoque" title="Imóveis para venda">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
              <KpiCard label="Disponíveis" value={formatNumber(1411)} icon={Building2} accentVar="--chart-1" />
              <KpiCard label="VGV" value={formatBRL(4_511_006_818)} icon={Coins} accentVar="--chart-1" />
              <KpiCard label="Ticket médio" value={formatBRL(3_197_028)} icon={Tag} accentVar="--chart-2" />
              <KpiCard label="Cadastrados (total)" value={formatNumber(3304)} icon={Briefcase} accentVar="--chart-6" />
              <KpiCard label="Com exclusividade" value={6} hint="0,43%" icon={ShieldAlert} accentVar="--chart-5" />
              <KpiCard label="Com placa" value={3} hint="0,21%" icon={MapPin} accentVar="--chart-5" />
              <KpiCard label="Com fotos" value={formatNumber(1411)} hint="100%" icon={Activity} accentVar="--chart-3" />
              <KpiCard label="Atualiz. >91d" value={formatNumber(1018)} hint="72,15% — crítico" icon={AlertTriangle} accentVar="--chart-5" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ChartCard title="Top tipos de imóveis" hint="qtd e VGV">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={ESTOQUE_VENDA_TIPOS}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="tipo" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any, n) => n === "valor" ? formatBRL(v) : formatNumber(v)} />
                    <Legend />
                    <Bar dataKey="qtd" fill={PALETTE.gold} name="Qtd" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Top bairros">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={ESTOQUE_VENDA_BAIRROS} layout="vertical" margin={{ left: 30 }}>
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="bairro" type="category" width={isMobile ? 90 : 170} tick={{ fontSize: 10 }} tickFormatter={isMobile ? truncTick : undefined} />
                    <Tooltip formatter={(v: any) => formatNumber(v)} />
                    <Bar dataKey="qtd" fill={PALETTE.bronze} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Atualização do estoque">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={ATUALIZACAO_VENDA} dataKey="v" nameKey="faixa" innerRadius={50} outerRadius={90} label={(d) => d.faixa}>
                      {ATUALIZACAO_VENDA.map((d, i) => <Cell key={i} fill={d.cor} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Qualidade do cadastro">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={CADASTRO_VENDA}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="faixa" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="v" radius={[4, 4, 0, 0]}>
                      {CADASTRO_VENDA.map((d, i) => <Cell key={i} fill={d.cor} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Top captadores · Venda">
                <div className="space-y-2">
                  {CAPTADORES_VENDA.map((c) => (
                    <div key={c.nome} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0">
                      <span className="text-sm text-foreground">{c.nome}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground tabular-nums">{c.qtd} imóveis</span>
                        <span className="text-sm font-medium tabular-nums">{formatBRL(c.valor)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </ChartCard>
            </div>
          </Section>

          <Section kicker="Estoque" title="Imóveis para aluguel">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
              <KpiCard label="Disponíveis" value={200} icon={Home} accentVar="--chart-4" />
              <KpiCard label="VGA" value={formatBRL(4_108_329)} icon={Coins} accentVar="--chart-4" />
              <KpiCard label="Ticket médio" value={formatBRL(20_541)} icon={Tag} accentVar="--chart-2" />
              <KpiCard label="Atualiz. >91d" value={151} hint="75,50% — crítico" icon={AlertTriangle} accentVar="--chart-5" />
            </div>
            <ChartCard title="Atualização do estoque · Aluguel">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={ATUALIZACAO_ALUGUEL} dataKey="v" nameKey="faixa" innerRadius={50} outerRadius={90} label={(d) => d.faixa}>
                    {ATUALIZACAO_ALUGUEL.map((d, i) => <Cell key={i} fill={d.cor} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>
          </Section>
        </TabsContent>

        {/* ============= LANÇAMENTOS ============= */}
        <TabsContent value="lancamentos" className="mt-6 space-y-8">
          <Section kicker="Lançamentos" title="Empreendimentos disponíveis">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
              <KpiCard label="Empreendimentos" value={18} hint="16 verticais · 2 horizontais" icon={Building2} accentVar="--chart-1" />
              <KpiCard label="Unidades" value={279} icon={Home} accentVar="--chart-2" />
              <KpiCard label="VGV" value={formatBRL(463_143_470)} icon={Coins} accentVar="--chart-1" />
              <KpiCard label="Ticket médio" value={formatBRL(1_660_012)} icon={Tag} accentVar="--chart-2" />
              <KpiCard label="Com exclusividade" value={0} icon={ShieldAlert} accentVar="--chart-5" />
              <KpiCard label="Com fotos" value={18} hint="100%" icon={Activity} accentVar="--chart-3" />
              <KpiCard label="Atualiz. >91d" value={17} hint="94,44% — crítico" icon={AlertTriangle} accentVar="--chart-5" />
              <KpiCard label="Cidades" value={3} hint="BH · Nova Lima · Brumadinho" icon={MapPin} accentVar="--chart-6" />
            </div>
            <ChartCard title="Tipos de imóveis em lançamentos">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={[
                  { tipo: "Apartamento", qtd: 231, valor: 356_116_357 },
                  { tipo: "Área privativa", qtd: 25, valor: 49_635_985 },
                  { tipo: "Cobertura", qtd: 15, valor: 41_376_737 },
                  { tipo: "Lote em condomínio", qtd: 5, valor: 5_952_500 },
                  { tipo: "Apartamento Duplex", qtd: 2, valor: 3_311_889 },
                ]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="tipo" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="qtd" fill={PALETTE.gold} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </Section>
        </TabsContent>

        {/* ============= CLIENTES ============= */}
        <TabsContent value="clientes" className="mt-6 space-y-8">
          <Section kicker="Base" title="Clientes cadastrados">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
              <KpiCard label="Total" value={formatNumber(9_249)} icon={Users} accentVar="--chart-1" />
              <KpiCard label="Pessoas" value={formatNumber(9_164)} icon={Users} accentVar="--chart-3" />
              <KpiCard label="Empresas" value={85} icon={Briefcase} accentVar="--chart-2" />
              <KpiCard label="Leads" value={formatNumber(3_396)} icon={Target} accentVar="--chart-4" />
              <KpiCard label="Sem renda" value={formatNumber(9_164)} hint="100% das pessoas" icon={AlertTriangle} accentVar="--chart-5" />
              <KpiCard label="Sem profissão" value={formatNumber(9_155)} hint="98,98%" icon={AlertTriangle} accentVar="--chart-5" />
              <KpiCard label="Sem estado civil" value={formatNumber(8_892)} hint="cadastro raso" icon={AlertTriangle} accentVar="--chart-2" />
              <KpiCard label="Sem classificação" value={formatNumber(9_243)} hint="99,94%" icon={AlertTriangle} accentVar="--chart-5" />
            </div>
            <ChartCard title="Tipos de relacionamento">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={RELACIONAMENTOS} layout="vertical" margin={{ left: 30 }}>
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="rel" type="category" width={isMobile ? 90 : 120} tick={{ fontSize: isMobile ? 10 : 11 }} tickFormatter={isMobile ? truncTick : undefined} />
                  <Tooltip />
                  <Bar dataKey="v" fill={PALETTE.gold} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </Section>
        </TabsContent>

        {/* ============= CAPTAÇÃO ============= */}
        <TabsContent value="captacao" className="mt-6 space-y-8">
          <Section kicker="Captação 2026" title="Vendas — acumulado do ano">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
              <KpiCard label="Imóveis captados" value={383} icon={Building2} accentVar="--chart-1" />
              <KpiCard label="VGV captado" value={formatBRL(1_068_755_042)} icon={Coins} accentVar="--chart-1" />
              <KpiCard label="Pico (março)" value={153} icon={TrendingUp} accentVar="--chart-3" />
              <KpiCard label="Abril" value={124} hint="queda vs. março" icon={Activity} accentVar="--chart-2" />
              <KpiCard label="Cancelamentos" value={27} hint="acumulado 2026" icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Valor cancelado" value={formatBRL(68_978_000)} icon={AlertTriangle} accentVar="--chart-5" />
              <KpiCard label="Com exclusividade" value={1} hint="apenas 1 em 383" icon={ShieldAlert} accentVar="--chart-5" />
              <KpiCard label="Sem atendimento" value={73} hint="100% sem origem" icon={AlertTriangle} accentVar="--chart-2" />
            </div>
          </Section>
          <Section kicker="Captação 2026" title="Aluguel — acumulado do ano">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <KpiCard label="Imóveis captados" value={73} icon={Home} accentVar="--chart-4" />
              <KpiCard label="VGA captado" value={formatBRL(1_391_509)} icon={Coins} accentVar="--chart-4" />
              <KpiCard label="Abril" value={13} hint="queda vs. março" icon={Activity} accentVar="--chart-2" />
              <KpiCard label="Cancelamentos" value={13} icon={TrendingDown} accentVar="--chart-5" />
              <KpiCard label="Com exclusividade" value={0} icon={ShieldAlert} accentVar="--chart-5" />
              <KpiCard label="Vago/disponível" value={54} hint="71,05%" icon={Home} accentVar="--chart-3" />
              <KpiCard label="Alugado" value={5} hint="6,58%" icon={Activity} accentVar="--chart-3" />
              <KpiCard label="Desativado" value={13} hint="17,11%" icon={AlertTriangle} accentVar="--chart-2" />
            </div>
          </Section>
        </TabsContent>

        {/* ============= RISCOS ============= */}
        <TabsContent value="riscos" className="mt-6 space-y-8">
          <Section kicker="Painel de riscos" title="Pontos críticos identificados">
            <div className="space-y-2">
              {RISCOS.map((r) => {
                const Icon = r.icon;
                return (
                  <Card key={r.area + r.obs} className="p-4 flex items-center gap-4">
                    <div className="w-9 h-9 rounded-full flex items-center justify-center bg-muted/50 shrink-0">
                      <Icon className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-display text-sm text-foreground">{r.area}</span>
                        <Sev level={r.sev} />
                      </div>
                      <p className="text-sm text-muted-foreground">{r.obs}</p>
                    </div>
                  </Card>
                );
              })}
            </div>
          </Section>

          <Section kicker="Próximos passos" title="Recomendações prioritárias">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[
                { t: "Higienização do funil", d: "Régua automática para descartar atendimentos sem interação há 60+ dias e reativar entre 31–60 dias." },
                { t: "Classificação obrigatória de temperatura", d: "Forçar atribuição de quente/morno/frio em até 48h da entrada do lead." },
                { t: "Atualização quinzenal de estoque", d: "Bloquear publicação de imóveis com 90+ dias sem atualização de preço/disponibilidade." },
                { t: "Meta de exclusividade", d: "Subir de 0,43% para 15% em 90 dias, com bônus para captadores que captam exclusivos." },
                { t: "Enriquecimento progressivo", d: "Solicitar renda, profissão e interesse durante o atendimento. Sem renda = sem proposta." },
                { t: "Lançamentos com gestão dedicada", d: "Atualizar tabela, materiais e disponibilidade de cada empreendimento a cada 15 dias." },
              ].map((rec) => (
                <Card key={rec.t} className="p-5">
                  <h4 className="font-display text-base mb-1">{rec.t}</h4>
                  <p className="text-sm text-muted-foreground">{rec.d}</p>
                </Card>
              ))}
            </div>
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
