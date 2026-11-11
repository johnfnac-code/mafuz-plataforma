import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Mail, Phone, Search, Users2, BadgeCheck, MapPin } from "lucide-react";
import { WHITE_STONE_BROKERS_TEAM, SALES_CAPTURERS, RENT_CAPTURERS } from "@/integrations/imoview/reportDataset";
import { formatNumber, formatBRL } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { RankingTable } from "./shared/RankingTable";
import { ExportButton } from "./shared/ExportButton";
import { BRAND_NAME } from "@/lib/brand";

export default function ImoviewBrokers() {
  const [q, setQ] = useState("");
  const team = WHITE_STONE_BROKERS_TEAM;

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return team;
    return team.filter((u) =>
      u.nome.toLowerCase().includes(s) ||
      u.email.toLowerCase().includes(s) ||
      (u.telefone ?? "").toLowerCase().includes(s)
    );
  }, [q, team]);

  const ativos = team.filter((u) => !/desativ/i.test(u.situacao)).length;
  const comCreci = team.filter((u) => !!u.creci).length;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-display text-xl">Corretores · {BRAND_NAME}</h3>
          <p className="text-sm text-muted-foreground">Equipe oficial integrada — base canônica para distribuição inteligente</p>
        </div>
        <ExportButton filenamePrefix="imoview-corretores" getRows={() => filtered as any} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total" value={formatNumber(team.length)} icon={Users2} accentVar="--chart-1" size="lg" />
        <KpiCard label="Ativos" value={formatNumber(ativos)} icon={BadgeCheck} accentVar="--chart-2" size="lg" />
        <KpiCard label="Com CRECI" value={formatNumber(comCreci)} icon={BadgeCheck} accentVar="--chart-3" size="lg" />
        <KpiCard label="Cobertura" value="BH · Nova Lima · Lagoa Santa" icon={MapPin} accentVar="--chart-4" size="lg" />
      </div>

      <Card className="p-4 space-y-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, e-mail ou telefone…" className="pl-9" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((u) => (
            <div key={u.codigo} className="rounded-xl border border-border/50 bg-card p-4 hover:border-primary/30 transition-colors">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#a8a49c]/30 to-[#a8a49c]/5 flex items-center justify-center text-sm font-semibold">
                  {u.nome.charAt(0)}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{u.nome}</p>
                  <p className="text-[11px] text-muted-foreground">{u.cargo} · {u.area}</p>
                </div>
              </div>
              <div className="space-y-1 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5"><Mail className="w-3 h-3 shrink-0" /><span className="truncate">{u.email}</span></div>
                <div className="flex items-center gap-1.5"><Phone className="w-3 h-3 shrink-0" /><span className="tabular-nums">{u.telefone}</span></div>
              </div>
              <div className="flex items-center gap-2 mt-3">
                <Badge variant={/desativ/i.test(u.situacao) ? "secondary" : "default"} className="text-[10px]">
                  {u.situacao}
                </Badge>
                {u.creci && <Badge variant="outline" className="text-[10px]">CRECI {u.creci}</Badge>}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Top captadores · Venda</h4>
          <RankingTable
            rows={SALES_CAPTURERS as any}
            columns={[
              { key: "nome", header: "Captador" },
              { key: "volume", header: "Imóveis", align: "right", render: (r: any) => formatNumber(r.volume) },
              { key: "valor", header: "VGV", align: "right", render: (r: any) => formatBRL(r.valor) },
            ]}
            pageSize={10}
          />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Top captadores · Aluguel</h4>
          <RankingTable
            rows={RENT_CAPTURERS as any}
            columns={[
              { key: "nome", header: "Captador" },
              { key: "volume", header: "Imóveis", align: "right", render: (r: any) => formatNumber(r.volume) },
              { key: "valor", header: "VGA", align: "right", render: (r: any) => formatBRL(r.valor) },
            ]}
            pageSize={10}
          />
        </Card>
      </div>
    </div>
  );
}
