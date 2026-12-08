import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Download, FileUp, Layers, Ruler, Sofa, Upload, Aperture as Wand2, Box, ScanLine, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { GERACAO_EM_BREVE } from "@/lib/communityMedia";

/**
 * WS Studio · ferramentas extras (rodada 12):
 *  · Planta: gerar a partir do programa (área, quartos, banheiros) ou importar
 *    uma planta (foto/PDF) para vetorizar e calibrar a escala.
 *  · Mobília 3D: modelo 3D a partir de foto ou de um tipo + medidas.
 *
 * Ligação ao banco (16/11): não há worker de planta nem de modelo 3D. A planta
 * é desenhada no navegador por regras (área, quartos, banheiros) — é um esboço
 * editável, não geração por IA, e não consome créditos. Vetorizar planta
 * importada, enviar ao Tour 3D e gerar móvel 3D ficam "Em breve".
 */
const card = "glass-surface rounded-[24px]";
const pill = (on: boolean) => `inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${on ? "border-foreground bg-foreground text-background" : "border-border text-foreground/80 hover:bg-secondary"}`;
const AIBadge = () => <span className="inline-flex items-center gap-1 rounded-full bg-[#8e8e93]/15 px-2 py-0.5 text-[11px] font-medium text-[#48484a]"><Wand2 className="h-3 w-3" /> Esboço automático · confira as medidas</span>;

const Header = ({ title, sub, onBack }: { title: string; sub: string; onBack: () => void }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      <button onClick={onBack} className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Voltar ao Studio</button>
      <h2 className="font-editorial text-[34px] leading-tight text-foreground">{title}</h2>
      <p className="text-[13px] text-muted-foreground">{sub}</p>
    </div>
    <span className="rounded-full border border-border px-3 py-1 text-[12px] text-muted-foreground">Em breve</span>
  </div>
);

/* ───────────── Planta ───────────── */
type Room = { name: string; x: number; y: number; w: number; h: number; kind: "social" | "intimo" | "servico" | "externo" };

const buildPlan = (area: number, quartos: number, suites: number, banhos: number, varanda: boolean, layout: "integrado" | "tradicional"): { W: number; D: number; rooms: Room[] } => {
  const D = Math.sqrt(area / 1.45), W = area / D;
  const rooms: Room[] = [];
  const socialW = W * (quartos >= 3 ? 0.46 : 0.52);
  // coluna social
  const social: [string, number, Room["kind"]][] = layout === "integrado"
    ? [["Estar · jantar · cozinha", 5.2, "social"], ["Lavanderia", 0.8, "servico"]]
    : [["Estar · jantar", 4, "social"], ["Cozinha", 1.7, "servico"], ["Lavanderia", 0.7, "servico"]];
  if (varanda) social.unshift(["Varanda", 1.3, "externo"]);
  const sTot = social.reduce((s, r) => s + r[1], 0);
  let y = 0;
  for (const [n, wgt, k] of social) { const h = (wgt / sTot) * D; rooms.push({ name: n, x: 0, y, w: socialW, h, kind: k }); y += h; }
  // coluna íntima: quartos (suítes com banho) + banho social + circulação
  const iw = W - socialW;
  const circ = Math.min(1.2, iw * 0.16);
  const extraBanhos = Math.max(0, banhos - suites);
  const rows: { name: string; wgt: number; suite: boolean }[] = [];
  for (let i = 0; i < quartos; i++) rows.push({ name: i < suites ? (i === 0 ? "Suíte master" : `Suíte ${i + 1}`) : `Quarto ${i + 1 - suites}`, wgt: i === 0 && suites ? 1.35 : 1, suite: i < suites });
  const rTot = rows.reduce((s, r) => s + r.wgt, 0) + (extraBanhos ? 0.45 : 0);
  y = 0;
  const bx = socialW + circ;
  rooms.push({ name: "Circulação", x: socialW, y: 0, w: circ, h: D, kind: "servico" });
  for (const r of rows) {
    const h = (r.wgt / rTot) * D;
    if (r.suite) { const bw = (iw - circ) * 0.32; rooms.push({ name: r.name, x: bx, y, w: iw - circ - bw, h, kind: "intimo" }); rooms.push({ name: "Banho", x: bx + iw - circ - bw, y, w: bw, h: Math.min(h, h * 0.7), kind: "servico" }); }
    else rooms.push({ name: r.name, x: bx, y, w: iw - circ, h, kind: "intimo" });
    y += h;
  }
  if (extraBanhos) { const h = (0.45 / rTot) * D; const w = (iw - circ) / extraBanhos; for (let i = 0; i < extraBanhos; i++) rooms.push({ name: i === 0 ? "Banho social" : "Lavabo", x: bx + i * w, y, w, h, kind: "servico" }); }
  return { W, D, rooms };
};

const FILL: Record<Room["kind"], string> = { social: "#f6f1e8", intimo: "#eef2f4", servico: "#f1ede6", externo: "#e9f0e4" };

const PlanSVG = ({ plan, dims, svgRef }: { plan: ReturnType<typeof buildPlan>; dims: boolean; svgRef: React.RefObject<SVGSVGElement> }) => {
  const S = 34, pad = 34;
  const { W, D, rooms } = plan;
  return (
    <svg ref={svgRef} viewBox={`0 0 ${W * S + pad * 2} ${D * S + pad * 2}`} className="h-auto w-full" role="img" aria-label="Planta baixa gerada">
      <rect width="100%" height="100%" fill="#fbf9f5" />
      <g transform={`translate(${pad} ${pad})`}>
        {rooms.map((r, i) => (
          <motion.g key={r.name + i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.05 }}>
            <rect x={r.x * S} y={r.y * S} width={r.w * S} height={r.h * S} fill={FILL[r.kind]} stroke="#15120f" strokeWidth={r.name === "Circulação" ? 1 : 3} />
            {r.name !== "Circulação" && (
              <>
                <text x={(r.x + r.w / 2) * S} y={(r.y + r.h / 2) * S - 2} textAnchor="middle" fontSize={Math.min(13, r.w * S / 7)} fontWeight={600} fill="#15120f" fontFamily="Inter, system-ui, sans-serif">{r.name}</text>
                <text x={(r.x + r.w / 2) * S} y={(r.y + r.h / 2) * S + 13} textAnchor="middle" fontSize={10.5} fill="#7a6f63" fontFamily="Inter, system-ui, sans-serif">{(r.w * r.h).toFixed(1).replace(".", ",")} m²</text>
                {/* porta: vão + arco */}
                {r.x > 0.01 && r.h * S > 40 && <path d={`M ${r.x * S} ${(r.y + 0.25) * S} a ${0.8 * S} ${0.8 * S} 0 0 1 ${0.8 * S} ${0.8 * S}`} fill="none" stroke="#8e8e93" strokeWidth={1.2} />}
              </>
            )}
          </motion.g>
        ))}
        <rect x={0} y={0} width={W * S} height={D * S} fill="none" stroke="#15120f" strokeWidth={6} />
        {dims && (
          <g fontFamily="Inter, system-ui, sans-serif" fontSize={11} fill="#7a6f63">
            <line x1={0} y1={-16} x2={W * S} y2={-16} stroke="#636366" /><text x={(W * S) / 2} y={-21} textAnchor="middle">{W.toFixed(2).replace(".", ",")} m</text>
            <line x1={-16} y1={0} x2={-16} y2={D * S} stroke="#636366" /><text x={-21} y={(D * S) / 2} textAnchor="middle" transform={`rotate(-90 -21 ${(D * S) / 2})`}>{D.toFixed(2).replace(".", ",")} m</text>
          </g>
        )}
      </g>
    </svg>
  );
};

type ERoom = { id: string; name: string; kind: Room["kind"]; x: number; y: number; w: number; h: number };
type ChatMsg = { from: "ia" | "eu"; text: string };
const uid = () => Math.random().toString(36).slice(2, 8);
const snap = (v: number) => Math.round(v * 4) / 4;
const PRESETS: { name: string; kind: Room["kind"]; w: number; h: number }[] = [
  { name: "Sala", kind: "social", w: 4.5, h: 4 }, { name: "Quarto", kind: "intimo", w: 3.2, h: 3.2 }, { name: "Suíte", kind: "intimo", w: 3.6, h: 3.6 },
  { name: "Banho", kind: "servico", w: 1.8, h: 2.4 }, { name: "Cozinha", kind: "servico", w: 3, h: 2.8 }, { name: "Varanda", kind: "externo", w: 3.5, h: 1.6 },
  { name: "Escritório", kind: "intimo", w: 2.6, h: 2.6 }, { name: "Lavanderia", kind: "servico", w: 1.8, h: 1.8 },
];
const fromPlan = (p: ReturnType<typeof buildPlan>): ERoom[] => p.rooms.filter((r) => r.name !== "Circulação").map((r) => ({ ...r, id: uid(), x: snap(r.x), y: snap(r.y), w: snap(r.w), h: snap(r.h) }));

/** Lê o pedido em português e devolve o programa (área, quartos…) + extras. */
const parsePrompt = (t: string, prev: { area: number; quartos: number; suites: number; banhos: number; varanda: boolean; layout: "integrado" | "tradicional" }) => {
  const s = t.toLowerCase();
  const num = (re: RegExp) => { const m = s.match(re); if (!m) return null; const w: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, "três": 3, tres: 3, quatro: 4, cinco: 5 }; return Number(m[1]) || w[m[1]] || null; };
  const next = { ...prev };
  const a = num(/(\d{2,3})\s*m/); if (a) next.area = a;
  const q = num(/(\d|um|uma|dois|duas|três|tres|quatro|cinco)\s*quartos?/); if (q) next.quartos = q;
  const su = num(/(\d|uma|duas|três|tres)\s*su[ií]tes?/); if (su != null) next.suites = Math.min(su, next.quartos); else if (/su[ií]te/.test(s) && !next.suites) next.suites = 1;
  const b = num(/(\d|um|dois|três|tres)\s*banheiros?/); if (b) next.banhos = b;
  if (/sem varanda/.test(s)) next.varanda = false; else if (/varanda|sacada/.test(s)) next.varanda = true;
  if (/cozinha (fechada|separada)|tradicional/.test(s)) next.layout = "tradicional"; else if (/integrad|americana|aberta/.test(s)) next.layout = "integrado";
  const extras = [/escrit[óo]rio|home office/.test(s) && "Escritório", /lavabo/.test(s) && "Lavabo", /despensa/.test(s) && "Despensa", /closet/.test(s) && "Closet"].filter(Boolean) as string[];
  return { next, extras };
};

export const FloorPlanTool = ({ onBack }: { onBack: () => void }) => {
  const { toast } = useToast();
  const [src, setSrc] = useState<"ia" | "programa" | "importar">("ia");
  const [prog, setProg] = useState({ area: 92, quartos: 3, suites: 1, banhos: 2, varanda: true, layout: "integrado" as "integrado" | "tradicional" });
  const [rooms, setRooms] = useState<ERoom[]>(() => fromPlan(buildPlan(92, 3, 1, 2, true, "integrado")));
  const [hist, setHist] = useState<ERoom[][]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [dims, setDims] = useState(true);
  const busy = false;
  const [chat, setChat] = useState<ChatMsg[]>([{ from: "ia", text: "Descreva a planta: área, quartos, suítes, cozinha integrada ou fechada, varanda, escritório… O esboço é desenhado aqui no navegador, por regras (não é a Mafuz GPT), e você ajusta no editor." }]);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "size"; sx: number; sy: number; r: ERoom } | null>(null);

  const commit = (next: ERoom[]) => { setHist((h) => [...h.slice(-30), rooms]); setRooms(next); };
  const undo = () => setHist((h) => { if (!h.length) return h; setRooms(h[h.length - 1]); return h.slice(0, -1); });
  const W = Math.max(8, ...rooms.map((r) => r.x + r.w)) + 0.5, D = Math.max(6, ...rooms.map((r) => r.y + r.h)) + 0.5;
  const total = rooms.reduce((a, r) => a + r.w * r.h, 0);
  const S = 40, pad = 30;
  const toM = (e: React.PointerEvent) => { const svg = svgRef.current!; const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const p = pt.matrixTransform(svg.getScreenCTM()!.inverse()); return { x: (p.x - pad) / S, y: (p.y - pad) / S }; };
  const selected = rooms.find((r) => r.id === sel) || null;

  // Esboço local por regras: imediato e sem custo (não há chamada a servidor).
  const generate = (p = prog, extras: string[] = [], note?: string) => {
    {
      const base = fromPlan(buildPlan(p.area, p.quartos, Math.min(p.suites, p.quartos), Math.max(p.banhos, p.suites), p.varanda, p.layout));
      const maxY = Math.max(...base.map((r) => r.y + r.h));
      let x = 0;
      const add = extras.map((n) => { const pr = PRESETS.find((q) => q.name === n) ?? { name: n, kind: "servico" as const, w: 2, h: 2 }; const r = { id: uid(), name: n, kind: pr.kind, x, y: snap(maxY), w: pr.w, h: pr.h }; x += pr.w; return r; });
      commit([...base, ...add]); setSel(null);
      if (note) setChat((c) => [...c, { from: "ia", text: note }]);
    }
    return true;
  };
  const sendChat = () => {
    const t = draft.trim(); if (!t) return;
    setChat((c) => [...c, { from: "eu", text: t }]); setDraft("");
    const s = t.toLowerCase();
    // Ajustes rápidos no desenho atual
    const target = rooms.find((r) => s.includes(r.name.toLowerCase().split(" ")[0]));
    if (/(remov|tir|exclu)/.test(s) && target) { commit(rooms.filter((r) => r.id !== target.id)); setChat((c) => [...c, { from: "ia", text: `Tirei ${target.name}.` }]); return; }
    if (/(aument|maior|amplia)/.test(s) && target) { commit(rooms.map((r) => (r.id === target.id ? { ...r, w: snap(r.w * 1.15), h: snap(r.h * 1.1) } : r))); setChat((c) => [...c, { from: "ia", text: `${target.name} ficou maior. Arraste o canto para ajustar fino.` }]); return; }
    if (/(diminu|menor|reduz)/.test(s) && target) { commit(rooms.map((r) => (r.id === target.id ? { ...r, w: snap(r.w * 0.88), h: snap(r.h * 0.9) } : r))); setChat((c) => [...c, { from: "ia", text: `${target.name} ficou menor.` }]); return; }
    const { next, extras } = parsePrompt(t, prog);
    setProg(next);
    generate(next, extras, `Pronto: ${next.area} m², ${next.quartos} quartos (${next.suites} suíte${next.suites === 1 ? "" : "s"}), cozinha ${next.layout === "integrado" ? "integrada" : "fechada"}${next.varanda ? ", varanda" : ""}${extras.length ? `, ${extras.join(", ").toLowerCase()}` : ""}. Peça ajustes como "aumente a sala" ou edite direto no desenho.`);
  };
  const addRoom = (pr: (typeof PRESETS)[number]) => { const r = { id: uid(), name: pr.name, kind: pr.kind, x: 0.25, y: snap(D), w: pr.w, h: pr.h }; commit([...rooms, r]); setSel(r.id); };
  const patchSel = (p: Partial<ERoom>) => sel && commit(rooms.map((r) => (r.id === sel ? { ...r, ...p } : r)));
  const download = () => { const svg = svgRef.current; if (!svg) return; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" })); a.download = "planta-windoor.svg"; a.click(); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea")) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); undo(); return; }
      if (!sel) return;
      if (e.key === "Delete" || e.key === "Backspace") { commit(rooms.filter((r) => r.id !== sel)); setSel(null); }
      const d = e.shiftKey ? 1 : 0.25;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
      if (mv[e.key]) { e.preventDefault(); setRooms((rs) => rs.map((r) => (r.id === sel ? { ...r, x: Math.max(0, r.x + mv[e.key][0]), y: Math.max(0, r.y + mv[e.key][1]) } : r))); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  return (
    <div className="flex h-[calc(100dvh-210px)] min-h-[560px] flex-col gap-3 pt-2">
      {/* Barra única: voltar · título · origem · ações */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} aria-label="Voltar ao Studio" className="grid h-9 w-9 place-items-center rounded-full border border-border hover:bg-secondary"><ArrowLeft className="h-4 w-4" /></button>
        <h2 className="mr-2 font-editorial text-[26px] leading-none text-foreground">Planta</h2>
        <div role="tablist" className="flex rounded-full border border-border bg-background/60 p-0.5">
          {([["ia", "Descrever", Wand2], ["programa", "Programa", Layers], ["importar", "Importar", FileUp]] as const).map(([k, l, I]) => <button key={k} role="tab" aria-selected={src === k} onClick={() => setSrc(k)} className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium ${src === k ? "bg-foreground text-background" : "text-foreground/75"}`}><I className="h-3.5 w-3.5" />{l}</button>)}
        </div>
        <span className="ml-auto flex items-center gap-1.5">
          <span className="hidden rounded-full border border-border px-2.5 py-1 text-[11.5px] text-muted-foreground num md:inline">{total.toFixed(1).replace(".", ",")} m² · {rooms.length} cômodos · esboço local, sem custo</span>
          <button onClick={undo} disabled={!hist.length} className="h-9 rounded-xl border border-border px-3 text-[12.5px] font-medium hover:bg-secondary disabled:opacity-40">Desfazer</button>
          <button onClick={() => setDims((v) => !v)} className={`inline-flex h-9 items-center gap-1 rounded-xl border px-3 text-[12.5px] font-medium ${dims ? "border-foreground bg-foreground text-background" : "border-border"}`}><Ruler className="h-3.5 w-3.5" />Cotas</button>
          <button onClick={download} className="inline-flex h-9 items-center gap-1 rounded-xl border border-border px-3 text-[12.5px] font-medium hover:bg-secondary"><Download className="h-3.5 w-3.5" />SVG</button>
          <button disabled title={GERACAO_EM_BREVE} className="inline-flex h-9 items-center gap-1 rounded-xl bg-foreground px-3 text-[12.5px] font-medium text-background opacity-50"><Box className="h-3.5 w-3.5" />Usar no Tour 3D · em breve</button>
        </span>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[300px_minmax(0,1fr)_230px]">
        {/* Esquerda: origem */}
        <div className={`${card} flex min-h-0 flex-col overflow-hidden p-3`}>
          {src === "ia" && (
            <>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {chat.map((c, i) => <div key={i} className={`max-w-[92%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed ${c.from === "eu" ? "ml-auto bg-foreground text-background" : "border border-border bg-background/70 text-foreground"}`}>{c.text}</div>)}
                {busy && <div className="flex gap-1 px-2 py-1">{[0, 1, 2].map((d) => <motion.span key={d} animate={{ opacity: [0.2, 1, 0.2] }} transition={{ repeat: Infinity, duration: 1, delay: d * 0.15 }} className="h-1.5 w-1.5 rounded-full bg-[#8e8e93]" />)}</div>}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">{["120 m², 3 quartos, 1 suíte, varanda", "Adicione escritório", "Aumente a sala", "Cozinha fechada"].map((x) => <button key={x} onClick={() => setDraft(x)} className="rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground/75 hover:bg-secondary">{x}</button>)}</div>
              <form onSubmit={(e) => { e.preventDefault(); sendChat(); }} className="mt-2 flex h-10 items-center gap-1 rounded-full border border-border bg-background/70 pl-3 pr-1">
                <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ex.: 3 quartos, 2 suítes, lavabo" aria-label="Descrição da planta" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
                <button disabled={!draft.trim() || busy} className="grid h-8 w-8 place-items-center rounded-full bg-foreground text-background disabled:opacity-30" aria-label="Enviar"><ArrowLeft className="h-4 w-4 rotate-180" /></button>
              </form>
            </>
          )}
          {src === "programa" && (
            <div className="space-y-3 overflow-y-auto">
              {([["area", "Área útil", 35, 320, " m²"], ["quartos", "Quartos", 1, 5, ""], ["suites", "Suítes", 0, 5, ""], ["banhos", "Banheiros", 1, 6, ""]] as const).map(([k, l, mn, mx, suf]) => (
                <label key={k} className="block"><span className="flex justify-between text-[12.5px] text-muted-foreground"><span>{l}</span><b className="text-foreground num">{prog[k]}{suf}</b></span>
                  <input type="range" min={mn} max={k === "suites" ? prog.quartos : mx} value={prog[k]} onChange={(e) => setProg((p) => ({ ...p, [k]: Number(e.target.value) }))} className="mt-1 w-full accent-[#15120f] dark:accent-[#d1d1d6]" /></label>
              ))}
              <div className="flex flex-wrap gap-1.5">
                {(["integrado", "tradicional"] as const).map((k) => <button key={k} onClick={() => setProg((p) => ({ ...p, layout: k }))} className={pill(prog.layout === k)}>{k === "integrado" ? "Integrada" : "Fechada"}</button>)}
                <button onClick={() => setProg((p) => ({ ...p, varanda: !p.varanda }))} className={pill(prog.varanda)}>Varanda</button>
              </div>
              <button disabled={busy} onClick={() => generate(prog, [], undefined)} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-[13.5px] font-semibold text-background disabled:opacity-60"><Wand2 className="h-4 w-4" />Desenhar esboço</button>
            </div>
          )}
          {src === "importar" && (
            <div className="space-y-3">
              <label className="grid cursor-pointer place-items-center gap-1.5 rounded-2xl border border-dashed border-border bg-background/60 px-3 py-6 text-center hover:border-foreground/40">
                {file ? <img src={file} alt="" className="h-28 w-full rounded-xl object-cover" /> : <><Upload className="h-5 w-5 text-muted-foreground" /><span className="text-[13px] font-medium">Envie a planta</span><span className="text-[11.5px] text-muted-foreground">JPG ou PNG</span></>}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setFile(URL.createObjectURL(f)); e.target.value = ""; }} />
              </label>
              <button disabled title={GERACAO_EM_BREVE} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-[13.5px] font-semibold text-background disabled:opacity-40"><ScanLine className="h-4 w-4" />Vetorizar · em breve</button>
              <p className="text-[11.5px] text-muted-foreground">A imagem fica como fundo do editor para você desenhar por cima. A vetorização automática ainda não está disponível.</p>
            </div>
          )}
        </div>

        {/* Centro: editor */}
        <div className={`${card} relative min-h-0 overflow-hidden p-2`}>
          <div className="absolute left-3 top-3 z-10"><AIBadge /></div>
          <svg ref={svgRef} viewBox={`0 0 ${W * S + pad * 2} ${D * S + pad * 2}`} className="h-full w-full touch-none select-none" role="application" aria-label="Editor de planta. Arraste para mover, canto para redimensionar, setas para ajustar, Delete para remover."
            onPointerMove={(e) => { const d = drag.current; if (!d) return; const p = toM(e); const dx = snap(p.x - d.sx), dy = snap(p.y - d.sy); setRooms((rs) => rs.map((r) => (r.id !== d.id ? r : d.mode === "move" ? { ...r, x: Math.max(0, d.r.x + dx), y: Math.max(0, d.r.y + dy) } : { ...r, w: Math.max(1, d.r.w + dx), h: Math.max(1, d.r.h + dy) }))); }}
            onPointerUp={() => { if (drag.current) { setHist((h) => [...h.slice(-30), rooms.map((r) => (r.id === drag.current!.id ? drag.current!.r : r))]); drag.current = null; } }}
            onPointerDown={(e) => { if (e.target === e.currentTarget) setSel(null); }}>
            <defs><pattern id="fp-grid" width={S / 2} height={S / 2} patternUnits="userSpaceOnUse"><path d={`M ${S / 2} 0 L 0 0 0 ${S / 2}`} fill="none" stroke="#15120f" strokeOpacity=".06" /></pattern></defs>
            <rect width="100%" height="100%" fill="#fbf9f5" />
            {file && src === "importar" && <image href={file} x={pad} y={pad} width={W * S} height={D * S} opacity={0.18} preserveAspectRatio="xMidYMid slice" />}
            <rect x={pad} y={pad} width={W * S} height={D * S} fill="url(#fp-grid)" />
            <g transform={`translate(${pad} ${pad})`} fontFamily="Inter, system-ui, sans-serif">
              {rooms.map((r) => {
                const on = r.id === sel;
                return (
                  <g key={r.id} onPointerDown={(e) => { e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); setSel(r.id); const p = toM(e); drag.current = { id: r.id, mode: "move", sx: p.x, sy: p.y, r }; }} className="cursor-move">
                    <rect x={r.x * S} y={r.y * S} width={r.w * S} height={r.h * S} fill={FILL[r.kind]} stroke={on ? "#8e8e93" : "#15120f"} strokeWidth={on ? 4 : 3} />
                    <text x={(r.x + r.w / 2) * S} y={(r.y + r.h / 2) * S - 2} textAnchor="middle" fontSize={Math.min(14, (r.w * S) / 6)} fontWeight={600} fill="#15120f" pointerEvents="none">{r.name}</text>
                    <text x={(r.x + r.w / 2) * S} y={(r.y + r.h / 2) * S + 13} textAnchor="middle" fontSize={11} fill="#7a6f63" pointerEvents="none">{(r.w * r.h).toFixed(1).replace(".", ",")} m²{dims ? ` · ${r.w.toFixed(2).replace(".", ",")}×${r.h.toFixed(2).replace(".", ",")}` : ""}</text>
                    {on && <rect x={(r.x + r.w) * S - 8} y={(r.y + r.h) * S - 8} width={16} height={16} rx={4} fill="#8e8e93" stroke="#fff" strokeWidth={2} className="cursor-nwse-resize"
                      onPointerDown={(e) => { e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); const p = toM(e); drag.current = { id: r.id, mode: "size", sx: p.x, sy: p.y, r }; }} />}
                  </g>
                );
              })}
              {dims && <g fontSize={11} fill="#7a6f63"><text x={(W * S) / 2} y={-10} textAnchor="middle">{W.toFixed(2).replace(".", ",")} m</text><text x={-10} y={(D * S) / 2} textAnchor="middle" transform={`rotate(-90 -10 ${(D * S) / 2})`}>{D.toFixed(2).replace(".", ",")} m</text></g>}
            </g>
          </svg>
          <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-muted-foreground">Arraste para mover · canto dourado redimensiona · setas ajustam 25 cm · Delete remove · Ctrl+Z desfaz</p>
        </div>

        {/* Direita: cômodos */}
        <div className={`${card} flex min-h-0 flex-col overflow-hidden p-3`}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Adicionar cômodo</p>
          <div className="mt-2 grid grid-cols-2 gap-1">{PRESETS.map((p) => <button key={p.name} onClick={() => addRoom(p)} className="h-8 rounded-lg border border-border text-[12px] font-medium hover:bg-secondary">+ {p.name}</button>)}</div>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto border-t border-border pt-3">
            {selected ? (
              <div className="space-y-2">
                <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Cômodo</p>
                <input value={selected.name} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === sel ? { ...r, name: e.target.value } : r)))} aria-label="Nome do cômodo" className="h-9 w-full rounded-lg border border-border bg-background/70 px-2.5 text-[13px] outline-none" />
                <div className="grid grid-cols-2 gap-1.5">
                  {(["w", "h"] as const).map((k) => <label key={k} className="text-[11.5px] text-muted-foreground">{k === "w" ? "Largura (m)" : "Comprimento (m)"}<input type="number" step={0.25} min={1} value={selected[k]} onChange={(e) => patchSel({ [k]: Math.max(1, Number(e.target.value)) })} className="mt-0.5 h-9 w-full rounded-lg border border-border bg-background/70 px-2 text-[13px] text-foreground outline-none num" /></label>)}
                </div>
                <div className="flex flex-wrap gap-1">{(["social", "intimo", "servico", "externo"] as const).map((k) => <button key={k} onClick={() => patchSel({ kind: k })} className={`h-7 rounded-full border px-2.5 text-[11px] ${selected.kind === k ? "border-foreground bg-foreground text-background" : "border-border"}`}>{{ social: "Social", intimo: "Íntimo", servico: "Serviço", externo: "Externo" }[k]}</button>)}</div>
                <p className="text-[12px] text-muted-foreground num">{(selected.w * selected.h).toFixed(1).replace(".", ",")} m²</p>
                <button onClick={() => { commit(rooms.filter((r) => r.id !== sel)); setSel(null); }} className="h-9 w-full rounded-lg border border-destructive/40 text-[12.5px] font-medium text-destructive hover:bg-destructive/5">Remover cômodo</button>
              </div>
            ) : (
              <ul className="space-y-1 text-[12.5px]">{rooms.map((r) => <li key={r.id}><button onClick={() => setSel(r.id)} className="flex w-full justify-between rounded-lg px-2 py-1.5 hover:bg-secondary"><span>{r.name}</span><span className="text-muted-foreground num">{(r.w * r.h).toFixed(1).replace(".", ",")} m²</span></button></li>)}</ul>
            )}
          </div>
          <button onClick={() => { commit([]); setSel(null); }} className="mt-2 h-8 rounded-lg text-[12px] text-muted-foreground hover:text-foreground">Começar do zero</button>
        </div>
      </div>
    </div>
  );
};

/* ───────────── Mobília 3D ───────────── */
const TYPES = [
  { id: "sofa", l: "Sofá", d: [220, 95, 82] },
  { id: "poltrona", l: "Poltrona", d: [80, 85, 90] },
  { id: "mesa", l: "Mesa de jantar", d: [180, 90, 76] },
  { id: "cama", l: "Cama", d: [198, 208, 110] },
  { id: "armario", l: "Armário", d: [160, 60, 230] },
  { id: "rack", l: "Rack", d: [200, 45, 55] },
] as const;
const FINISH = [["Linho cru", "sepia(.25) saturate(.7) brightness(1.08)"], ["Couro conhaque", "sepia(.6) saturate(1.4) hue-rotate(-10deg)"], ["Grafite", "grayscale(.9) brightness(.75)"], ["Natural", "none"]] as const;

export const Furniture3DTool = ({ onBack }: { onBack: () => void }) => {
  const { toast } = useToast();
  const [src, setSrc] = useState<"tipo" | "foto">("tipo");
  const [type, setType] = useState<(typeof TYPES)[number]["id"]>("sofa");
  const t = TYPES.find((x) => x.id === type)!;
  const [w, setW] = useState<number>(t.d[0]), [d, setD] = useState<number>(t.d[1]), [h, setH] = useState<number>(t.d[2]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [finish, setFinish] = useState(0);

  const pickType = (id: (typeof TYPES)[number]["id"]) => { const x = TYPES.find((y) => y.id === id)!; setType(id); setW(x.d[0]); setD(x.d[1]); setH(x.d[2]); };
  const generate = () => toast({ title: "Mobília 3D", description: GERACAO_EM_BREVE });
  const Range = ({ l, v, set }: { l: string; v: number; set: (n: number) => void }) => (
    <label className="block"><span className="flex justify-between text-[12.5px] text-muted-foreground"><span>{l}</span><b className="text-foreground num">{v} cm</b></span><input type="range" min={30} max={300} value={v} onChange={(e) => set(Number(e.target.value))} className="mt-1 w-full accent-[#15120f] dark:accent-[#d1d1d6]" /></label>
  );

  return (
    <div className="mx-auto max-w-[1180px] pb-10 pt-6">
      <Header title="Mobília 3D" sub="Transforme uma foto ou um tipo de móvel em um modelo 3D com medidas reais." onBack={onBack} />
      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className={`${card} space-y-4 p-5`}>
          <div className="flex gap-1.5"><button onClick={() => setSrc("tipo")} className={pill(src === "tipo")}><Sofa className="h-3.5 w-3.5" /> Por tipo</button><button onClick={() => setSrc("foto")} className={pill(src === "foto")}><Upload className="h-3.5 w-3.5" /> Por foto</button></div>
          {src === "tipo" ? (
            <div className="grid grid-cols-3 gap-1.5">{TYPES.map((x) => <button key={x.id} onClick={() => pickType(x.id)} className={`rounded-xl border px-2 py-2.5 text-[12.5px] font-medium ${type === x.id ? "border-foreground bg-foreground text-background" : "border-border hover:bg-secondary"}`}>{x.l}</button>)}</div>
          ) : (
            <label className="grid cursor-pointer place-items-center gap-1.5 rounded-2xl border border-dashed border-border bg-background/60 p-4 text-center hover:border-foreground/40">
              {photo ? <img src={photo} alt="" className="h-28 w-full rounded-xl object-cover" /> : <><Upload className="h-5 w-5 text-muted-foreground" /><span className="text-[13px] font-medium">Foto do móvel</span><span className="text-[11.5px] text-muted-foreground">Fundo limpo, de frente ou em 3/4</span></>}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto(URL.createObjectURL(f)); e.target.value = ""; }} />
            </label>
          )}
          <Range l="Largura" v={w} set={setW} /><Range l="Profundidade" v={d} set={setD} /><Range l="Altura" v={h} set={setH} />
          <div><p className="mb-1.5 text-[12.5px] text-muted-foreground">Acabamento</p><div className="flex flex-wrap gap-1.5">{FINISH.map(([l], i) => <button key={l} onClick={() => setFinish(i)} className={pill(finish === i)}>{l}</button>)}</div></div>
          <button onClick={generate} title={GERACAO_EM_BREVE} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-[14px] font-semibold text-background opacity-60"><Box className="h-4 w-4" />Gerar modelo 3D · em breve</button>
        </div>
        <div className={`${card} p-4`}>
          {/* Sem worker de modelo 3D: estado vazio honesto. O .glb e "Meus móveis 3D"
              (studio_moveis_autorais) entram quando a geração existir. */}
          <div className="grid h-[460px] place-items-center rounded-[20px] bg-[radial-gradient(ellipse_at_50%_35%,hsl(var(--background)),hsl(var(--secondary)))] text-center">
            <div className="max-w-[320px] px-4">
              {src === "foto" && photo ? <img src={photo} alt="Foto enviada do móvel" className="mx-auto mb-3 h-32 rounded-xl object-cover" /> : <Box className="mx-auto h-8 w-8 text-muted-foreground" />}
              <p className="mt-2 text-[13px] text-muted-foreground">{GERACAO_EM_BREVE} O modelo de {t.l.toLowerCase()} ({w}×{d}×{h} cm, {FINISH[finish][0].toLowerCase()}) vai aparecer aqui, pronto para girar.</p>
              <Link to="/dashboard?tab=furniture" className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-foreground px-3 text-[12.5px] font-medium text-background"><Store className="h-3.5 w-3.5" /> Vender no marketplace</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
