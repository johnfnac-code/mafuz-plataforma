import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, Maximize2, MapPin, Compass, Users, Copy, Keyboard,
  Play, Pause, ImageIcon, Sparkles, Loader2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

import { useTourImages, type TourImage } from "@/hooks/useTourImages";
import { useDepthMap, useMarkAsPanorama } from "@/hooks/useDepthMap";
import { Panorama, PanoramaLookControls } from "@/components/tour/Panorama";
import DepthPlane from "@/components/tour/DepthPlane";
import NavStrip from "@/components/tour/NavStrip";

interface ImmersiveTourProps {
  isOpen: boolean;
  onClose: () => void;
  propertyId?: string;
  propertyTitle?: string;
}

/**
 * Renderer central — decide entre panorama 360°, plano 2.5D ou fallback flat.
 * Recebe a imagem + o resultado do depth e troca conforme o estado evolui.
 */
function TourCanvas({
  image,
  depthUrl,
  effectiveType,
  externalYaw,
  onYawChange,
}: {
  image: TourImage;
  depthUrl: string | null;
  effectiveType: "panorama360" | "depth_2_5d" | "flat";
  externalYaw: { lon: number; lat: number } | null;
  onYawChange: (lon: number, lat: number) => void;
}) {
  if (effectiveType === "panorama360") {
    return (
      <Canvas camera={{ fov: 75, position: [0, 0, 0.1] }}>
        <Panorama url={image.file_url} />
        <PanoramaLookControls
          resetKey={image.id}
          onYawChange={onYawChange}
          externalYaw={externalYaw}
        />
      </Canvas>
    );
  }

  if (effectiveType === "depth_2_5d" && depthUrl) {
    return (
      <Canvas camera={{ fov: 55, position: [0, 0, 2.4] }}>
        <DepthPlane colorUrl={image.file_url} depthUrl={depthUrl} />
      </Canvas>
    );
  }

  // Fallback flat — sem 3D, apenas exibe a foto centralizada
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black">
      <img
        src={image.file_url}
        alt={image.label || ""}
        className="max-w-full max-h-full object-contain select-none"
        draggable={false}
      />
    </div>
  );
}

const ImmersiveTour = ({
  isOpen,
  onClose,
  propertyId,
  propertyTitle = "Tour Imersivo",
}: ImmersiveTourProps) => {
  const { data: images, isLoading } = useTourImages(propertyId, isOpen);
  const orderedImages = useMemo(() => images ?? [], [images]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const activeImage = orderedImages.find((i) => i.id === activeId) ?? orderedImages[0];

  // Sincroniza activeId quando a lista carrega
  useEffect(() => {
    if (!activeImage && orderedImages.length > 0) {
      setActiveId(orderedImages[0].id);
    }
  }, [orderedImages, activeImage]);

  const [showHelp, setShowHelp] = useState(false);
  const [autoTour, setAutoTour] = useState(false);
  const [walking, setWalking] = useState(false);

  // Depth lookup para a imagem ativa
  const { data: depthResult, isFetching: depthLoading } = useDepthMap(activeImage);

  // Detecção client-side de panorama: se ratio ≈ 2 e tour_type ainda é flat,
  // atualizamos sem custo de Replicate.
  const markPanorama = useMarkAsPanorama();
  useEffect(() => {
    if (!activeImage || activeImage.tour_type !== "flat") return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      if (Math.abs(ratio - 2.0) < 0.05) {
        markPanorama.mutate({ imageId: activeImage.id, aspectRatio: ratio });
      }
    };
    img.src = activeImage.file_url;
  }, [activeImage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tipo efetivo: o que de fato vamos renderizar agora
  const effectiveType: "panorama360" | "depth_2_5d" | "flat" =
    depthResult?.tour_type === "panorama360"
      ? "panorama360"
      : depthResult?.tour_type === "depth_2_5d" && depthResult.depth_url
        ? "depth_2_5d"
        : activeImage?.tour_type === "panorama360"
          ? "panorama360"
          : activeImage?.tour_type === "depth_2_5d" && activeImage.depth_url
            ? "depth_2_5d"
            : "flat";

  const depthUrl = depthResult?.depth_url ?? activeImage?.depth_url ?? null;

  // === Co-Tour Realtime ===
  const [coTourOpen, setCoTourOpen] = useState(false);
  const [coTourRoom, setCoTourRoom] = useState<string | null>(null);
  const [coTourRole, setCoTourRole] = useState<"guide" | "viewer" | null>(null);
  const [coTourPeers, setCoTourPeers] = useState(0);
  const [externalYaw, setExternalYaw] = useState<{ lon: number; lat: number } | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const yawThrottle = useRef(0);

  const startCoTour = (asGuide: boolean) => {
    let code = coTourRoom;
    if (asGuide || !code) {
      code = code || Math.random().toString(36).slice(2, 7).toUpperCase();
    }
    setCoTourRoom(code);
    setCoTourRole(asGuide ? "guide" : "viewer");
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    const ch = supabase.channel(`cotour-${code}`, { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "yaw" }, ({ payload }: { payload: { lon: number; lat: number } }) => {
      if (!asGuide) setExternalYaw(payload);
    })
    .on("broadcast", { event: "image" }, ({ payload }: { payload: { image_id: string } }) => {
      if (!asGuide && payload?.image_id) setActiveId(payload.image_id);
    })
    .on("presence", { event: "sync" }, () => {
      const s = ch.presenceState();
      setCoTourPeers(Object.keys(s).length);
    })
    .subscribe(async (status: string) => {
      if (status === "SUBSCRIBED") {
        await ch.track({ role: asGuide ? "guide" : "viewer", at: Date.now() });
        toast.success(asGuide ? `Sala criada: ${code}` : `Conectado à sala ${code}`);
      }
    });
    channelRef.current = ch;
  };
  const leaveCoTour = () => {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    channelRef.current = null;
    setCoTourRole(null); setCoTourRoom(null); setCoTourPeers(0); setExternalYaw(null);
  };
  useEffect(() => () => { if (channelRef.current) supabase.removeChannel(channelRef.current); }, []);

  // Sync image-change as guide
  useEffect(() => {
    if (coTourRole === "guide" && channelRef.current && activeId) {
      channelRef.current.send({ type: "broadcast", event: "image", payload: { image_id: activeId } });
    }
  }, [activeId, coTourRole]);

  const handleYawChange = (lon: number, lat: number) => {
    if (coTourRole !== "guide" || !channelRef.current) return;
    const now = performance.now();
    if (now - yawThrottle.current < 80) return;
    yawThrottle.current = now;
    channelRef.current.send({ type: "broadcast", event: "yaw", payload: { lon, lat } });
  };

  // Walk transition entre imagens
  const jumpTo = useCallback((id: string) => {
    setActiveId((curr) => {
      if (id === curr) return curr;
      setWalking(true);
      setTimeout(() => setWalking(false), 280);
      return id;
    });
  }, []);

  // Auto-tour: cicla pelas imagens a cada 7s
  useEffect(() => {
    if (!autoTour || !isOpen || orderedImages.length < 2) return;
    const id = setInterval(() => {
      const i = orderedImages.findIndex((im) => im.id === activeId);
      const next = orderedImages[(i + 1) % orderedImages.length];
      jumpTo(next.id);
    }, 7000);
    return () => clearInterval(id);
  }, [autoTour, activeId, isOpen, orderedImages, jumpTo]);

  // Curtain de entrada
  const [curtain, setCurtain] = useState(true);
  useEffect(() => {
    if (!isOpen) { setCurtain(true); return; }
    const t = setTimeout(() => setCurtain(false), 700);
    return () => clearTimeout(t);
  }, [isOpen]);

  // Body scroll lock
  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);

  // Atalhos de teclado
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target && (e.target as HTMLElement).tagName === "INPUT") return;
      const idx = parseInt(e.key, 10);
      if (!isNaN(idx) && idx >= 1 && idx <= Math.min(9, orderedImages.length)) {
        jumpTo(orderedImages[idx - 1].id);
      } else if (e.key === "0" && orderedImages.length >= 10) {
        jumpTo(orderedImages[9].id);
      } else if (e.key === "?" || e.key === "/") {
        setShowHelp((v) => !v);
      } else if (e.key === "Escape") {
        if (showHelp) setShowHelp(false);
        else if (coTourOpen) setCoTourOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, showHelp, coTourOpen, orderedImages]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex items-center justify-center md:p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.97, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.97, opacity: 0 }}
          className="relative w-full md:max-w-[1400px] h-[100dvh] md:h-[94vh] md:rounded-2xl overflow-hidden bg-[hsl(20,14%,5%)] md:border md:border-[hsl(40,5%,68%)]/25 shadow-2xl flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 md:px-6 py-3 border-b border-white/5 bg-gradient-to-b from-black/80 via-black/40 to-transparent safe-top">
            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden md:flex w-9 h-9 rounded-none bg-gradient-to-br from-[hsl(40,5%,72%)] to-[hsl(40,5%,55%)] items-center justify-center shrink-0">
                <Maximize2 className="w-4 h-4 text-[hsl(20,14%,8%)]" />
              </div>
              <div className="min-w-0">
                <div className="text-[9px] md:text-[10px] uppercase tracking-[0.3em] text-[hsl(40,5%,72%)]/80 flex items-center gap-2">
                  Tour Imersivo
                  {effectiveType === "panorama360" && (
                    <span className="px-1.5 py-px rounded-sm bg-[hsl(40,5%,72%)] text-[hsl(20,14%,8%)] text-[8px] font-bold tracking-wider">360°</span>
                  )}
                  {effectiveType === "depth_2_5d" && (
                    <span className="px-1.5 py-px rounded-sm bg-white/85 text-[hsl(20,14%,8%)] text-[8px] font-bold tracking-wider">3D</span>
                  )}
                </div>
                <div className="font-display text-sm md:text-lg text-white truncate">{propertyTitle}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowHelp(true)}
                className="hidden md:flex p-2 rounded-none bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10"
                title="Atalhos (?)"
              >
                <Keyboard className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCoTourOpen(true)}
                className={`hidden md:flex items-center gap-2 px-3 py-2 rounded-none text-[11px] border transition ${
                  coTourRole ? "bg-[hsl(40,5%,72%)] text-[hsl(20,14%,8%)] border-transparent"
                             : "bg-white/5 hover:bg-white/10 text-white border-white/10"
                }`}
                title="Co-Tour ao vivo"
              >
                <Users className="w-3.5 h-3.5" /> Co-Tour
              </button>
              <button
                onClick={onClose}
                aria-label="Fechar tour"
                className="p-2.5 rounded-none bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 flex flex-col min-h-0 relative">
            <div className="relative flex-1 bg-black min-h-[40vh]">
              {/* Empty state */}
              {!isLoading && orderedImages.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white/60 gap-3">
                  <ImageIcon className="w-10 h-10 opacity-50" />
                  <p className="text-sm">Este imóvel ainda não tem fotos disponíveis.</p>
                </div>
              )}

              {/* Loading list */}
              {isLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white/70 gap-3">
                  <Loader2 className="w-8 h-8 animate-spin text-[hsl(40,5%,72%)]" />
                  <p className="text-[11px] tracking-wider uppercase">Preparando tour…</p>
                </div>
              )}

              {/* Canvas viewer */}
              {activeImage && (
                <TourCanvas
                  key={activeImage.id}
                  image={activeImage}
                  depthUrl={depthUrl}
                  effectiveType={effectiveType}
                  externalYaw={coTourRole === "viewer" ? externalYaw : null}
                  onYawChange={handleYawChange}
                />
              )}

              {/* Walking transition overlay */}
              <AnimatePresence>
                {walking && (
                  <>
                    <motion.div
                      initial={{ opacity: 0, scale: 1 }}
                      animate={{ opacity: 1, scale: 1.06 }}
                      exit={{ opacity: 0, scale: 1 }}
                      transition={{ duration: 0.28, ease: [0.65, 0, 0.35, 1] }}
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          "radial-gradient(circle at 50% 55%, transparent 0%, rgba(0,0,0,.55) 55%, rgba(0,0,0,.95) 100%)",
                        backdropFilter: "blur(6px)",
                      }}
                    />
                  </>
                )}
              </AnimatePresence>

              {/* Depth generation overlay */}
              <AnimatePresence>
                {activeImage && depthLoading && effectiveType !== "depth_2_5d" && effectiveType !== "panorama360" && (
                  <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 px-4 py-2 rounded-none bg-black/70 backdrop-blur-md border border-[hsl(40,5%,72%)]/30 text-white text-[11px]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[hsl(40,5%,72%)] animate-pulse" />
                    Construindo profundidade da cena…
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Vignette */}
              <div className="pointer-events-none absolute inset-0" style={{
                background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.55) 100%)",
              }} />

              {/* Label badge */}
              {activeImage && (
                <div className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1.5 rounded-none bg-black/55 backdrop-blur-md border border-white/10">
                  <MapPin className="w-3 h-3 text-[hsl(40,5%,72%)]" />
                  <span className="text-[11px] tracking-wide text-white font-medium truncate max-w-[60vw] md:max-w-none">
                    {activeImage.label || `Foto ${(orderedImages.findIndex(i => i.id === activeImage.id) + 1)}`}
                  </span>
                </div>
              )}

              {/* Auto-Tour toggle */}
              {orderedImages.length > 1 && (
                <button
                  onClick={() => setAutoTour((v) => !v)}
                  className={`absolute top-3 right-3 hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-none text-[11px] border backdrop-blur-md transition ${
                    autoTour
                      ? "bg-[hsl(40,5%,72%)] text-[hsl(20,14%,8%)] border-transparent"
                      : "bg-black/55 text-white/85 border-white/10 hover:bg-black/70"
                  }`}
                  title="Tour automático"
                >
                  {autoTour ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {autoTour ? "Pausar tour" : "Tour automático"}
                </button>
              )}

              {/* Hint */}
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1 rounded-none bg-black/55 backdrop-blur-md text-white/85 text-[10px] tracking-wide border border-white/10 pointer-events-none">
                <Compass className="w-3 h-3 text-[hsl(40,5%,72%)]" />
                {effectiveType === "panorama360"
                  ? "Arraste para girar · WASD · 1-9 fotos"
                  : effectiveType === "depth_2_5d"
                    ? "Arraste para olhar em volta · WASD · 1-9 fotos"
                    : "1-9 navega entre fotos"}
              </div>

              {/* Co-tour status pill */}
              {coTourRole && (
                <div className="absolute top-14 left-3 flex items-center gap-2 px-3 py-1.5 rounded-none bg-black/70 border border-[hsl(40,5%,72%)]/40 backdrop-blur-md text-[11px] text-white">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-none bg-emerald-400 opacity-70" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <Users className="w-3 h-3" /> {coTourRole === "guide" ? "Guiando" : "Assistindo"} · {coTourRoom} · {coTourPeers}p
                </div>
              )}

              {/* Nav strip */}
              {orderedImages.length > 0 && activeImage && (
                <NavStrip
                  images={orderedImages}
                  activeId={activeImage.id}
                  onSelect={jumpTo}
                />
              )}
            </div>
          </div>

          {/* Curtain de entrada */}
          <AnimatePresence>
            {curtain && (
              <>
                <motion.div
                  initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} exit={{ scaleY: 0 }}
                  transition={{ duration: 0.7, ease: [0.76, 0, 0.24, 1] }}
                  style={{ transformOrigin: "top" }}
                  className="absolute inset-0 z-50 pointer-events-none bg-[hsl(20,14%,5%)]"
                />
                <motion.div
                  initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} exit={{ scaleY: 0 }}
                  transition={{ duration: 0.7, delay: 0.05, ease: [0.76, 0, 0.24, 1] }}
                  style={{ transformOrigin: "bottom" }}
                  className="absolute inset-0 z-40 pointer-events-none bg-gradient-to-b from-[hsl(40,5%,72%)]/30 to-[hsl(20,14%,5%)]"
                />
              </>
            )}
          </AnimatePresence>

          {/* Co-Tour modal */}
          <AnimatePresence>
            {coTourOpen && (
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
                onClick={() => setCoTourOpen(false)}
              >
                <motion.div
                  initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md rounded-2xl bg-[hsl(20,14%,9%)] border border-[hsl(40,5%,72%)]/25 p-6 text-white"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Users className="w-4 h-4 text-[hsl(40,5%,72%)]" />
                    <div className="text-[10px] uppercase tracking-[0.3em] text-[hsl(40,5%,72%)]/80">Co-Tour ao vivo</div>
                  </div>
                  <h3 className="font-display text-xl mb-4">Visite junto, em tempo real</h3>

                  {!coTourRole ? (
                    <div className="space-y-3">
                      <button
                        onClick={() => startCoTour(true)}
                        className="w-full px-4 py-3 rounded-xl bg-[hsl(40,5%,72%)] text-[hsl(20,14%,8%)] font-medium text-sm hover:opacity-90"
                      >
                        Criar sala como guia (corretor)
                      </button>
                      <div className="flex items-center gap-2">
                        <input
                          placeholder="Código (ex: ABC12)"
                          value={coTourRoom ?? ""}
                          onChange={(e) => setCoTourRoom(e.target.value.toUpperCase())}
                          className="flex-1 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm focus:border-[hsl(40,5%,72%)]/50 outline-none"
                        />
                        <button
                          onClick={() => coTourRoom && startCoTour(false)}
                          disabled={!coTourRoom}
                          className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm disabled:opacity-40"
                        >
                          Entrar
                        </button>
                      </div>
                      <p className="text-[11px] text-white/50 leading-relaxed">
                        O guia controla qual foto está aberta e o ângulo. Espectadores acompanham em sincronia.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-white/50">Sala</div>
                          <div className="font-mono text-lg">{coTourRoom}</div>
                        </div>
                        <button
                          onClick={() => { navigator.clipboard.writeText(coTourRoom!); toast.success("Código copiado"); }}
                          className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-white/60">Função</span>
                        <span className="text-[hsl(40,5%,72%)]">{coTourRole === "guide" ? "Guia (você controla)" : "Espectador"}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-white/60">Conectados</span>
                        <span>{coTourPeers}</span>
                      </div>
                      <button
                        onClick={leaveCoTour}
                        className="w-full px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm"
                      >
                        Sair da sala
                      </button>
                    </div>
                  )}
                  <button
                    onClick={() => setCoTourOpen(false)}
                    className="w-full mt-4 text-[11px] text-white/40 hover:text-white/70"
                  >
                    Fechar
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Atalhos */}
          <AnimatePresence>
            {showHelp && (
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
                onClick={() => setShowHelp(false)}
              >
                <motion.div
                  initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-sm rounded-2xl bg-[hsl(20,14%,9%)] border border-[hsl(40,5%,72%)]/25 p-6 text-white"
                >
                  <h3 className="font-display text-lg mb-4">Atalhos de teclado</h3>
                  <div className="space-y-2 text-sm">
                    {[
                      ["W A S D / ←↑↓→", "Olhar em volta"],
                      ["1 – 9 / 0", "Navegar entre fotos"],
                      ["?", "Mostrar ajuda"],
                      ["ESC", "Fechar"],
                    ].map(([k, d]) => (
                      <div key={k} className="flex items-center justify-between py-1.5 border-b border-white/5">
                        <kbd className="px-2 py-0.5 rounded bg-white/10 border border-white/10 font-mono text-[11px]">{k}</kbd>
                        <span className="text-white/70">{d}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default ImmersiveTour;
