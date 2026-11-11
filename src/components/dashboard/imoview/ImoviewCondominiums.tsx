import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Building2, MapPin, Layers, Image as ImageIcon } from "lucide-react";
import { useImoviewCondominiosAll } from "@/integrations/imoview/hooks";
import { formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { ExportButton } from "./shared/ExportButton";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid } from "recharts";
import { EmptyState } from "./shared/EmptyState";
import { ImoviewLoadingSkeleton } from "./shared/ImoviewLoadingSkeleton";
import { useIsMobile } from "@/hooks/use-mobile";

// Trunca rótulos longos do eixo Y de categorias (usado só no mobile)
const truncTick = (v: unknown) => (typeof v === "string" && v.length > 12 ? v.slice(0, 11) + "…" : String(v ?? ""));

const PALETTE = ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "hsl(var(--chart-4))", "hsl(var(--chart-5))", "hsl(var(--chart-6))"];

export default function ImoviewCondominiums() {
  // Eixos Y de categoria comem metade do card no mobile — largura reduzida + rótulos truncados
  const isMobile = useIsMobile();
  const { data, isLoading, error } = useImoviewCondominiosAll();
  const lista: any[] = data?.lista ?? [];

  const stats = useMemo(() => {
    const verticais = lista.filter((c) => /vertical/i.test(c.tipo ?? "")).length;
    const horizontais = lista.filter((c) => /horizontal/i.test(c.tipo ?? "")).length;
    const comFotos = lista.filter((c) => Array.isArray(c.fotos) ? c.fotos.length > 0 : !!c.foto).length;
    const semRegiao = lista.filter((c) => !c.regiao && !c.bairro).length;

    const porCidade = new Map<string, number>();
    lista.forEach((c) => { const k = c.cidade ?? "—"; porCidade.set(k, (porCidade.get(k) ?? 0) + 1); });
    const topCidades = [...porCidade.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 10);

    const porBairro = new Map<string, number>();
    lista.forEach((c) => { const k = c.bairro ?? "—"; porBairro.set(k, (porBairro.get(k) ?? 0) + 1); });
    const topBairros = [...porBairro.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 10);

    return { verticais, horizontais, comFotos, semRegiao, topCidades, topBairros };
  }, [lista]);

  if (isLoading) return <ImoviewLoadingSkeleton kpis={4} charts={3} table={false} />;
  if (error) return <EmptyState title="Não foi possível carregar condomínios" description={String(error)} />;
  if (!lista.length) return <EmptyState title="Nenhum condomínio encontrado" description="A base não retornou registros." />;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display text-xl">Condomínios</h3>
          <p className="text-sm text-muted-foreground">{formatNumber(lista.length)} condomínios cadastrados</p>
        </div>
        <ExportButton
          filenamePrefix="imoview-condominios"
          getRows={() => lista.map((c) => ({
            codigo: c.codigo, nome: c.nome, tipo: c.tipo, cidade: c.cidade, bairro: c.bairro, regiao: c.regiao,
          }))}
          getJson={() => lista}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total" value={formatNumber(lista.length)} icon={Building2} accentVar="--chart-1" />
        <KpiCard label="Verticais" value={formatNumber(stats.verticais)} icon={Layers} accentVar="--chart-2" />
        <KpiCard label="Horizontais" value={formatNumber(stats.horizontais)} icon={Layers} accentVar="--chart-3" />
        <KpiCard label="Sem região" value={formatNumber(stats.semRegiao)} hint="precisa classificação" icon={MapPin} accentVar="--chart-5" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-base mb-3">Top 10 cidades</h4>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={stats.topCidades} layout="vertical" margin={{ left: 30 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis dataKey="name" type="category" width={isMobile ? 90 : 140} tick={{ fontSize: isMobile ? 10 : 11 }} tickFormatter={isMobile ? truncTick : undefined} />
              <Tooltip />
              <Bar dataKey="value" fill="hsl(var(--chart-1))" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-base mb-3">Top 10 bairros / regiões</h4>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={stats.topBairros} layout="vertical" margin={{ left: 30 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis dataKey="name" type="category" width={isMobile ? 90 : 140} tick={{ fontSize: 10 }} tickFormatter={isMobile ? truncTick : undefined} />
              <Tooltip />
              <Bar dataKey="value" fill="hsl(var(--chart-2))" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card className="p-5 lg:col-span-2">
          <h4 className="font-display text-base mb-3">Distribuição por tipo</h4>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={[{ name: "Verticais", value: stats.verticais }, { name: "Horizontais", value: stats.horizontais }]} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} label={(d) => `${d.name}: ${d.value}`}>
                <Cell fill={PALETTE[0]} />
                <Cell fill={PALETTE[2]} />
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  );
}
