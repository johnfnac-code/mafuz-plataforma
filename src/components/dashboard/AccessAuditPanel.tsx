import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Eye, MapPin, Building2, TrendingUp, Trophy, Layers } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
} from "recharts";
import {
  fetchGlobalPropertyRanking, fetchGeoRanking, fetchAccessEvolution,
  type RankedProperty, type GeoRank, type EvolutionPoint,
} from "@/lib/accessAudit";

const WINDOWS = [
  { label: "30 dias", days: 30 },
  { label: "90 dias", days: 90 },
] as const;

const fmtDay = (d: string) => {
  const [, m, day] = d.split("-");
  return `${day}/${m}`;
};

const GeoRankList = ({ title, icon: Icon, rows }: { title: string; icon: React.ElementType; rows: GeoRank[] }) => {
  const max = Math.max(1, ...rows.map((r) => r.access_count));
  return (
    <div className="p-5 rounded-2xl border border-border/40 bg-card/80">
      <h3 className="font-display text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
        <Icon className="w-4 h-4 text-primary" /> {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">Sem dados no período.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.geo_key}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-foreground truncate">{r.geo_label}</span>
                <span className="text-muted-foreground tabular-nums">{r.access_count}</span>
              </div>
              <div className="h-1.5 rounded-full bg-secondary/50 overflow-hidden">
                <div className="h-full rounded-full bg-primary/70" style={{ width: `${(r.access_count / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const AccessAuditPanel = () => {
  const [days, setDays] = useState<number>(30);
  const [loading, setLoading] = useState(true);
  const [evolution, setEvolution] = useState<EvolutionPoint[]>([]);
  const [topProps, setTopProps] = useState<RankedProperty[]>([]);
  const [regions, setRegions] = useState<GeoRank[]>([]);
  const [neighborhoods, setNeighborhoods] = useState<GeoRank[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchAccessEvolution(days),
      fetchGlobalPropertyRanking(10),
      fetchGeoRanking("region", days, 8),
      fetchGeoRanking("neighborhood", days, 8),
    ]).then(([evo, props, reg, nbhd]) => {
      if (!active) return;
      setEvolution(evo);
      setTopProps(props);
      setRegions(reg);
      setNeighborhoods(nbhd);
      setLoading(false);
    });
    return () => { active = false; };
  }, [days]);

  const totalAccesses = evolution.reduce((s, p) => s + p.access_count, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-primary" />
          <h2 className="font-display text-lg font-semibold text-foreground">Auditoria de Acessos</h2>
        </div>
        <div className="flex gap-1 p-1 rounded-full border border-border/40 bg-card/60">
          {WINDOWS.map((w) => (
            <button
              key={w.days}
              onClick={() => setDays(w.days)}
              className={`px-3 py-1 rounded-full text-xs transition-colors ${
                days === w.days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* Evolução temporal */}
      <div className="p-5 rounded-2xl border border-border/40 bg-card/80">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-sm font-semibold text-foreground flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-primary" /> Evolução dos acessos
          </h3>
          <span className="text-xs text-muted-foreground tabular-nums">
            {totalAccesses.toLocaleString("pt-BR")} acessos no período
          </span>
        </div>
        {loading ? (
          <div className="h-56 rounded-xl bg-secondary/30 animate-pulse" />
        ) : evolution.length === 0 ? (
          <p className="text-xs text-muted-foreground py-16 text-center">Ainda não há acessos registrados neste período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={224}>
            <AreaChart data={evolution} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="accGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} vertical={false} />
              <XAxis dataKey="day" tickFormatter={fmtDay} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} width={36} />
              <Tooltip
                contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                labelFormatter={(d) => fmtDay(String(d))}
                formatter={(v: number) => [v, "Acessos"]}
              />
              <Area type="monotone" dataKey="access_count" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#accGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Rankings de região e bairro */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <GeoRankList title="Regiões mais acessadas" icon={Layers} rows={regions} />
        <GeoRankList title="Bairros mais acessados" icon={MapPin} rows={neighborhoods} />
      </div>

      {/* Ranking global de imóveis */}
      <div className="p-5 rounded-2xl border border-border/40 bg-card/80">
        <h3 className="font-display text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
          <Trophy className="w-4 h-4 text-primary" /> Imóveis mais acessados
        </h3>
        {loading ? (
          <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 rounded-xl bg-secondary/30 animate-pulse" />)}</div>
        ) : topProps.length === 0 ? (
          <p className="text-xs text-muted-foreground">Sem acessos registrados ainda.</p>
        ) : (
          <div className="divide-y divide-border/30">
            {topProps.map((p, i) => (
              <motion.div key={p.property_id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}>
                <Link to={`/imovel/${p.property_id}`} className="flex items-center gap-3 py-2.5 group">
                  <span className="w-6 text-center font-display font-bold text-sm text-primary/80 tabular-nums">{i + 1}</span>
                  <Building2 className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate group-hover:text-primary transition-colors">{p.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{p.neighborhood}{p.city ? `, ${p.city}` : ""}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-semibold text-foreground tabular-nums">{p.access_count}</p>
                    <p className="text-[10px] text-muted-foreground">{p.distinct_users ?? 0} usuários</p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AccessAuditPanel;
