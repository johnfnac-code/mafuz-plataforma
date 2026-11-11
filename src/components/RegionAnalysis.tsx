import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Footprints, Bus, Car, Bike, GraduationCap, ShieldCheck, Home, Users,
  Leaf, DollarSign, BarChart3, Sun, Eye, Volume2, TrendingUp, Rocket, Gem,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface RegionAnalysisProps {
  propertyId: string;
}

// ---------------------------------------------------------------------------
// MFI v7.1 — painel "Análise da Região" (16 indicadores em medidores circulares).
//
// Duas fontes, nesta ordem:
//  1. REAL — property_wsi_scores.details.indicators, produzido pela edge function
//     calculate-wsi (OpenAI + web_search + visão das fotos). É o que manda quando
//     o imóvel já foi analisado.
//  2. CURADO — fallback determinístico (seed pelo id) para imóveis que ainda não
//     passaram pela engine: o catálogo estático da vitrine e os ~2,7k listings
//     vindos do sync Imoview. O rodapé identifica qual das duas está na tela.
// ---------------------------------------------------------------------------

type Kind = "score" | "idh" | "class" | "yield";

interface IndicatorMeta {
  key: string;
  label: string;
  icon: React.ElementType;
  kind: Kind;
  dataKey?: string; // chave em details.indicators quando difere da usada no mock
}

const INDICATORS: IndicatorMeta[] = [
  { key: "walk_score",          label: "Walk Score",          icon: Footprints,    kind: "score" },
  { key: "public_transport",    label: "Transporte Público",  icon: Bus,           kind: "score" },
  { key: "traffic_mobility",    label: "Tráfego & Mobilidade",icon: Car,           kind: "score" },
  { key: "bike_score",          label: "Bike Score",          icon: Bike,          kind: "score" },
  { key: "idh",                 label: "IDH do Bairro",       icon: GraduationCap, kind: "idh" },
  { key: "seguranca",           label: "Segurança",           icon: ShieldCheck,   kind: "score" },
  { key: "score_bairro",        label: "Score Bairro",        icon: Home,          kind: "score" },
  { key: "perfil",              label: "Classe Social",       icon: Users,         kind: "class", dataKey: "perfil_socioeconomico" },
  { key: "area_verde",          label: "Área Verde",          icon: Leaf,          kind: "score" },
  { key: "price_positioning",   label: "Price Positioning",   icon: DollarSign,    kind: "score" },
  { key: "scarcity",            label: "Scarcity Index",      icon: BarChart3,     kind: "score" },
  { key: "solar_comfort",       label: "Solar & Comfort",     icon: Sun,           kind: "score" },
  { key: "privacy_view",        label: "Privacy & View",      icon: Eye,           kind: "score" },
  { key: "street_noise",        label: "Street & Noise",      icon: Volume2,       kind: "score" },
  { key: "rental_yield",        label: "Rental Yield",        icon: TrendingUp,    kind: "yield" },
  { key: "investment_momentum", label: "Inv. Momentum",       icon: Rocket,        kind: "score" },
];

// Valores-base (= imóvel de referência do print). Cada score 0–100 controla o
// preenchimento e a cor do anel; o texto central é derivado pelo `kind`.
const BASE: Record<string, number> = {
  walk_score: 95, public_transport: 95, traffic_mobility: 85, bike_score: 60,
  idh: 81, seguranca: 75, score_bairro: 85, perfil: 78, area_verde: 70,
  price_positioning: 95, scarcity: 80, solar_comfort: 55, privacy_view: 50,
  street_noise: 65, rental_yield: 73, investment_momentum: 92,
};

// Overrides por imóvel conhecido (catálogo estático). Imóveis fora desta lista
// (inclui os do banco, por UUID) recebem uma variação determinística do BASE.
const OVERRIDES: Record<string, { wsiFinal?: number; scores?: Partial<Record<string, number>> }> = {
  "penthouse-belvedere":          { wsiFinal: 89 },
  "mansao-vila-del-rey":          { scores: { walk_score: 88, bike_score: 65, seguranca: 95, idh: 94, perfil: 92, area_verde: 84 } },
  "apartamento-santo-agostinho":  { scores: { walk_score: 95, bike_score: 90, seguranca: 82, idh: 92 } },
  "cobertura-savassi":            { scores: { walk_score: 94, bike_score: 75, seguranca: 90, idh: 93, scarcity: 88 } },
  "casa-bandeirantes":            { scores: { walk_score: 65, bike_score: 88, seguranca: 96, idh: 84, area_verde: 90 } },
  "apartamento-lourdes":          { scores: { walk_score: 96, bike_score: 92, seguranca: 80, idh: 91 } },
  "cobertura-jardim-mangabeiras": { scores: { walk_score: 90, bike_score: 78, seguranca: 94, idh: 87, area_verde: 88, scarcity: 90 } },
};

// PRNG determinística (sem Math.random) — varia os valores de forma estável por id.
const hashSeed = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const mulberry32 = (a: number) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const clamp = (v: number, lo = 42, hi = 98) => Math.max(lo, Math.min(hi, Math.round(v)));
const classOf = (v: number) => (v >= 92 ? "A+" : v >= 82 ? "A" : v >= 74 ? "B+" : v >= 66 ? "B" : "C");

const classificationFor = (wsi: number) =>
  wsi >= 95 ? "RARO" : wsi >= 85 ? "DIAMANTE" : wsi >= 70 ? "OURO" : wsi >= 55 ? "PRATA" : "EM CURADORIA";

const TIER_STYLE: Record<string, string> = {
  RARO: "bg-violet-500/15 text-violet-400 border-violet-500/40",
  DIAMANTE: "bg-amber-400/15 text-amber-500 border-amber-400/40",
  OURO: "bg-amber-500/15 text-amber-600 border-amber-500/40",
  PRATA: "bg-slate-400/15 text-slate-400 border-slate-400/40",
  "EM CURADORIA": "bg-red-500/15 text-red-500 border-red-500/40",
};

interface IndState { score: number; display: string }

const formatDisplay = (kind: Kind, score: number): string => {
  switch (kind) {
    case "idh":   return (score / 100).toFixed(3);
    case "class": return classOf(score);
    case "yield": return `${(score * 0.115).toFixed(1).replace(".", ",")}% a.a`;
    default:      return String(Math.round(score));
  }
};

// Só imóveis do banco têm MFI; a vitrine estática usa slug ("penthouse-belvedere"),
// que o PostgREST rejeitaria como uuid inválido.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CLASS_FILL: Record<string, number> = { "A+": 96, A: 88, "B+": 78, B: 68, C: 55 };

// Converte um nó real de details.indicators no estado do medidor. Devolve null
// quando o indicador veio sem valor utilizável — a v7.1 EXCLUI o que não conseguiu
// apurar (em vez de estimar), e o medidor correspondente simplesmente não aparece.
const stateFromNode = (meta: IndicatorMeta, node: any): IndState | null => {
  if (!node) return null;
  switch (meta.kind) {
    case "idh": {
      const v = node.value;
      if (typeof v !== "number") return null;
      return { score: Math.round(v * 100), display: v.toFixed(3) };
    }
    case "class": {
      const c = node.classe;
      if (!c) return null;
      return { score: CLASS_FILL[c] ?? 60, display: String(c) };
    }
    case "yield": {
      const pct = node.yield_pct;
      const sc = typeof node.score === "number" ? node.score : null;
      if (typeof pct !== "number" && sc === null) return null;
      return {
        score: sc ?? Math.min(100, Math.round((pct ?? 0) * 12)),
        display: typeof pct === "number" ? `${String(pct).replace(".", ",")}% a.a` : String(sc),
      };
    }
    default: {
      const s = node.score;
      if (typeof s !== "number") return null;
      const score = Math.max(0, Math.min(100, Math.round(s)));
      return { score, display: String(score) };
    }
  }
};

const buildAnalysis = (propertyId: string) => {
  const override = OVERRIDES[propertyId];
  const rng = mulberry32(hashSeed(propertyId));
  const known = !!override;

  const indicators: Record<string, IndState> = {};
  let sum = 0;
  for (const meta of INDICATORS) {
    const base = BASE[meta.key];
    const explicit = override?.scores?.[meta.key];
    // Imóvel de referência (penthouse) e overrides explícitos: sem jitter.
    const score =
      explicit != null ? clamp(explicit)
      : known && !override?.scores ? base                 // referência exata do print
      : clamp(base + (rng() - 0.5) * 24);                 // demais: variação estável ±12
    indicators[meta.key] = { score, display: formatDisplay(meta.kind, score) };
    sum += score;
  }

  const avg = Math.round(sum / INDICATORS.length);
  const wsiFinal = override?.wsiFinal ?? clamp(avg + 6, 55, 97); // leve prêmio sobre a média
  return { wsiFinal, tier: classificationFor(wsiFinal), indicators };
};

const ringColor = (score: number) =>
  score >= 90 ? "#2ecc8f" : score >= 70 ? "#c9a24b" : "#f5942b";

const Gauge = ({
  meta, state, delay,
}: { meta: IndicatorMeta; state: IndState; delay: number }) => {
  const R = 42;
  const CIRC = 2 * Math.PI * R;
  const pct = Math.max(0, Math.min(100, state.score));
  const dash = (pct / 100) * CIRC;
  const color = ringColor(state.score);
  const Icon = meta.icon;
  const long = state.display.length > 4;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-center gap-2.5"
    >
      <div className="relative w-[88px] h-[88px]">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="hsl(var(--border))" strokeWidth="6" opacity={0.5} />
          <motion.circle
            cx="50" cy="50" r={R} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
            strokeDasharray={CIRC}
            initial={{ strokeDashoffset: CIRC }}
            whileInView={{ strokeDashoffset: CIRC - dash }}
            viewport={{ once: true }}
            transition={{ delay: delay + 0.1, duration: 1, ease: "easeOut" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <Icon className="w-3.5 h-3.5" strokeWidth={1.6} style={{ color }} />
          <span
            className={`font-display font-semibold tabular-nums leading-none ${long ? "text-xs" : "text-lg"}`}
            style={{ color }}
          >
            {state.display}
          </span>
        </div>
      </div>
      <span className="text-[11px] text-center leading-tight text-muted-foreground max-w-[88px]">
        {meta.label}
      </span>
    </motion.div>
  );
};

interface RealAnalysis {
  wsiFinal: number;
  tier: string;
  gauges: { meta: IndicatorMeta; state: IndState }[];
  calculatedAt: string | null;
  sourceCount: number;
}

const RegionAnalysis = ({ propertyId }: RegionAnalysisProps) => {
  const [real, setReal] = useState<RealAnalysis | null>(null);

  useEffect(() => {
    let cancelled = false;
    setReal(null);
    if (!UUID_RE.test(propertyId)) return;

    (async () => {
      const { data } = await supabase
        .from("property_wsi_scores")
        .select("overall_score, calculated_at, details")
        .eq("property_id", propertyId)
        .maybeSingle();
      if (cancelled) return;

      const details = (data?.details ?? null) as Record<string, any> | null;
      const overall = typeof data?.overall_score === "number" ? data.overall_score : 0;
      const gauges = INDICATORS
        .map((meta) => ({ meta, state: stateFromNode(meta, details?.indicators?.[meta.dataKey ?? meta.key]) }))
        .filter((g): g is { meta: IndicatorMeta; state: IndState } => g.state !== null);

      // Análise em fallback (engine indisponível) grava score 0 e indicators vazio —
      // isso não é dado, é ausência de dado: cai no curado em vez de mostrar zeros.
      if (overall <= 0 || gauges.length === 0) return;

      setReal({
        wsiFinal: overall,
        tier: (details?.classification as string) || classificationFor(overall),
        gauges,
        calculatedAt: data?.calculated_at ?? null,
        sourceCount: Array.isArray(details?.sources) ? details!.sources.length : 0,
      });
    })();

    return () => { cancelled = true; };
  }, [propertyId]);

  const mock = buildAnalysis(propertyId);
  const wsiFinal = real?.wsiFinal ?? mock.wsiFinal;
  const tier = real?.tier ?? mock.tier;
  const gauges = real?.gauges ?? INDICATORS.map((meta) => ({ meta, state: mock.indicators[meta.key] }));

  const footer = real
    ? `Mafuz Index v7.1 · ${gauges.length} indicadores apurados` +
      (real.sourceCount ? ` · ${real.sourceCount} fontes` : "") +
      (real.calculatedAt ? ` · análise de ${new Date(real.calculatedAt).toLocaleDateString("pt-BR")}` : "")
    : "Mafuz Index v7.1 · 16 indicadores · valores de referência";

  return (
    <div className="space-y-8">
      {/* MFI FINAL banner */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="flex flex-wrap items-center gap-3 gap-y-2 px-4 sm:px-6 py-4 rounded-2xl border border-border/60 bg-card/60"
      >
        <Gem className="w-5 h-5 text-amber-500" strokeWidth={1.6} />
        <span className="font-display text-base sm:text-lg font-semibold tracking-[0.12em] text-foreground tabular-nums">
          MFI FINAL: {wsiFinal}/100
        </span>
        <span
          className={`ml-auto text-[11px] font-semibold uppercase tracking-[0.18em] px-3 py-1 rounded-md border ${TIER_STYLE[tier]}`}
        >
          {tier}
        </span>
      </motion.div>

      {/* 16 indicadores (os que a v7.1 conseguiu apurar, quando o dado é real) */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-x-3 gap-y-7">
        {gauges.map(({ meta, state }, i) => (
          <Gauge key={meta.key} meta={meta} state={state} delay={i * 0.04} />
        ))}
      </div>

      <p className="text-[10px] tracking-[0.18em] uppercase text-muted-foreground/60">
        {footer}
      </p>
    </div>
  );
};

export default RegionAnalysis;
