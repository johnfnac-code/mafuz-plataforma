import { motion } from "framer-motion";
import { TrendingUp, ArrowUpRight } from "lucide-react";
import { PropertyProposal } from "@/data/properties";
import {
  buildPriceHistory24m,
  getNeighborhoodMarket,
  MARKET_LAST_UPDATED,
  MARKET_SOURCE,
} from "@/data/neighborhoodMarket";

interface NeighborhoodScoresProps {
  propertyId: string;
  location: string;
  proposals?: PropertyProposal[];
}

const NeighborhoodScores = ({ propertyId, location, proposals }: NeighborhoodScoresProps) => {
  const market = getNeighborhoodMarket(location);
  const priceHistory = buildPriceHistory24m(market.avgPriceM2, market.appreciation24m);

  const maxPrice = Math.max(...priceHistory.map((p) => p.price));
  const minPrice = Math.min(...priceHistory.map((p) => p.price));

  // Build smooth area path
  const w = 100;
  const h = 36;
  const points = priceHistory.map((p, i) => {
    const x = (i / (priceHistory.length - 1)) * w;
    const y = h - ((p.price - minPrice) / (maxPrice - minPrice || 1)) * h;
    return [x, y] as const;
  });
  const linePath = points.map(([x, y], i) => (i === 0 ? `M${x},${y}` : `L${x},${y}`)).join(" ");
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;

  return (
    <div className="space-y-10">
      {/* Market Analysis */}
      <div>
        <div className="flex items-baseline justify-between mb-5">
          <h3 className="font-display text-lg font-semibold text-foreground tracking-tight">Mercado Imobiliário</h3>
          <span className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground/80">Últimos 24 meses</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Appreciation card with sparkline */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-3 p-6 rounded-2xl bg-gradient-to-br from-card via-card to-secondary/30 border border-border/50"
          >
            <div className="flex items-start justify-between mb-5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground/80 mb-1.5">Valorização</p>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-3xl font-semibold text-foreground tabular-nums">+{market.appreciation24m.toFixed(1)}%</span>
                  <ArrowUpRight className="w-4 h-4 text-emerald-600" strokeWidth={1.5} />
                </div>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-none bg-emerald-500/10 border border-emerald-500/20">
                <TrendingUp className="w-3 h-3 text-emerald-600" strokeWidth={1.8} />
                <span className="text-[10px] font-medium text-emerald-700 uppercase tracking-wider">Em alta</span>
              </div>
            </div>

            <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-20" preserveAspectRatio="none">
              <defs>
                <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0" />
                </linearGradient>
              </defs>
              <motion.path
                d={areaPath}
                fill="url(#areaGrad)"
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.8, delay: 0.3 }}
              />
              <motion.path
                d={linePath}
                fill="none"
                stroke="hsl(var(--primary))"
                strokeWidth="0.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 1.2, ease: "easeOut" }}
              />
              {points.map(([x, y], i) => (
                <motion.circle
                  key={i}
                  cx={x}
                  cy={y}
                  r="0.7"
                  fill="hsl(var(--primary))"
                  initial={{ scale: 0 }}
                  whileInView={{ scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.3, delay: 0.6 + i * 0.05 }}
                />
              ))}
            </svg>
            <div className="flex justify-between mt-2 text-[9px] uppercase tracking-wider text-muted-foreground/60">
              <span>{priceHistory[0].month}</span>
              <span>{priceHistory[priceHistory.length - 1].month}</span>
            </div>
          </motion.div>

          {/* Price/m² card */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-2 p-6 rounded-2xl bg-card border border-border/50 flex flex-col justify-between"
          >
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground/80 mb-1.5">Preço médio / m²</p>
              <span className="font-display text-3xl font-semibold text-foreground tabular-nums block leading-none">
                R$ {market.avgPriceM2.toLocaleString("pt-BR")}
              </span>
            </div>
            <div className="mt-5 pt-4 border-t border-border/50">
              <div className="flex justify-between items-baseline">
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground/70">Mín</p>
                  <p className="text-sm font-medium text-foreground tabular-nums">R$ {market.priceMinM2.toLocaleString("pt-BR")}</p>
                </div>
                <div className="h-6 w-px bg-border/50" />
                <div className="text-right">
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground/70">Máx</p>
                  <p className="text-sm font-medium text-foreground tabular-nums">R$ {market.priceMaxM2.toLocaleString("pt-BR")}</p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
        <p className="mt-3 text-[10px] tracking-[0.18em] uppercase text-muted-foreground/60">
          Fonte: {MARKET_SOURCE} · Atualizado {MARKET_LAST_UPDATED}
        </p>
      </div>
    </div>
  );
};

export default NeighborhoodScores;
