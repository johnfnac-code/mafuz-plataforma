import { useMemo, useState } from "react";
import { COR_ORIGEM, ORIGEM_INFO, origemDoLead, type OrigemLead } from "@/lib/origemLead";

/**
 * Gráficos da aba Leads: volume por dia (ou por semana, em períodos longos)
 * empilhado por origem, divisão por origem e onde os leads do período estão
 * hoje no funil. Tudo calculado no navegador a partir dos leads já filtrados.
 */

export type LeadGrafico = { id: string; source: string | null; created_at: string; stage: string };

const ORDEM: OrigemLead[] = ["imoview", "site", "whatsapp", "meta", "manual"];
const DIA = 86400000;

const chaveDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const rotuloDia = (k: string) => {
  const [, m, d] = k.split("-");
  return `${d}/${m}`;
};

type Balde = { chave: string; rotulo: string; total: number; por: Record<OrigemLead, number> };

function agrupar(leads: LeadGrafico[], dias: number, agora = new Date()): { baldes: Balde[]; semanal: boolean } {
  const semanal = dias > 62;
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - (dias - 1));
  const baldes: Balde[] = [];
  const passo = semanal ? 7 : 1;
  for (let t = inicio.getTime(); t <= agora.getTime(); t += passo * DIA) {
    const d = new Date(t);
    const b: Balde = { chave: chaveDia(d), rotulo: rotuloDia(chaveDia(d)), total: 0, por: { imoview: 0, site: 0, whatsapp: 0, meta: 0, manual: 0 } };
    baldes.push(b);
  }
  for (const l of leads) {
    const d = new Date(l.created_at);
    if (d < inicio) continue;
    const idx = Math.min(baldes.length - 1, Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - inicio.getTime()) / (passo * DIA)));
    const b = baldes[idx];
    if (!b) continue;
    const o = origemDoLead(l.source);
    b.por[o]++;
    b.total++;
  }
  return { baldes, semanal };
}

/** Teto "redondo" para o eixo (1, 2, 5 × 10ⁿ). */
function teto(max: number) {
  if (max <= 4) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

const VolumePorDia = ({ leads, dias }: { leads: LeadGrafico[]; dias: number }) => {
  const { baldes, semanal } = useMemo(() => agrupar(leads, dias), [leads, dias]);
  const [foco, setFoco] = useState<number | null>(null);
  const max = teto(Math.max(1, ...baldes.map((b) => b.total)));
  const L = 720;
  const A = 180;
  const X0 = 34;
  const larg = (L - X0) / Math.max(1, baldes.length);
  const barra = Math.max(2, larg - Math.min(6, larg * 0.28));
  const ativo = foco !== null ? baldes[foco] : null;
  const marcas = [0, 0.5, 1];
  const rotulosX = baldes.length <= 1 ? [0] : [0, Math.floor((baldes.length - 1) / 2), baldes.length - 1];

  return (
    <figure className="relative" data-grafico-volume>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Leads por {semanal ? "semana" : "dia"}</span>
        <span className="min-h-[18px] text-xs tabular-nums text-muted-foreground">
          {ativo ? (
            <>
              {semanal ? "Semana de " : ""}
              {ativo.rotulo} · <b className="font-medium text-foreground">{ativo.total}</b>{" "}
              {ORDEM.filter((o) => ativo.por[o]).map((o) => `${ORIGEM_INFO[o].label} ${ativo.por[o]}`).join(" · ")}
            </>
          ) : (
            "Passe o mouse sobre as barras"
          )}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${L} ${A + 24}`} className="mt-2 h-52 w-full" role="img" aria-label={`Leads por ${semanal ? "semana" : "dia"} nos últimos ${dias} dias, por origem`} onMouseLeave={() => setFoco(null)}>
        {marcas.map((f) => (
          <g key={f}>
            <line x1={X0} x2={L} y1={A - A * f} y2={A - A * f} stroke="hsl(var(--border))" strokeWidth={1} />
            <text x={X0 - 6} y={A - A * f + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">
              {Math.round(max * f)}
            </text>
          </g>
        ))}
        {baldes.map((b, i) => {
          let y = A;
          const x = X0 + i * larg + (larg - barra) / 2;
          return (
            <g key={b.chave} onMouseEnter={() => setFoco(i)} opacity={foco === null || foco === i ? 1 : 0.45}>
              <rect x={X0 + i * larg} y={0} width={larg} height={A} fill="transparent" />
              {ORDEM.map((o) => {
                const v = b.por[o];
                if (!v) return null;
                const h = Math.max(1.5, (v / max) * A);
                y -= h;
                return <rect key={o} x={x} y={y + 1} width={barra} height={Math.max(0.5, h - 1)} fill={COR_ORIGEM[o]} />;
              })}
            </g>
          );
        })}
        {rotulosX.map((i) => (
          <text key={i} x={X0 + i * larg + larg / 2} y={A + 16} fontSize={10} fill="hsl(var(--muted-foreground))" textAnchor={i === 0 ? "start" : i === baldes.length - 1 ? "end" : "middle"}>
            {baldes[i]?.rotulo}
          </text>
        ))}
      </svg>
    </figure>
  );
};

const PorOrigem = ({ leads, ativo, onEscolher }: { leads: LeadGrafico[]; ativo: OrigemLead | "all"; onEscolher: (o: OrigemLead | "all") => void }) => {
  const total = leads.length;
  const cont = useMemo(() => {
    const c: Record<OrigemLead, number> = { imoview: 0, site: 0, whatsapp: 0, meta: 0, manual: 0 };
    for (const l of leads) c[origemDoLead(l.source)]++;
    return c;
  }, [leads]);
  const lista = ORDEM.filter((o) => cont[o] || o !== "manual");
  return (
    <figure data-grafico-origem>
      <figcaption className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Por origem</figcaption>
      {/* Barra única com a divisão */}
      <div className="mt-3 flex h-3 w-full gap-[2px] overflow-hidden bg-muted" aria-hidden>
        {lista.map((o) => (cont[o] ? <span key={o} style={{ width: `${(cont[o] / Math.max(1, total)) * 100}%`, background: COR_ORIGEM[o] }} /> : null))}
      </div>
      <ul className="mt-3 space-y-1">
        {lista.map((o) => {
          const pct = total ? Math.round((cont[o] / total) * 100) : 0;
          const sel = ativo === o;
          return (
            <li key={o}>
              <button
                type="button"
                onClick={() => onEscolher(sel ? "all" : o)}
                aria-pressed={sel}
                className={`grid w-full grid-cols-[12px_minmax(0,1fr)_auto_44px] items-center gap-2 px-1 py-1.5 text-left text-sm transition-colors hover:bg-muted/50 ${sel ? "bg-muted" : ""}`}
              >
                <span className="h-2.5 w-2.5" style={{ background: COR_ORIGEM[o] }} />
                <span className="truncate">{ORIGEM_INFO[o].label}</span>
                <span className="tabular-nums">{cont[o].toLocaleString("pt-BR")}</span>
                <span className="text-right text-xs tabular-nums text-muted-foreground">{pct}%</span>
              </button>
            </li>
          );
        })}
      </ul>
    </figure>
  );
};

const PorEtapa = ({ leads, etapas }: { leads: LeadGrafico[]; etapas: { key: string; label: string }[] }) => {
  const total = leads.length;
  const cont = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of leads) c[l.stage] = (c[l.stage] || 0) + 1;
    return c;
  }, [leads]);
  const max = Math.max(1, ...etapas.map((e) => cont[e.key] || 0));
  return (
    <figure data-grafico-etapa>
      <figcaption className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Onde estão hoje</figcaption>
      <ul className="mt-3 space-y-1.5">
        {etapas.map((e) => {
          const v = cont[e.key] || 0;
          return (
            <li key={e.key} className="grid grid-cols-[minmax(0,110px)_minmax(0,1fr)_64px] items-center gap-2 text-sm" title={`${e.label}: ${v}`}>
              <span className="truncate text-xs">{e.label}</span>
              <span className="h-2 bg-muted">
                <span className="block h-full bg-foreground/80" style={{ width: `${(v / max) * 100}%` }} />
              </span>
              <span className="text-right text-xs tabular-nums text-muted-foreground">
                {v.toLocaleString("pt-BR")} · {total ? Math.round((v / total) * 100) : 0}%
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
};

const GraficosLeads = ({
  leads,
  dias,
  etapas,
  origem,
  onOrigem,
}: {
  leads: LeadGrafico[];
  dias: number;
  etapas: { key: string; label: string }[];
  origem: OrigemLead | "all";
  onOrigem: (o: OrigemLead | "all") => void;
}) => (
  <div className="grid gap-px border border-border bg-border xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
    <div className="bg-background p-4 md:p-5">
      <VolumePorDia leads={origem === "all" ? leads : leads.filter((l) => origemDoLead(l.source) === origem)} dias={dias} />
    </div>
    <div className="bg-background p-4 md:p-5">
      <PorOrigem leads={leads} ativo={origem} onEscolher={onOrigem} />
    </div>
    <div className="bg-background p-4 md:p-5">
      <PorEtapa leads={origem === "all" ? leads : leads.filter((l) => origemDoLead(l.source) === origem)} etapas={etapas} />
    </div>
  </div>
);

export default GraficosLeads;
export { agrupar as agruparLeadsPorDia };
