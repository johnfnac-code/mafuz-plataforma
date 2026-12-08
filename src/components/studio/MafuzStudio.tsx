import { IconFolder } from "@/components/ui/icon-folder";
import { useDark } from "@/hooks/useDark";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ImageIcon, Film, Orbit, Box, ArrowLeft, ArrowRight, Check, Upload, Camera, Library, Plus, X, Play, Pause, ChevronUp, ChevronDown, Move3d, MapPin, Download, Send, Trash2, LayoutGrid, SunMedium, Ruler, Music2, RotateCw, Aperture as Wand2 } from "lucide-react";
import { OrbMark as Sparkles } from "@/components/ui/orb-mark";
import type { Property } from "@/data/properties";
import { DEMO_LISTINGS_ON, demoProperties } from "@/data/demoProperties";
import { useAuth } from "@/contexts/AuthContext";
import { GERACAO_EM_BREVE } from "@/lib/communityMedia";
import { enhanceStudioPhoto, fetchMyStudioProperties, publicarNoAnuncio } from "@/lib/g3Studio";
import { DEMO_IMG, preencherCapasDoStudio } from "@/data/demoAssets";
import { listarCriacoes, salvarCriacao, apagarCriacao } from "@/lib/studio/biblioteca";
import { STUDIO_VIDEO, STUDIO_POSTER } from "@/data/heroMedia";
import { useToast } from "@/hooks/use-toast";
import { FloorPlanTool, Furniture3DTool } from "@/components/studio/StudioExtras";
import { TiltedGridHero } from "@/components/ui/tilted-grid-hero";

/**
 * MAFUZ Studio: o WS Studio da Windoor trazido para a MAFUZ, com o mesmo
 * fluxo e o mesmo visual:
 *   tipo (imagem · vídeo · tour 360 · tour 3D) → origem (imóvel do estoque da
 *   MAFUZ, fotos novas ou câmera guiada) → fotos (+ planta 2D) → ajustes →
 *   resultado, que vai para a Biblioteca e pode ser publicado no anúncio.
 *
 * Imagem: gerada de verdade pelo servidor da Gabi (OpenAI Images), a mesma do
 * Studio de fotos; publicar troca a foto no site e guarda a original.
 * Vídeo, tour 360 e tour 3D: prévia montada com as fotos escolhidas; a geração
 * com IA entra com a integração Higgsfield. Sem créditos: o uso é da equipe.
 * Biblioteca no próprio aparelho (IndexedDB). O original nunca é alterado.
 */

type Mode = "image" | "video" | "tour360" | "tour3d";
type Step = "origem" | "fotos" | "ajustes" | "resultado";
type Creation = { id: string; mode: Mode; title: string; cover: string; photos: string[]; createdAt: string; settings: Record<string, unknown> };

const MODES: { id: Mode; short: string; label: string; desc: string; cost: number; Icon: typeof ImageIcon; img: string }[] = [
  { id: "image", short: "Luz, cor e home staging", label: "Imagem", desc: "Luz, cor, perspectiva e home staging — o original sempre guardado.", cost: 1, Icon: ImageIcon, img: DEMO_IMG.aptInterior },
  { id: "video", short: "Filme a partir das fotos", label: "Vídeo", desc: "Um filme do imóvel a partir das fotos, com trilha e texto.", cost: 4, Icon: Film, img: DEMO_IMG.heroTwilight },
  { id: "tour360", short: "Panorâmicas por ambiente", label: "Tour 360", desc: "Panorâmicas por ambiente, ligadas em um passeio.", cost: 6, Icon: Orbit, img: DEMO_IMG.heroApartment },
  { id: "tour3d", short: "Navegável, com planta", label: "Tour 3D", desc: "O imóvel navegável em 3D — por fotos, câmera guiada e planta.", cost: 12, Icon: Box, img: DEMO_IMG.villa },
];
/** Camada de passeio (tour 360 e tour 3D) desativada temporariamente. */
const PAUSADOS = new Set<Mode>(["tour360", "tour3d"]);
const AVISO_PAUSA = { title: "Passeio 3D temporariamente desativado", description: "A camada de walkthrough volta em uma próxima etapa. Imagem e vídeo seguem disponíveis." };
const STEPS: { id: Step; label: string }[] = [
  { id: "origem", label: "Origem" }, { id: "fotos", label: "Fotos" }, { id: "ajustes", label: "Ajustes" }, { id: "resultado", label: "Resultado" },
];

const ENHANCE = [
  { id: "luz", l: "Mais luz natural" }, { id: "perspectiva", l: "Corrigir perspectiva" }, { id: "ruido", l: "Reduzir ruído" },
  { id: "ceu", l: "Céu limpo" }, { id: "retirar", l: "Retirar mobiliário" }, { id: "staging", l: "Home staging" },
];
const STYLES = ["Contemporâneo", "Minimalista", "Natural", "Clássico", "Industrial"];
const TRACKS = ["Ambiente calmo", "Piano moderno", "Acústico leve", "Sem trilha"];
const ROOMS = ["Sala", "Cozinha", "Suíte", "Varanda", "Banheiro", "Área externa", "Quarto", "Lavabo"];
const CAPTURE_POINTS = ["Centro da sala", "Gire 45° à direita", "Canto da janela", "Porta de entrada", "Corredor", "Cozinha · bancada", "Suíte · centro", "Varanda", "Banheiro", "Ponto final · vista geral"];

const card = "glass-surface rounded-[24px]";
const pill = (on: boolean) => `inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${on ? "border-foreground bg-foreground text-background" : "border-border text-foreground/80 hover:bg-secondary"}`;

/* ───────────── visualizadores do resultado ───────────── */
const BeforeAfter = ({ src, filter, after }: { src: string; filter: string; after?: string }) => {
  const [x, setX] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const move = (cx: number) => { const r = ref.current!.getBoundingClientRect(); setX(Math.min(100, Math.max(0, ((cx - r.left) / r.width) * 100))); };
  return (
    <div ref={ref} className="relative aspect-[16/10] cursor-ew-resize select-none overflow-hidden rounded-[20px]" onPointerMove={(e) => e.buttons && move(e.clientX)} onPointerDown={(e) => move(e.clientX)}>
      <img src={after ?? src} alt="Aprimorada" className="absolute inset-0 h-full w-full object-cover" style={after ? undefined : { filter }} draggable={false} />
      <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}>
        <img src={src} alt="Original" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      </div>
      <div className="absolute inset-y-0 w-px bg-white shadow-[0_0_12px_rgba(0,0,0,.4)]" style={{ left: `${x}%` }}>
        <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-[#111] shadow-lg"><Move3d className="h-4 w-4" /></span>
      </div>
      <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white keep-white">Original</span>
      <span className="absolute right-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white keep-white">Aprimorada</span>
    </div>
  );
};

const VideoPlayer = ({ photos, ratio, title }: { photos: string[]; ratio: string; title: string }) => {
  const [i, setI] = useState(0);
  const [play, setPlay] = useState(true);
  useEffect(() => { if (!play) return; const t = setInterval(() => setI((v) => (v + 1) % photos.length), 2600); return () => clearInterval(t); }, [play, photos.length]);
  const aspect = ratio === "9:16" ? "aspect-[9/16] max-h-[560px]" : ratio === "1:1" ? "aspect-square max-h-[560px]" : "aspect-video";
  return (
    <div className={`relative mx-auto overflow-hidden rounded-[20px] bg-black ${aspect}`}>
      <AnimatePresence>
        <motion.img key={i} src={photos[i]} alt="" initial={{ opacity: 0, scale: 1.12 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ opacity: { duration: 0.9 }, scale: { duration: 3.2, ease: "linear" } }} className="absolute inset-0 h-full w-full object-cover" />
      </AnimatePresence>
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />
      {i === 0 && <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="font-editorial absolute inset-x-6 bottom-16 text-[28px] leading-tight text-white keep-white">{title}</motion.p>}
      <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 keep-white">
        <button onClick={() => setPlay((v) => !v)} className="grid h-9 w-9 place-items-center rounded-full bg-white/90 text-[#111]">{play ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
        <div className="flex flex-1 gap-1">{photos.map((_, k) => <span key={k} className={`h-1 flex-1 rounded-full ${k <= i ? "bg-white" : "bg-white/30"}`} />)}</div>
        <span className="text-[11px] text-white/80">MAFUZ</span>
      </div>
    </div>
  );
};

const PanoViewer = ({ photos, rooms }: { photos: string[]; rooms: string[] }) => {
  const [k, setK] = useState(0);
  const [x, setX] = useState(0);
  const drag = useRef<number | null>(null);
  return (
    <div>
      <div className="relative aspect-[16/9] cursor-grab overflow-hidden rounded-[20px] bg-black active:cursor-grabbing"
        onPointerDown={(e) => { drag.current = e.clientX - x; }} onPointerMove={(e) => { if (drag.current !== null) setX(e.clientX - drag.current); }} onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}>
        <div className="absolute inset-y-0 flex" style={{ transform: `translateX(${(x % 1200) - 1200}px)` }}>
          {[0, 1, 2].map((r) => <img key={r} src={photos[k]} alt="" draggable={false} className="h-full w-[1200px] max-w-none object-cover" style={{ transform: r % 2 ? "scaleX(-1)" : undefined }} />)}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.45))]" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white keep-white"><RotateCw className="h-3 w-3" /> Arraste para olhar em volta</span>
        {photos.length > 1 && (
          <button onClick={() => setK((v) => (v + 1) % photos.length)} className="absolute right-[18%] top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full border-2 border-white/80 bg-white/20 text-white backdrop-blur keep-white" title="Ir para o próximo ambiente"><ArrowRight className="h-5 w-5" /></button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {photos.map((p, i) => <button key={i} onClick={() => setK(i)} className={pill(i === k)}>{rooms[i] ?? `Ambiente ${i + 1}`}</button>)}
      </div>
    </div>
  );
};

export const DollHouse = ({ photos, plan }: { photos: string[]; plan: string | null }) => {
  const [rot, setRot] = useState({ x: -18, y: 32 });
  const drag = useRef<{ x: number; y: number; rx: number; ry: number } | null>(null);
  const walls = [0, 1, 2, 3].map((i) => photos[i % photos.length]);
  const S = 260;
  return (
    <div className="relative grid aspect-[16/10] cursor-grab place-items-center overflow-hidden rounded-[20px] bg-[radial-gradient(ellipse_at_50%_30%,#2a2620,#0e0d0c)] [perspective:1100px] active:cursor-grabbing"
      onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, rx: rot.x, ry: rot.y }; }}
      onPointerMove={(e) => { if (drag.current) setRot({ x: Math.max(-60, Math.min(10, drag.current.rx - (e.clientY - drag.current.y) * 0.3)), y: drag.current.ry + (e.clientX - drag.current.x) * 0.4 }); }}
      onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}>
      <div className="relative [transform-style:preserve-3d]" style={{ width: S, height: S * 0.62, transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)` }}>
        {/* piso com a planta */}
        <div className="absolute inset-0 grid place-items-center rounded-sm border border-[#d1d1d6]/40" style={{ width: S, height: S, top: -(S - S * 0.62) / 2, transform: `rotateX(90deg) translateZ(${-S * 0.31}px)`, background: plan ? `center/cover url(${plan})` : "repeating-linear-gradient(0deg,#3a332a 0 14px,#332d25 14px 28px)" }}>
          {!plan && <span className="text-[10px] tracking-[0.2em] text-[#d1d1d6]/70">PLANTA</span>}
        </div>
        {walls.map((w, i) => (
          <div key={i} className="absolute left-0 top-0 overflow-hidden border border-white/10" style={{ width: S, height: S * 0.62, transform: `rotateY(${i * 90}deg) translateZ(${S / 2}px)`, backfaceVisibility: "hidden" }}>
            <img src={w} alt="" className="h-full w-full object-cover opacity-90" draggable={false} />
          </div>
        ))}
      </div>
      <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white keep-white"><Move3d className="h-3 w-3" /> Arraste para girar a maquete</span>
      <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white keep-white">{plan ? "Com planta 2D · medidas calibradas" : "Sem planta · medidas estimadas"}</span>
    </div>
  );
};

/* ───────────── assistente de câmera (tour 3D) ───────────── */
const CameraGuide = ({ onClose, onDone }: { onClose: () => void; onDone: (shots: string[]) => void }) => {
  const video = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);
  const [shots, setShots] = useState<string[]>([]);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices?.getUserMedia?.({ video: { facingMode: "environment" }, audio: false })
      .then((s) => { stream = s; if (video.current) { video.current.srcObject = s; setLive(true); } })
      .catch(() => setLive(false));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, []);
  // Só captura com câmera de verdade: sem câmera, não há foto (antes caía em fotos de exemplo).
  const capture = () => {
    if (!live || !video.current) return;
    const c = document.createElement("canvas");
    c.width = video.current.videoWidth || 1280; c.height = video.current.videoHeight || 720;
    c.getContext("2d")?.drawImage(video.current, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", 0.8);
    setFlash(true); setTimeout(() => setFlash(false), 140);
    setShots((s) => [...s, url]);
  };
  const next = CAPTURE_POINTS[Math.min(shots.length, CAPTURE_POINTS.length - 1)];
  const pct = Math.min(100, (shots.length / CAPTURE_POINTS.length) * 100);
  const done = shots.length >= 6;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] bg-black text-white keep-white">
      <video ref={video} autoPlay playsInline muted className={`absolute inset-0 h-full w-full object-cover ${live ? "" : "opacity-0"}`} />
      {flash && <div className="absolute inset-0 bg-white" />}
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/70" />
      {/* retícula de nível */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="relative h-56 w-56">
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90"><circle cx="50" cy="50" r="46" stroke="rgba(255,255,255,.25)" strokeWidth="2" fill="none" /><circle cx="50" cy="50" r="46" stroke="#d1d1d6" strokeWidth="2.5" fill="none" strokeDasharray={`${pct * 2.89} 289`} strokeLinecap="round" /></svg>
          <div className="absolute inset-[38%] rounded-full border-2 border-white/80" />
          <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white/20" /><div className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-white/20" />
        </div>
      </div>
      <div className="absolute inset-x-0 top-0 flex items-start justify-between p-5">
        <div>
          <p className="text-[12px] uppercase tracking-[0.16em] text-white/60">Captura guiada · Tour 3D</p>
          <p className="mt-1 text-[22px] font-medium">Próximo ponto: <span className="text-[#d1d1d6]">{next}</span></p>
          <p className="mt-1 max-w-md text-[13px] text-white/70">Segure o celular na altura do peito, na vertical. Gire devagar e mantenha o círculo no centro.</p>
          {!live && <p className="mt-2 inline-block rounded-full bg-white/10 px-3 py-1 text-[11px] text-white/80">Câmera indisponível neste aparelho ou sem permissão. Envie as fotos pelo upload.</p>}
        </div>
        <button onClick={onClose} aria-label="Fechar" className="grid h-11 w-11 place-items-center rounded-full bg-white/15 backdrop-blur"><X className="h-5 w-5" /></button>
      </div>
      <div className="absolute inset-x-0 bottom-0 p-5">
        <div className="mb-4 flex gap-2 overflow-x-auto scrollbar-hide">
          {CAPTURE_POINTS.map((pnt, i) => (
            <span key={pnt} className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] ${i < shots.length ? "bg-[#d1d1d6] text-[#1a1612]" : i === shots.length ? "border border-[#d1d1d6] text-white" : "bg-white/10 text-white/60"}`}>{i < shots.length && <Check className="mr-1 inline h-3 w-3" />}{pnt}</span>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <div className="flex -space-x-3">{shots.slice(-4).map((s, i) => <img key={i} src={s} alt="" className="h-12 w-12 rounded-xl border-2 border-black object-cover" />)}</div>
          <button onClick={capture} disabled={!live} aria-label="Capturar ponto" className="grid h-20 w-20 place-items-center rounded-full border-4 border-white/80 disabled:opacity-30"><span className="h-14 w-14 rounded-full bg-white" /></button>
          <button onClick={() => onDone(shots)} disabled={!done} className="h-11 rounded-full bg-[#d1d1d6] px-5 text-[14px] font-semibold text-[#1a1612] disabled:opacity-40">Concluir ({shots.length})</button>
        </div>
      </div>
    </motion.div>
  );
};

/* ───────────── Studio ───────────── */

/** Três folhas pequenas sobre o título (rodada 19): a central à frente das
 * laterais; ao passar o mouse elas se abrem em leque e acompanham o ponteiro. */
const StudioSheets = ({ imgs }: { imgs: string[] }) => {
  const [open, setOpen] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const sheet = (src: string, i: number) => {
    const side = i - 1; // -1, 0, 1
    const rot = side * (open ? 16 : 9), x = side * (open ? 40 : 24), y = side === 0 ? (open ? -6 : 0) : (open ? 4 : 6);
    return (
      <motion.span key={i} animate={{ rotate: rot, x, y, scale: side === 0 ? 1 : 0.9 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}
        className={`absolute left-1/2 top-0 -ml-[26px] block h-[66px] w-[52px] overflow-hidden rounded-[9px] border-[3px] border-white bg-white shadow-[0_14px_28px_-12px_rgba(21,18,15,.45)] dark:border-[#f4efe6] ${side === 0 ? "z-10" : "z-0"}`}>
        <img src={src} alt="" className="h-full w-full object-cover" draggable={false} />
        {side === 0 && <span className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/25 to-transparent" />}
      </motion.span>
    );
  };
  return (
    <motion.div aria-hidden="true" onMouseEnter={() => setOpen(true)} onMouseLeave={() => { setOpen(false); setTilt({ x: 0, y: 0 }); }}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTilt({ x: ((e.clientY - r.top) / r.height - 0.5) * -14, y: ((e.clientX - r.left) / r.width - 0.5) * 18 }); }}
      onClick={() => setOpen((v) => !v)} animate={{ rotateX: tilt.x, rotateY: tilt.y }} transition={{ type: "spring", stiffness: 200, damping: 18 }}
      className="relative h-[74px] w-[160px] cursor-pointer [transform-style:preserve-3d] [perspective:600px]">
      {[0, 2, 1].map((i) => sheet(imgs[i], i))}
    </motion.div>
  );
};

const MafuzStudio = () => {
  const dark = useDark();
  const { toast } = useToast();
  const { user } = useAuth();
  const [view, setView] = useState<"criar" | "biblioteca" | "planta" | "mobilia">("criar");
  const [mode, setMode] = useState<Mode | null>(null);
  const [step, setStep] = useState<Step>("origem");
  const [catalog, setCatalog] = useState<Property[]>(DEMO_LISTINGS_ON ? demoProperties : []);
  const [prop, setProp] = useState<Property | null>(null);
  const [uploads, setUploads] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [plan, setPlan] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [enh, setEnh] = useState<string[]>(["luz", "perspectiva"]);
  const [style, setStyle] = useState(STYLES[0]);
  const [prompt, setPrompt] = useState("");
  const [video, setVideo] = useState({ duration: 30, ratio: "16:9", track: TRACKS[0], title: "" });
  const [rooms, setRooms] = useState<string[]>([]);
  const [quality, setQuality] = useState("Alta");
  const [libFilter, setLibFilter] = useState<Mode | "all">("all");
  const [openItem, setOpenItem] = useState<Creation | null>(null);
  const [q, setQ] = useState("");
  // Duas opções de hero para comparar ao vivo (rodada 16): A = vídeo; B = chat em vidro central.
  // Rodada 25: a Hero B é a definitiva (a A, com vídeo, saiu).
  const heroVar = "B" as "A" | "B";
  const [chat, setChat] = useState<{ role: "user" | "ai"; text: string; thumbs?: string[] }[]>([]);
  const [draft, setDraft] = useState("");
  const [attach, setAttach] = useState<string[]>([]);
  const [comFilter, setComFilter] = useState<"all" | "video" | "image" | "tour3d">("all");

  // Fora da prévia: só os imóveis do próprio usuário (properties.user_id).
  const [catalogLoading, setCatalogLoading] = useState(!DEMO_LISTINGS_ON);
  useEffect(() => {
    if (DEMO_LISTINGS_ON || !user) { setCatalogLoading(false); return; }
    setCatalogLoading(true);
    fetchMyStudioProperties(user.id).then((c) => { preencherCapasDoStudio(c.map((p) => p.image).filter(Boolean)); setCatalog(c); }).catch(() => setCatalog([])).finally(() => setCatalogLoading(false));
  }, [user]);

  const m = MODES.find((x) => x.id === mode);
  const pool = useMemo(() => [...(prop?.images ?? []), ...uploads], [prop, uploads]);
  const chosen = selected.length ? selected : pool.slice(0, 1);
  const filter = useMemo(() => {
    let f = "";
    if (enh.includes("luz")) f += " brightness(1.12)";
    if (enh.includes("ruido")) f += " contrast(1.06)";
    if (enh.includes("ceu") || enh.includes("staging")) f += " saturate(1.18)";
    if (enh.includes("perspectiva")) f += " contrast(1.04)";
    return f || "brightness(1.05)";
  }, [enh]);

  const reset = () => { setPreview(false); setPublicado(false); setSalvo(false); setMode(null); setStep("origem"); setProp(null); setUploads([]); setSelected([]); setPlan(null); setResult(null); setGenError(null); };
  const pick = (id: Mode) => { if (PAUSADOS.has(id)) { toast(AVISO_PAUSA); return; } reset(); setMode(id); setView("criar"); };
  const onFiles = (files: FileList | null, target: "photos" | "plan") => {
    if (!files?.length) return;
    const urls = Array.from(files).map((f) => URL.createObjectURL(f));
    if (target === "plan") setPlan(urls[0]); else { setUploads((u) => [...u, ...urls]); setSelected((s) => [...s, ...urls]); }
  };
  /** Atalho do Studio: lê o pedido por palavras-chave (no navegador, sem IA) e abre o fluxo certo já preenchido. */
  const send = (text: string) => {
    const t = text.trim();
    if (!t && !attach.length) return;
    const lower = t.toLowerCase();
    const md0: Mode = /360|panor[aâ]m/.test(lower) ? "tour360" : /\b3d\b|maquete|dollhouse|tour/.test(lower) ? "tour3d" : /v[ií]deo|reels|filme|clipe|stories/.test(lower) ? "video" : "image";
    if (PAUSADOS.has(md0)) { toast(AVISO_PAUSA); return; }
    const md: Mode = md0;
    const found = catalog.find((p) => { const bairro = p.location.split(",")[0].toLowerCase(); return bairro.length > 3 && lower.includes(bairro); }) ?? null;
    const ratio = /vertical|reels|stories|9:16/.test(lower) ? "9:16" : /quadrad|feed|1:1/.test(lower) ? "1:1" : "16:9";
    const dur = Number(/(15|30|60)\s*(s|seg)/.exec(lower)?.[1] ?? 30);
    const st = STYLES.find((x) => lower.includes(x.toLowerCase()));
    const wantEnh = ENHANCE.filter((e) => ({ luz: /luz|clar|ilumin/, perspectiva: /perspectiva|torto|alinh/, ruido: /ru[ií]do|granul/, ceu: /c[eé]u/, retirar: /retir|tirar|esvazi/, staging: /staging|decor|mobili/ } as Record<string, RegExp>)[e.id].test(lower)).map((e) => e.id);
    const files = attach;
    setChat((c) => [...c, { role: "user", text: t || "Fotos anexadas", thumbs: files }]);
    setDraft(""); setAttach([]);
    const label = MODES.find((x) => x.id === md)!.label.toLowerCase();
    const extra = md === "video" ? ` em ${ratio}${ratio === "9:16" ? " (Reels)" : ""}, ${dur}s` : md === "image" && (st || wantEnh.length) ? ` com ${[...wantEnh.map((id) => ENHANCE.find((e) => e.id === id)!.l.toLowerCase()), st ? `estilo ${st.toLowerCase()}` : ""].filter(Boolean).join(", ")}` : "";
    const where = found ? ` do imóvel “${found.title}”` : files.length ? ` com as ${files.length} ${files.length === 1 ? "foto anexada" : "fotos anexadas"}` : "";
    const next = found || files.length ? "Separei as fotos — confira a seleção." : "Agora escolha de onde vêm as fotos.";
    {
      setChat((c) => [...c, { role: "ai", text: `Abrindo ${label}${where}${extra}. ${next}` }]);
      {
        setMode(md); setView("criar"); setResult(null); setGenError(null); setPlan(null);
        setProp(found); setUploads(files);
        setSelected(found ? found.images.slice(0, md === "image" ? 1 : 4) : files);
        setVideo((v) => ({ ...v, ratio, duration: dur }));
        if (st) setStyle(st);
        if (wantEnh.length) setEnh(st && !wantEnh.includes("staging") ? [...wantEnh, "staging"] : wantEnh);
        setPrompt(t);
        setStep(found || files.length ? "fotos" : "origem");
      }
    }
  };
  const toggleSel = (u: string) => setSelected((s) => (s.includes(u) ? s.filter((x) => x !== u) : [...s, u]));
  const stepIdx = STEPS.findIndex((s) => s.id === step);
  const canNext = step === "origem" ? !!prop || uploads.length > 0 : step === "fotos" ? chosen.length >= (mode === "image" ? 1 : 2) : true;

  const [rights, setRights] = useState(false);
  /* Geração: só a imagem tem worker (edge enhance-photo, limitada pela cota
     diária da conta). Vídeo, tour 360 e tour 3D: em breve. Nada de barra fingida. */
  const [result, setResult] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [preview, setPreview] = useState(false);
  const generate = async () => {
    if (!m || !rights) return;
    setStep("resultado"); setResult(null); setGenError(null); setPublicado(false); setSalvo(false);
    if (m.id !== "image") { setPreview(true); return; }
    setPreview(false); setGenerating(true);
    const r = await enhanceStudioPhoto(chosen[0], enh.includes("staging") || enh.includes("retirar") ? "stage" : "light", prop?.id, enh, style, prompt);
    setGenerating(false);
    if (r.ok && r.url) setResult(r.url); else setGenError(r.message ?? "Não foi possível aprimorar a foto.");
  };
  const [publicando, setPublicando] = useState(false);
  const [publicado, setPublicado] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const podePublicar = mode === "image" && !!result && !!prop && /^https?:/.test(chosen[0] ?? "");
  const publicar = async () => {
    if (!podePublicar || !prop || !result) return;
    setPublicando(true);
    const r = await publicarNoAnuncio(prop.id, chosen[0], result, user?.email || user?.id || "studio");
    setPublicando(false);
    if (r.ok) { setPublicado(true); toast({ title: "Publicada no anúncio", description: "A foto nova já aparece no site. A original fica guardada." }); }
    else toast({ title: "Não publicada", description: r.message, variant: "destructive" });
  };
  const salvarNaBiblioteca = async () => {
    if (!m) return;
    const fotos = mode === "image" ? (result ? [result] : []) : chosen;
    if (!fotos.length) return;
    const c: Creation = {
      id: crypto.randomUUID(), mode: m.id, title: prop?.title || video.title || `${m.label} · ${new Date().toLocaleDateString("pt-BR")}`,
      cover: fotos[0], photos: fotos, createdAt: new Date().toISOString(),
      settings: { original: mode === "image" ? chosen[0] : undefined, enh, style, ratio: video.ratio, rooms, plan, propertyId: prop?.id ?? null },
    };
    try { await salvarCriacao(c); setLibrary((l) => [c, ...l]); setSalvo(true); toast({ title: "Salvo na biblioteca" }); }
    catch { toast({ title: "Não foi possível salvar", description: "O navegador recusou o armazenamento local.", variant: "destructive" }); }
  };
  const baixar = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = result; a.download = `mafuz-studio-${Date.now()}.png`; a.click();
  };
  const [library, setLibrary] = useState<Creation[]>([]);
  useEffect(() => { listarCriacoes().then((l) => setLibrary(l as Creation[])); }, []);

  const Frame = ({ children, title, sub }: { children: ReactNode; title: string; sub?: string }) => (
    <div className={`${card} p-5 md:p-7`}>
      <h3 className="font-editorial text-[26px] leading-tight text-foreground">{title}</h3>
      {sub && <p className="mt-1 text-[14px] text-muted-foreground">{sub}</p>}
      <div className="mt-5">{children}</div>
    </div>
  );

  return (
    <div className="relative isolate overflow-hidden rounded-[32px] border border-border bg-background px-4 pb-10 pt-5 text-foreground md:px-8">
      {/* Fundo do Studio (rodada 25): quadriculado menor, como um estúdio de verdade.
          A parede sobe reta até a borda de cima do card; o chão foge em perspectiva. */}
      {!mode && view === "criar" && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px] overflow-hidden [mask-image:linear-gradient(to_bottom,#000_70%,transparent_100%)]">
          <div className="absolute inset-x-0 top-0 h-[300px] [background-image:linear-gradient(hsl(var(--foreground)/0.06)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--foreground)/0.06)_1px,transparent_1px)] [background-position:center_bottom] [background-size:28px_28px]" />
          <div className="absolute inset-x-0 top-[300px] h-px bg-foreground/[0.12]" />
          <div className="absolute inset-x-0 top-[300px] h-[340px] overflow-hidden [perspective:420px]">
            <div className="absolute inset-x-[-120%] top-0 h-[260%] origin-top [transform:rotateX(64deg)] [background-image:linear-gradient(hsl(var(--foreground)/0.07)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--foreground)/0.07)_1px,transparent_1px)] [background-position:center_top] [background-size:28px_28px]" />
          </div>
          <div className="absolute inset-x-0 top-[240px] h-[120px] bg-[radial-gradient(ellipse_at_50%_100%,hsl(var(--foreground)/0.05),transparent_70%)]" />
        </div>
      )}
      <div className="relative space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={() => { reset(); setView("criar"); }} className={`inline-flex items-center gap-2 text-[13px] font-semibold tracking-[0.22em] ${!mode && view === "criar" && heroVar === "A" ? "keep-white text-white/85 hover:text-white dark:text-foreground/75" : "text-foreground/75 hover:text-foreground"}`}><span className="h-2 w-2 rounded-full bg-[#8e8e93] shadow-[0_0_12px_#8e8e93]" />MAFUZ STUDIO</button>
        <div className="flex items-center gap-2">
          {(mode || view === "biblioteca") && (
            <div className="hidden flex-wrap gap-1 rounded-full border border-border bg-background/60 p-1 backdrop-blur-xl md:flex">
              {MODES.map((x) => (
                <button key={x.id} onClick={() => pick(x.id)} className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors ${view === "criar" && mode === x.id ? "bg-foreground text-background" : "text-foreground/70 hover:bg-foreground/[0.06]"}`}><x.Icon className="h-3.5 w-3.5" />{x.label}</button>
              ))}
            </div>
          )}
          <button onClick={() => setView(view === "biblioteca" ? "criar" : "biblioteca")} className={`inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[12.5px] font-medium backdrop-blur-xl transition-colors ${view === "biblioteca" ? "border-foreground bg-foreground text-background" : "border-border bg-background/60 text-foreground/80 hover:bg-background/80"}`}><Library className="h-3.5 w-3.5" />Biblioteca <span className="opacity-60 num">{library.length}</span></button>
        </div>
      </div>


      {view === "planta" ? (
        <FloorPlanTool onBack={() => setView("criar")} />
      ) : view === "mobilia" ? (
        <Furniture3DTool onBack={() => setView("criar")} />
      ) : view === "biblioteca" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setLibFilter("all")} className={pill(libFilter === "all")}><LayoutGrid className="h-3.5 w-3.5" /> Tudo</button>
            {MODES.map((x) => <button key={x.id} onClick={() => setLibFilter(x.id)} className={pill(libFilter === x.id)}><x.Icon className="h-3.5 w-3.5" />{x.label}</button>)}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {library.length === 0 && <p className="col-span-full py-10 text-center text-[13.5px] text-muted-foreground">Ainda não há criações salvas. Gere uma imagem ou monte uma prévia e toque em Salvar na biblioteca.</p>}
            {library.filter((c) => libFilter === "all" || c.mode === libFilter).map((c) => {
              const md = MODES.find((x) => x.id === c.mode)!;
              return (
                <button key={c.id} onClick={() => setOpenItem(c)} className={`${card} group overflow-hidden text-left`}>
                  <div className="relative aspect-[16/10] overflow-hidden">
                    <img src={c.cover} alt="" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                    <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white keep-white"><md.Icon className="h-3 w-3" />{md.label}</span>
                    {c.mode !== "image" && <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100"><span className="grid h-12 w-12 place-items-center rounded-full bg-white/90 text-[#111]"><Play className="h-5 w-5" /></span></span>}
                  </div>
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0"><p className="truncate text-[14.5px] font-semibold text-foreground">{c.title}</p><p className="text-[12px] text-muted-foreground">{new Date(c.createdAt).toLocaleDateString("pt-BR")} · {c.photos.length} {c.photos.length === 1 ? "foto" : "fotos"}</p></div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : !mode ? (
        <div className={`relative mx-auto max-w-[1080px] pb-4 ${heroVar === "B" ? "pt-4 md:pt-8" : "pt-16 md:pt-24"}`}>
<>
          {/* Fundo quadriculado em perspectiva sutil (rodada 19) */}
          <div className="relative z-10 mx-auto flex max-w-[760px] flex-col items-center pt-12 md:pt-20">
            {/* Rodada 22: o chat da IA mora dentro de uma pasta de vidro; os formatos saem em leque dela. */}
            {(() => {
              const opts = [...MODES.map((x) => ({ k: x.id as string, l: x.label, d: x.short, I: x.Icon, c: x.cost, go: () => pick(x.id) })), { k: "planta", l: "Planta", d: "Gerar ou importar", I: Ruler, c: 2, go: () => { reset(); setView("planta"); } }, { k: "mobilia", l: "Mobília 3D", d: "Da foto ao 3D", I: Move3d, c: 3, go: () => { reset(); setView("mobilia"); } }];
              const pics = [DEMO_IMG.aptInterior, DEMO_IMG.villa, DEMO_IMG.heroApartment, DEMO_IMG.garden, DEMO_IMG.sion, DEMO_IMG.savassi, DEMO_IMG.heroTwilight];
              return (
                <IconFolder
                  theme={dark ? "dark" : "light"}
                  className="!max-w-[560px]"
                  height={292}
                  frontHeight={164}
                  tile={72}
                  spread={64}
                  showPill={false}
                  tags={[]}
                  title={<span className="font-editorial block text-center text-[22px] font-normal tracking-normal md:text-[24px]">Gere uma experiência</span>}
                  icons={opts.slice(0, 6).map((o, i) => ({
                    label: `${o.l} · ${o.k === "image" ? "cota diária" : o.k === "planta" ? "esboço no navegador" : PAUSADOS.has(o.k as Mode) ? "desativado temporariamente" : "em breve"}`,
                    onSelect: o.go,
                    node: (
                      <span className="relative block h-full w-full">
                        <img src={pics[i % pics.length]} alt="" draggable={false} className="h-full w-full object-cover" />
                        <span className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
                        <span className="absolute bottom-1.5 left-1.5 grid h-7 w-7 place-items-center rounded-[9px] bg-white/90 text-[#15120f]"><o.I className="h-3.5 w-3.5" strokeWidth={1.8} /></span>
                      </span>
                    ),
                  }))}
                >
                  <div className="px-[18px] pb-4 pt-2.5">
                    {chat.length > 0 ? (
                      <div className="mb-2.5 max-h-[78px] space-y-1.5 overflow-y-auto pr-1">
                        {chat.slice(-3).map((c, i) => <div key={i} className={`flex ${c.role === "user" ? "justify-end" : "justify-start"}`}><p className={`max-w-[85%] rounded-[12px] px-2.5 py-1 text-[11.5px] leading-snug ${c.role === "user" ? "bg-foreground text-background" : "border border-border/70 bg-background/70 text-foreground"}`}>{c.text}</p></div>)}
                      </div>
                    ) : null}
                    <form onSubmit={(e) => { e.preventDefault(); send(draft); }} className="rounded-full border border-white/70 bg-white/55 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,.9)] dark:border-white/10 dark:bg-white/[0.05]">
                      {attach.length > 0 && (
                        <div className="flex gap-1.5 overflow-x-auto px-2 pb-1 pt-1">
                          {attach.map((u) => <span key={u} className="relative shrink-0"><img src={u} alt="" className="h-8 w-11 rounded-md object-cover" /><button type="button" onClick={() => setAttach((x) => x.filter((y) => y !== u))} aria-label="Remover foto" className="absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-foreground text-background"><X className="h-2.5 w-2.5" /></button></span>)}
                        </div>
                      )}
                      <div className="flex h-8 items-center gap-1">
                        <label className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-foreground/60 hover:bg-foreground/[0.06]" aria-label="Anexar fotos" title="Anexar fotos"><Plus className="h-4 w-4" /><input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const f = e.target.files; if (f?.length) setAttach((x) => [...x, ...Array.from(f).map((y) => URL.createObjectURL(y))]); e.target.value = ""; }} /></label>
                        <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Descreva o que você quer criar" placeholder="Tour 3D do apartamento no Sion, mobília clara" className="h-full min-w-0 flex-1 border-0 bg-transparent text-[12.5px] md:!text-[12.5px] text-foreground shadow-none outline-none ring-0 placeholder:text-muted-foreground focus:outline-none focus-visible:ring-0" />
                        <button type="button" onClick={() => toast(AVISO_PAUSA)} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-foreground/60 hover:bg-foreground/[0.06]" title="Capturar com a câmera" aria-label="Capturar com a câmera"><Camera className="h-3.5 w-3.5" /></button>
                        <button type="submit" disabled={!draft.trim() && !attach.length} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-foreground px-3 text-[11.5px] font-semibold text-background transition-opacity disabled:opacity-40"><Sparkles className="h-3.5 w-3.5" />Criar</button>
                      </div>
                    </form>
                    <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                      {opts.map((o) => (
                        <button key={o.k} type="button" onClick={o.go} title={`${o.d} · ${o.k === "image" ? "cota diária de aprimoramento" : o.k === "planta" ? "esboço no navegador, sem custo" : "em breve"}`}
                          className="inline-flex h-6 items-center gap-1 rounded-full border border-border/70 bg-background/60 px-2 text-[10.5px] font-medium text-foreground/80 transition-colors hover:border-[#8e8e93]/60 hover:text-foreground">
                          <o.I className="h-3 w-3" strokeWidth={1.8} />{o.l}
                        </button>
                      ))}
                    </div>
                  </div>
                </IconFolder>
              );
            })()}
          </div>
          {/* Carrossel de imagens: transição direta para os artefatos da comunidade (rodada 17) */}
          <div className="mx-auto -mt-6 max-w-[1080px] overflow-hidden rounded-[28px] md:-mt-10">
            <TiltedGridHero images={[DEMO_IMG.aptInterior, DEMO_IMG.heroApartment, DEMO_IMG.villa, DEMO_IMG.garden, DEMO_IMG.sion, DEMO_IMG.savassi, DEMO_IMG.heroTwilight, DEMO_IMG.heroVilaSerra].map((src) => ({ src }))} speed={4} tileHeight={34} axis={58} curve={70} fade={10} className="h-[200px] w-full md:h-[230px]" />
          </div>

</>
          {/* Comunidade */}
          <div className={heroVar === "B" ? "mt-2" : "mt-16"}>
            <div className="mb-5 flex flex-col items-center gap-3">
              <h3 className="font-editorial text-center text-[30px] leading-tight text-foreground md:text-[36px]">Artefatos da Comunidade</h3>
              <div className="flex flex-wrap gap-1 rounded-full border border-border bg-background/60 p-1 backdrop-blur-xl">
                {([["all", "Tudo"], ["video", "Vídeos"], ["image", "Imagens"], ["tour3d", "Tours 3D"]] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setComFilter(k)} className={`h-8 rounded-full px-3.5 text-[12.5px] font-medium transition-colors ${comFilter === k ? "bg-foreground text-background" : "text-foreground/70 hover:bg-foreground/[0.06]"}`}>{l}</button>
                ))}
              </div>
            </div>
            {/* Sem fonte de mídias da comunidade: estado vazio. */}
            <p className="py-10 text-center text-[13.5px] text-muted-foreground">Ainda não há artefatos publicados pela comunidade{comFilter === "all" ? "" : " neste formato"}.</p>
          </div>
          <p className="mt-8 text-center text-[12px] text-muted-foreground">O original nunca é alterado. Mídias geradas por IA saem identificadas no anúncio.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Cabeçalho do fluxo */}
          <div className={`${card} flex flex-wrap items-center gap-4 p-3 pr-4`}>
            <button onClick={reset} className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-[13px] font-medium hover:bg-secondary"><ArrowLeft className="h-4 w-4" /> Formatos</button>
            <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-foreground">{m && <m.Icon className="h-4 w-4" />}{m?.label}</span>
            <ol className="ml-auto flex items-center gap-1">
              {STEPS.map((s, i) => (
                <li key={s.id} className="flex items-center gap-1">
                  <span className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium ${i === stepIdx ? "bg-foreground text-background" : i < stepIdx ? "text-foreground" : "text-muted-foreground"}`}>
                    <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${i < stepIdx ? "bg-[#8e8e93] text-white" : i === stepIdx ? "bg-background/20" : "bg-secondary"}`}>{i < stepIdx ? <Check className="h-3 w-3" /> : i + 1}</span>{s.label}
                  </span>
                  {i < STEPS.length - 1 && <span className="h-px w-4 bg-border" />}
                </li>
              ))}
            </ol>
          </div>

          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
              {step === "origem" && (
                <Frame title="De onde vêm as fotos?" sub="Escolha um dos seus imóveis, envie fotos de um imóvel novo ou capture com a câmera.">
                  <div className="grid gap-3 md:grid-cols-3">
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border p-6 text-center hover:border-foreground/40 hover:bg-secondary/40">
                      <Upload className="h-6 w-6 text-muted-foreground" /><span className="text-[14px] font-semibold text-foreground">Imóvel novo · enviar fotos</span><span className="text-[12px] text-muted-foreground">JPG, PNG ou HEIC · até 40 fotos</span>
                      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { setProp(null); onFiles(e.target.files, "photos"); }} />
                      {uploads.length > 0 && <span className="rounded-full bg-success/10 px-2.5 py-0.5 text-[12px] text-success">{uploads.length} enviadas</span>}
                    </label>
                    {mode === "tour3d" && (
                      <button onClick={() => setCamera(true)} className="keep-white relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl p-6 text-center text-white">
                        <img src={DEMO_IMG.aptInterior} alt="" className="absolute inset-0 h-full w-full object-cover" /><span className="absolute inset-0 bg-black/55" />
                        <Camera className="relative h-6 w-6" /><span className="relative text-[14px] font-semibold">Capturar com a câmera</span><span className="relative text-[12px] text-white/75">O assistente guia ponto a ponto</span>
                      </button>
                    )}
                    <div className={`rounded-2xl border border-border p-4 ${mode === "tour3d" ? "" : "md:col-span-2"}`}>
                      <div className="flex items-center gap-2 rounded-xl border border-border bg-background/70 px-3"><MapPin className="h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar entre os seus imóveis" className="h-10 w-full bg-transparent text-[13.5px] outline-none" /></div>
                      <div className="mt-3 grid max-h-[300px] grid-cols-2 gap-2 overflow-y-auto pr-1 lg:grid-cols-3">
                        {catalogLoading && <p className="col-span-full py-6 text-center text-[12.5px] text-muted-foreground">Carregando seus imóveis…</p>}
                        {!catalogLoading && catalog.length === 0 && <p className="col-span-full py-6 text-center text-[12.5px] text-muted-foreground">Você ainda não tem imóveis cadastrados. Envie fotos de um imóvel novo.</p>}
                        {catalog.filter((p) => !q || p.title.toLowerCase().includes(q.toLowerCase())).slice(0, 18).map((p) => (
                          <button key={p.id} onClick={() => { setProp(p); setSelected(p.images.slice(0, mode === "image" ? 1 : 4)); }} className={`overflow-hidden rounded-xl border text-left transition-all ${prop?.id === p.id ? "border-foreground ring-2 ring-foreground/20" : "border-border hover:border-foreground/30"}`}>
                            <img src={p.image} alt="" className="aspect-[16/10] w-full object-cover" />
                            <p className="truncate px-2 py-1.5 text-[12px] font-medium text-foreground">{p.title}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </Frame>
              )}

              {step === "fotos" && (
                <Frame title="Selecione as fotos" sub={mode === "image" ? "Escolha a foto que será aprimorada." : mode === "video" ? "A ordem da seleção é a ordem do vídeo." : mode === "tour360" ? "Uma foto por ambiente — panorâmicas dão o melhor resultado." : "Quanto mais pontos de vista, mais fiel a maquete 3D."}>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {pool.map((u) => {
                      const n = selected.indexOf(u);
                      return (
                        <button key={u} onClick={() => (mode === "image" ? setSelected([u]) : toggleSel(u))} className={`relative overflow-hidden rounded-2xl border-2 transition-all ${n >= 0 ? "border-foreground" : "border-transparent opacity-80 hover:opacity-100"}`}>
                          <img src={u} alt="" className="aspect-[4/3] w-full object-cover" />
                          {n >= 0 && <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-foreground text-[11px] font-semibold text-background num">{mode === "image" ? <Check className="h-3.5 w-3.5" /> : n + 1}</span>}
                        </button>
                      );
                    })}
                    <label className="grid aspect-[4/3] cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-border text-muted-foreground hover:border-foreground/40">
                      <span className="flex flex-col items-center gap-1 text-[12.5px]"><Plus className="h-5 w-5" /> Adicionar fotos</span>
                      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files, "photos")} />
                    </label>
                  </div>
                  {mode === "tour3d" && (
                    <div className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-secondary/40 p-4">
                      <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-card">{plan ? <img src={plan} alt="Planta" className="h-full w-full object-cover" /> : <Ruler className="h-6 w-6 text-muted-foreground" />}</div>
                      <div className="min-w-0 flex-1"><p className="text-[14.5px] font-semibold text-foreground">Planta 2D (opcional)</p><p className="text-[13px] text-muted-foreground">Com a planta, as medidas e a posição dos ambientes ficam mais precisas.</p></div>
                      <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-foreground px-4 text-[13px] font-medium text-background"><Upload className="h-4 w-4" /> {plan ? "Trocar planta" : "Enviar planta"}<input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => onFiles(e.target.files, "plan")} /></label>
                      <button onClick={() => setCamera(true)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[13px] font-medium hover:bg-secondary"><Camera className="h-4 w-4" /> Capturar mais pontos</button>
                    </div>
                  )}
                </Frame>
              )}

              {step === "ajustes" && (
                <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
                  <div className={`${card} overflow-hidden`}>
                    <div className="relative aspect-[16/10]"><img src={chosen[0]} alt="" className="h-full w-full object-cover" style={mode === "image" ? { filter } : undefined} /></div>
                    <div className="flex gap-2 overflow-x-auto p-3 scrollbar-hide">{chosen.map((u, i) => <img key={u + i} src={u} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" />)}</div>
                  </div>
                  <Frame title={mode === "image" ? "Como aprimorar?" : mode === "video" ? "Roteiro do vídeo" : mode === "tour360" ? "Ambientes do tour" : "Modelo 3D"}>
                    {mode === "image" && (
                      <div className="space-y-5">
                        <div className="flex flex-wrap gap-1.5">{ENHANCE.map((e) => <button key={e.id} onClick={() => setEnh((v) => (v.includes(e.id) ? v.filter((x) => x !== e.id) : [...v, e.id]))} className={pill(enh.includes(e.id))}>{enh.includes(e.id) && <Check className="h-3.5 w-3.5" />}{e.l}</button>)}</div>
                        {enh.includes("staging") && <div><p className="mb-2 text-[12px] font-medium text-muted-foreground">Estilo da decoração</p><div className="flex flex-wrap gap-1.5">{STYLES.map((s) => <button key={s} onClick={() => setStyle(s)} className={pill(style === s)}>{s}</button>)}</div></div>}
                        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} placeholder="Descreva o resultado desejado (opcional)…" className="w-full resize-none rounded-xl border border-border bg-background/70 p-3 text-[14px] outline-none focus:border-foreground/40" />
                        <p className="rounded-xl bg-secondary/60 p-3 text-[12.5px] text-muted-foreground"><SunMedium className="mr-1 inline h-3.5 w-3.5" />Preservamos planta, estrutura, medidas e características reais. O original fica sempre recuperável. Hoje o servidor aplica um de dois tratamentos: luz e cor, ou home staging (quando "Home staging" ou "Retirar mobiliário" estiver marcado); estilo e descrição ainda não são enviados.</p>
                      </div>
                    )}
                    {mode === "video" && (
                      <div className="space-y-5">
                        <input value={video.title} onChange={(e) => setVideo({ ...video, title: e.target.value })} placeholder={prop?.title ?? "Texto de abertura"} className="h-11 w-full rounded-xl border border-border bg-background/70 px-3 text-[14px] outline-none focus:border-foreground/40" />
                        <div><p className="mb-2 text-[12px] font-medium text-muted-foreground">Duração</p><div className="flex gap-1.5">{[15, 30, 60].map((d) => <button key={d} onClick={() => setVideo({ ...video, duration: d })} className={pill(video.duration === d)}>{d}s</button>)}</div></div>
                        <div><p className="mb-2 text-[12px] font-medium text-muted-foreground">Formato</p><div className="flex gap-1.5">{["16:9", "9:16", "1:1"].map((r) => <button key={r} onClick={() => setVideo({ ...video, ratio: r })} className={pill(video.ratio === r)}>{r === "9:16" ? "9:16 · Reels" : r === "1:1" ? "1:1 · Feed" : "16:9 · Anúncio"}</button>)}</div></div>
                        <div><p className="mb-2 text-[12px] font-medium text-muted-foreground"><Music2 className="mr-1 inline h-3.5 w-3.5" />Trilha</p><div className="flex flex-wrap gap-1.5">{TRACKS.map((t) => <button key={t} onClick={() => setVideo({ ...video, track: t })} className={pill(video.track === t)}>{t}</button>)}</div></div>
                        <div><p className="mb-2 text-[12px] font-medium text-muted-foreground">Ordem das cenas</p>
                          <div className="space-y-1.5">{selected.map((u, i) => (
                            <div key={u + i} className="flex items-center gap-2 rounded-xl border border-border p-1.5"><img src={u} alt="" className="h-9 w-14 rounded-lg object-cover" /><span className="flex-1 text-[13px]">Cena {i + 1}</span>
                              <button disabled={i === 0} onClick={() => setSelected((s) => { const n = [...s]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className="grid h-7 w-7 place-items-center rounded-lg hover:bg-secondary disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
                              <button disabled={i === selected.length - 1} onClick={() => setSelected((s) => { const n = [...s]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} className="grid h-7 w-7 place-items-center rounded-lg hover:bg-secondary disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
                            </div>))}</div>
                        </div>
                      </div>
                    )}
                    {mode === "tour360" && (
                      <div className="space-y-2">{chosen.map((u, i) => (
                        <div key={u + i} className="flex items-center gap-3 rounded-xl border border-border p-2"><img src={u} alt="" className="h-12 w-16 rounded-lg object-cover" />
                          <select value={rooms[i] ?? ROOMS[i % ROOMS.length]} onChange={(e) => setRooms((r) => { const n = [...r]; n[i] = e.target.value; return n; })} className="h-10 flex-1 rounded-lg border border-border bg-background/70 px-2 text-[13.5px]">{ROOMS.map((r) => <option key={r}>{r}</option>)}</select>
                          {i === 0 && <span className="rounded-full bg-[#d1d1d6]/40 px-2 py-0.5 text-[11px]">Início</span>}
                        </div>))}</div>
                    )}
                    {mode === "tour3d" && (
                      <div className="space-y-5">
                        <div><p className="mb-2 text-[12px] font-medium text-muted-foreground">Qualidade</p><div className="flex gap-1.5">{["Rápida", "Alta", "Máxima"].map((x) => <button key={x} onClick={() => setQuality(x)} className={pill(quality === x)}>{x}</button>)}</div></div>
                        <div className="space-y-2 text-[13.5px]">
                          {[["Pontos de vista", `${chosen.length}`], ["Planta 2D", plan ? "Enviada · medidas calibradas" : "Não enviada"], ["Geração", "Em breve"]].map(([a, b]) => (
                            <div key={a} className="flex justify-between border-b border-border pb-2"><span className="text-muted-foreground">{a}</span><b className="font-medium">{b}</b></div>))}
                        </div>
                        {!plan && <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-border px-4 text-[13px] font-medium hover:bg-secondary"><Ruler className="h-4 w-4" /> Adicionar planta 2D<input type="file" accept="image/*" className="hidden" onChange={(e) => onFiles(e.target.files, "plan")} /></label>}
                      </div>
                    )}
                  </Frame>
                </div>
              )}

              {step === "resultado" && (
                <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
                  <div className={`${card} relative p-3`}>
                    {result && <span className="keep-white absolute right-6 top-6 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">Imagem ilustrativa · gerada por IA</span>}
                    {preview ? (
                      <div>
                        <span className="keep-white absolute right-6 top-6 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">Prévia · geração com IA na próxima etapa</span>
                        {mode === "video" ? <VideoPlayer photos={chosen} ratio={video.ratio} title={video.title || prop?.title || "MAFUZ Imóveis de Luxo"} />
                          : mode === "tour360" ? <PanoViewer photos={chosen} rooms={rooms.length ? rooms : ROOMS} />
                          : <DollHouse photos={chosen} plan={plan} />}
                      </div>
                    ) : result ? <BeforeAfter src={chosen[0]} filter={filter} after={result} /> : (
                      <div className="relative grid aspect-[16/10] place-items-center overflow-hidden rounded-[20px]">
                        <img src={chosen[0]} alt="" className="absolute inset-0 h-full w-full scale-105 object-cover blur-md" />
                        <div className="absolute inset-0 bg-black/45" />
                        <div className="relative px-6 text-center text-white keep-white">
                          {generating && <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2.4, ease: "linear" }} className="mx-auto h-16 w-16 rounded-full border-2 border-white/20 border-t-[#d1d1d6]" />}
                          <p className="mt-4 text-[17px] font-medium">{generating ? "Aprimorando a foto no servidor…" : genError ?? "Sem resultado."}</p>
                        </div>
                      </div>
                    )}
                  </div>
                  <Frame title={preview ? "Prévia pronta" : generating ? "Gerando…" : result ? "Pronto" : "Não foi possível gerar"} sub={preview ? GERACAO_EM_BREVE : generating ? "Isso leva alguns segundos." : result ? (prop ? "Publique no anúncio, salve na biblioteca ou baixe." : "Salve na biblioteca ou baixe. Para publicar, escolha um imóvel do estoque na origem.") : "Ajuste e tente de novo."}>
                    <div className="space-y-2.5">
                      {mode === "image" && <button disabled={!podePublicar || publicando || publicado} onClick={publicar} title={!prop ? "Escolha um imóvel do estoque na origem" : undefined} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-[14px] font-semibold text-background disabled:opacity-40"><Send className="h-4 w-4" /> {publicado ? "Publicada no anúncio" : publicando ? "Publicando…" : "Publicar no anúncio"}</button>}
                      <button disabled={salvo || generating || (mode === "image" && !result)} onClick={salvarNaBiblioteca} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border text-[14px] font-medium disabled:opacity-40"><Library className="h-4 w-4" /> {salvo ? "Salvo na biblioteca" : "Salvar na biblioteca"}</button>
                      <button disabled={!result} hidden={preview} onClick={baixar} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-medium hover:bg-secondary disabled:opacity-40"><Download className="h-4 w-4" /> Baixar</button>
                      <button disabled={generating} onClick={() => setStep("ajustes")} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[13.5px] text-muted-foreground hover:bg-secondary disabled:opacity-40"><RotateCw className="h-4 w-4" /> Refazer com outros ajustes</button>
                    </div>
                    <p className="mt-4 text-[12px] text-muted-foreground">Aprimoramento pela IA da MAFUZ. A foto original fica guardada; publicar troca a foto no site.</p>
                  </Frame>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {step === "ajustes" && (
            <div className="space-y-3">
              <label htmlFor="st-rights" className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-background/60 p-3 text-[13px] text-foreground/85 backdrop-blur">
                <input id="st-rights" type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#8e8e93]" />
                <span>Declaro que tenho direito de uso sobre estas fotos e autorização do proprietário para publicá-las (Lei 9.610/1998). Mídia gerada sai como "Imagem ilustrativa" no anúncio.</span>
              </label>
            </div>
          )}
          {step !== "resultado" && (
            <div className="flex items-center justify-between">
              <button onClick={() => (stepIdx === 0 ? reset() : setStep(STEPS[stepIdx - 1].id))} className="inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[14px] font-medium hover:bg-secondary"><ArrowLeft className="h-4 w-4" /> Voltar</button>
              {step === "ajustes"
                ? <button onClick={generate} disabled={!rights} title={!rights ? "Confirme a declaração de direito sobre as fotos" : undefined} className="inline-flex h-12 items-center gap-2 rounded-xl bg-foreground px-6 text-[14.5px] font-semibold text-background shadow-[0_12px_30px_-14px_hsl(var(--ink)/0.8)] disabled:opacity-40"><Sparkles className="h-4 w-4" /> {mode === "image" ? "Gerar imagem" : `Montar prévia · ${m?.label.toLowerCase()}`}</button>
                : <button disabled={!canNext} onClick={() => setStep(STEPS[stepIdx + 1].id)} className="inline-flex h-12 items-center gap-2 rounded-xl bg-foreground px-6 text-[14.5px] font-semibold text-background disabled:opacity-35">Continuar <ArrowRight className="h-4 w-4" /></button>}
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {camera && <CameraGuide onClose={() => setCamera(false)} onDone={(shots) => { setUploads((u) => [...u, ...shots]); setSelected((s) => [...s, ...shots]); setCamera(false); if (step === "origem") setStep("fotos"); }} />}
      </AnimatePresence>

      <AnimatePresence>
        {openItem && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setOpenItem(null)}>
            <motion.div initial={{ scale: 0.97, y: 10 }} animate={{ scale: 1, y: 0 }} className="w-full max-w-4xl rounded-[26px] bg-card p-4" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between px-1">
                <p className="text-[16px] font-semibold text-foreground">{openItem.title}</p>
                <div className="flex gap-1">
                  <button onClick={() => { const id = openItem.id; apagarCriacao(id).catch(() => undefined); setLibrary((l) => l.filter((x) => x.id !== id)); setOpenItem(null); }} aria-label="Excluir" className="grid h-9 w-9 place-items-center rounded-xl hover:bg-secondary"><Trash2 className="h-4 w-4" /></button>
                  <button onClick={() => setOpenItem(null)} aria-label="Fechar" className="grid h-9 w-9 place-items-center rounded-xl hover:bg-secondary"><X className="h-4 w-4" /></button>
                </div>
              </div>
              {openItem.mode === "image" ? <BeforeAfter src={(openItem.settings.original as string) || openItem.cover} filter="" after={openItem.cover} />
                : openItem.mode === "video" ? <VideoPlayer photos={openItem.photos} ratio={(openItem.settings.ratio as string) || "16:9"} title={openItem.title} />
                : openItem.mode === "tour360" ? <PanoViewer photos={openItem.photos} rooms={ROOMS} />
                : <DollHouse photos={openItem.photos} plan={null} />}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
};

export default MafuzStudio;
