import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Footprints, Bus, Car, Bike, GraduationCap, ShieldCheck, Home, Users,
  Leaf, DollarSign, BarChart3, Sun, Eye, Volume2, TrendingUp, Rocket, Gem, Loader2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

// ---------------------------------------------------------------------------
// Painel MFI do imóvel para o dashboard (tela de imóveis → side-panel).
// Lê os DADOS REAIS de property_wsi_scores.details (engine calculate-wsi v7.1) e
// renderiza o "MFI FINAL" + os 16 indicadores em medidores circulares, no mesmo
// estilo visual da tela pública de detalhes (RegionAnalysis). Sem mock: quando o
// imóvel ainda não tem MFI calculado, mostra um estado vazio.
// ---------------------------------------------------------------------------

interface Props {
  propertyId: string;
}

type Kind = "score" | "idh" | "class" | "yield";

interface IndicatorMeta {
  key: string;
  label: string;
  icon: React.ElementType;
  kind: Kind;
}

// Chaves casam com o schema emitido por calculate-wsi (details.indicators.*).
const INDICATORS: IndicatorMeta[] = [
  { key: "walk_score",            label: "Walk Score",           icon: Footprints,    kind: "score" },
  { key: "public_transport",      label: "Transporte Público",   icon: Bus,           kind: "score" },
  { key: "traffic_mobility",      label: "Tráfego & Mobilidade", icon: Car,           kind: "score" },
  { key: "bike_score",            label: "Bike Score",           icon: Bike,          kind: "score" },
  { key: "idh",                   label: "IDH do Bairro",        icon: GraduationCap, kind: "idh" },
  { key: "seguranca",             label: "Segurança",            icon: ShieldCheck,   kind: "score" },
  { key: "score_bairro",          label: "Score Bairro",         icon: Home,          kind: "score" },
  { key: "perfil_socioeconomico", label: "Classe Social",        icon: Users,         kind: "class" },
  { key: "area_verde",            label: "Área Verde",           icon: Leaf,          kind: "score" },
  { key: "price_positioning",     label: "Price Positioning",    icon: DollarSign,    kind: "score" },
  { key: "scarcity",              label: "Scarcity Index",       icon: BarChart3,     kind: "score" },
  { key: "solar_comfort",         label: "Solar & Comfort",      icon: Sun,           kind: "score" },
  { key: "privacy_view",          label: "Privacy & View",       icon: Eye,           kind: "score" },
  { key: "street_noise",          label: "Street & Noise",       icon: Volume2,       kind: "score" },
  { key: "rental_yield",          label: "Rental Yield",         icon: TrendingUp,    kind: "yield" },
  { key: "investment_momentum",   label: "Inv. Momentum",        icon: Rocket,        kind: "score" },
];

const CLASS_FILL: Record<string, number> = { "A+": 96, A: 88, "B+": 78, B: 68, C: 55 };

const classificationFor = (wsi: number) =>
  wsi >= 95 ? "RARO" : wsi >= 85 ? "DIAMANTE" : wsi >= 70 ? "OURO" : wsi >= 55 ? "PRATA" : "EM CURADORIA";

const TIER_STYLE: Record<string, string> = {
  RARO: "bg-violet-500/15 text-violet-400 border-violet-500/40",
  DIAMANTE: "bg-amber-400/15 text-amber-500 border-amber-400/40",
  OURO: "bg-amber-500/15 text-amber-600 border-amber-500/40",
  PRATA: "bg-slate-400/15 text-slate-400 border-slate-400/40",
  "EM CURADORIA": "bg-red-500/15 text-red-500 border-red-500/40",
};

const ringColor = (score: number) =>
  score >= 90 ? "#2ecc8f" : score >= 70 ? "#c9a24b" : "#f5942b";

interface IndState { fill: number; display: string }

// Extrai o preenchimento do anel (0–100) e o texto central a partir do nó real.
// Retorna null quando o indicador não tem valor utilizável (não renderiza).
const stateFromNode = (meta: IndicatorMeta, node: any): IndState | null => {
  if (!node) return null;
  switch (meta.kind) {
    case "idh": {
      const v = node.value;
      if (typeof v !== "number") return null;
      return { fill: Math.round(v * 100), display: v.toFixed(3) };
    }
    case "class": {
      const c = node.classe;
      if (!c) return null;
      return { fill: CLASS_FILL[c] ?? 60, display: String(c) };
    }
    case "yield": {
      const pct = node.yield_pct;
      const sc = typeof node.score === "number" ? node.score : null;
      if (typeof pct !== "number" && sc === null) return null;
      const display = typeof pct === "number" ? `${pct}% a.a` : `${sc}`;
      return { fill: sc ?? Math.min(100, Math.round((pct ?? 0) * 12)), display };
    }
    default: {
      const s = node.score;
      if (typeof s !== "number") return null;
      const score = Math.max(0, Math.min(100, Math.round(s)));
      return { fill: score, display: String(score) };
    }
  }
};

const Gauge = ({ meta, state, delay }: { meta: IndicatorMeta; state: IndState; delay: number }) => {
  const R = 42;
  const CIRC = 2 * Math.PI * R;
  const pct = Math.max(0, Math.min(100, state.fill));
  const dash = (pct / 100) * CIRC;
  const color = ringColor(state.fill);
  const Icon = meta.icon;
  const long = state.display.length > 4;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-center gap-2"
    >
      <div className="relative w-[72px] h-[72px]">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="hsl(var(--border))" strokeWidth="6" opacity={0.5} />
          <motion.circle
            cx="50" cy="50" r={R} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
            strokeDasharray={CIRC}
            initial={{ strokeDashoffset: CIRC }}
            animate={{ strokeDashoffset: CIRC - dash }}
            transition={{ delay: delay + 0.1, duration: 0.9, ease: "easeOut" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <Icon className="w-3 h-3" strokeWidth={1.6} style={{ color }} />
          <span
            className={`font-display font-semibold tabular-nums leading-none ${long ? "text-[11px]" : "text-base"}`}
            style={{ color }}
          >
            {state.display}
          </span>
        </div>
      </div>
      <span className="text-[10px] text-center leading-tight text-muted-foreground max-w-[72px]">
        {meta.label}
      </span>
    </motion.div>
  );
};

const PropertyWSIPanel = ({ propertyId }: Props) => {
  const [loading, setLoading] = useState(true);
  const [overall, setOverall] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const { data } = await supabase
        .from("property_wsi_scores")
        .select("overall_score, details")
        .eq("property_id", propertyId)
        .maybeSingle();
      if (cancelled) return;
      setOverall(typeof data?.overall_score === "number" ? data.overall_score : null);
      setDetails((data?.details as Record<string, any>) ?? null);
      setLoading(false);
    };
    load();
    return () => { cancelled = true; };
  }, [propertyId]);

  if (loading) {
    return (
      <div className="p-4 rounded-xl border border-border/40 bg-card flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Carregando MFI…
      </div>
    );
  }

  const gauges = INDICATORS
    .map((meta) => ({ meta, state: stateFromNode(meta, details?.indicators?.[meta.key]) }))
    .filter((g): g is { meta: IndicatorMeta; state: IndState } => g.state !== null);

  // Sem MFI calculado (ou sem os indicadores v7.1) → estado vazio honesto.
  if (overall === null && gauges.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-dashed border-border/50 bg-card/60 text-center">
        <Gem className="w-6 h-6 mx-auto text-muted-foreground/40 mb-2" strokeWidth={1.6} />
        <p className="text-sm text-foreground/80">MFI ainda não calculado</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Gere o diagnóstico na aba MFI Score para ver os indicadores.
        </p>
      </div>
    );
  }

  const wsiFinal = overall ?? 0;
  const tier = (details?.classification as string) || classificationFor(wsiFinal);
  const laudo = details?.laudo as string | undefined;
  const sources = Array.isArray(details?.sources) ? (details!.sources as string[]) : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Gem className="w-4 h-4 text-amber-500" strokeWidth={1.6} />
        <h4 className="font-display text-sm font-semibold text-foreground">Mafuz Index</h4>
      </div>

      {/* Banner MFI FINAL + tier */}
      <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-border/60 bg-card/60">
        <span className="font-display text-base font-semibold tracking-[0.1em] text-foreground tabular-nums">
          {overall !== null ? `MFI ${wsiFinal}/100` : "MFI —"}
        </span>
        <span className={`ml-auto text-[10px] font-semibold uppercase tracking-[0.16em] px-2.5 py-1 rounded-md border ${TIER_STYLE[tier] || ""}`}>
          {tier}
        </span>
      </div>

      {/* Medidores dos indicadores */}
      {gauges.length > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-2 gap-y-5">
          {gauges.map(({ meta, state }, i) => (
            <Gauge key={meta.key} meta={meta} state={state} delay={i * 0.03} />
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Indicadores detalhados indisponíveis nesta análise.
        </p>
      )}

      {/* Laudo executivo + fontes (quando houver) */}
      {laudo && (
        <div className="p-3 rounded-xl border border-primary/20 bg-gradient-to-br from-primary/[0.04] to-transparent">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Laudo executivo</p>
          <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-line">{laudo}</p>
          {sources.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {sources.slice(0, 6).map((src, i) => (
                <a key={i} href={src} target="_blank" rel="noopener noreferrer"
                  className="text-[10px] px-2 py-0.5 rounded-none bg-secondary text-muted-foreground hover:text-primary truncate max-w-[140px]">
                  {(() => { try { return new URL(src).hostname.replace("www.", ""); } catch { return "fonte"; } })()}
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="text-[9px] tracking-[0.16em] uppercase text-muted-foreground/60">
        Mafuz Index v7.1 · 16 indicadores
      </p>
    </div>
  );
};

export default PropertyWSIPanel;
