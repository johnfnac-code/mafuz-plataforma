import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import {
  clamp,
  clampOffset as clampOffsetPx,
  coverScale,
  cropRect,
  framePx,
} from "@/lib/cropGeometry";
import { ZoomIn, ZoomOut, Check, RotateCw, Loader2 } from "lucide-react";

// Editor de recorte (estilo WhatsApp): arraste para posicionar, pinça/roda para
// zoom, botão para girar. Sem dependência externa — canvas puro.
//
// Nasceu como recorte circular de avatar e foi generalizado para qualquer
// proporção: o banner da imobiliária é 4:1, o avatar é 1:1 circular. Ver
// AvatarCropper.tsx, que é este componente com os padrões de avatar.

const PADDING = 34; // folga entre o frame de recorte e a borda do viewport
const MAX_ZOOM = 4;

// Frame medido contra a janela real — o diálogo não pode estourar no celular.
const measureFrame = (aspect: number) =>
  framePx(aspect, typeof window === "undefined" ? 1024 : window.innerWidth);

export interface ImageCropperProps {
  /** Arquivo de imagem selecionado pelo usuário (abre o editor quando definido) */
  file: File | null;
  open: boolean;
  onCancel: () => void;
  /** Recebe o recorte final (WebP na proporção pedida, pronto para upload) */
  onConfirm: (blob: Blob) => void;
  /** Proporção do recorte (largura ÷ altura). 1 = quadrado, 4 = faixa 4:1. */
  aspect?: number;
  /** Máscara redonda (avatar) ou retangular (banner, capa). */
  shape?: "circle" | "rect";
  /** Largura do arquivo final em px; a altura sai da proporção. */
  outputWidth?: number;
  title?: string;
  description?: string;
}

const ImageCropper = ({
  file,
  open,
  onCancel,
  onConfirm,
  aspect = 1,
  shape = "circle",
  outputWidth = 512,
  title = "Ajustar imagem",
  description = "Arraste para posicionar e use o zoom para enquadrar.",
}: ImageCropperProps) => {
  const [src, setSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0); // graus: 0, 90, 180, 270
  const [ready, setReady] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [frame, setFrame] = useState(() => measureFrame(aspect));

  const imgRef = useRef<HTMLImageElement | null>(null);
  const natural = useRef({ w: 0, h: 0 }); // dimensões considerando a rotação atual
  const baseScale = useRef(1);
  const zoomRef = useRef(1);
  const offsetRef = useRef({ x: 0, y: 0 });
  // O frame também vive numa ref: a matemática do recorte roda em handlers de
  // ponteiro e no export, fora do ciclo de render.
  const frameRef = useRef(frame);
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  // Sincroniza refs (usados nos handlers de ponteiro para evitar estado obsoleto)
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useEffect(() => { offsetRef.current = offset; }, [offset]);

  // Carrega a imagem a partir do arquivo
  useEffect(() => {
    if (!file || !open) return;
    const url = URL.createObjectURL(file);
    // O frame é medido na abertura: a janela pode ter mudado de tamanho desde
    // a última vez que o diálogo apareceu.
    const f = measureFrame(aspect);
    frameRef.current = f;
    setFrame(f);
    setSrc(url);
    setReady(false);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
    return () => URL.revokeObjectURL(url);
  }, [file, open, aspect]);

  // Recalcula a escala-base sempre que a imagem carrega ou a rotação muda
  const recomputeBase = useCallback((rot: number) => {
    const img = imgRef.current;
    if (!img) return;
    const swapped = rot % 180 !== 0;
    const w = swapped ? img.naturalHeight : img.naturalWidth;
    const h = swapped ? img.naturalWidth : img.naturalHeight;
    natural.current = { w, h };
    // "cover": no zoom 1 a imagem preenche o frame inteiro, sem tarja.
    baseScale.current = coverScale(natural.current, frameRef.current);
  }, []);

  const clampOffset = useCallback(
    (off: { x: number; y: number }, z: number) =>
      clampOffsetPx(off, natural.current, frameRef.current, baseScale.current * z),
    [],
  );

  const onImgLoad = () => {
    recomputeBase(0);
    setReady(true);
  };

  const applyZoom = useCallback((nz: number) => {
    const z = clamp(nz, 1, MAX_ZOOM);
    setZoom(z);
    zoomRef.current = z;
    setOffset((o) => clampOffset(o, z));
  }, [clampOffset]);

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    recomputeBase(nextRot);
    setZoom(1);
    zoomRef.current = 1;
    setOffset({ x: 0, y: 0 });
  };

  // ---- Gestos: arraste (pan) e pinça (pinch-to-zoom) ----
  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: zoomRef.current };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const prev = pointers.current.get(e.pointerId)!;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];

    if (pts.length === 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      setOffset((o) => clampOffset({ x: o.x + dx, y: o.y + dy }, zoomRef.current));
    } else if (pts.length >= 2 && pinch.current) {
      const [a, b] = pts;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const nz = clamp((pinch.current.zoom * dist) / pinch.current.dist, 1, MAX_ZOOM);
      setZoom(nz);
      zoomRef.current = nz;
      setOffset((o) => clampOffset(o, nz));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    applyZoom(zoomRef.current * (1 - e.deltaY * 0.0015));
  };

  // ---- Geração do recorte final ----
  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img) return;
    setExporting(true);
    try {
      // 1) Renderiza a imagem já rotacionada num canvas intermediário,
      //    cujas coordenadas coincidem com o sistema usado no preview.
      const swapped = rotation % 180 !== 0;
      const rw = swapped ? img.naturalHeight : img.naturalWidth;
      const rh = swapped ? img.naturalWidth : img.naturalHeight;
      const rotated = document.createElement("canvas");
      rotated.width = rw;
      rotated.height = rh;
      const rctx = rotated.getContext("2d");
      if (!rctx) throw new Error("Canvas indisponível");
      rctx.translate(rw / 2, rh / 2);
      rctx.rotate((rotation * Math.PI) / 180);
      rctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

      // 2) Recorta a área visível dentro do frame (mesma matemática do preview).
      const { sx, sy, sW, sH } = cropRect(
        natural.current,
        frameRef.current,
        baseScale.current * zoom,
        offsetRef.current,
      );

      const outW = Math.round(outputWidth);
      const outH = Math.round(outputWidth / aspect);
      const out = document.createElement("canvas");
      out.width = outW;
      out.height = outH;
      const octx = out.getContext("2d");
      if (!octx) throw new Error("Canvas indisponível");
      octx.imageSmoothingQuality = "high";
      octx.drawImage(rotated, sx, sy, sW, sH, 0, 0, outW, outH);

      out.toBlob(
        (blob) => {
          setExporting(false);
          if (blob) onConfirm(blob);
        },
        "image/webp",
        0.9,
      );
    } catch {
      setExporting(false);
    }
  };

  const eff = baseScale.current * zoom;
  const dispW = natural.current.w * eff;
  const dispH = natural.current.h * eff;
  const viewport = { w: frame.w + PADDING * 2, h: frame.h + PADDING * 2 };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent className={cn("rounded-2xl", frame.w > 300 ? "max-w-2xl" : "max-w-md")}>
        <DialogHeader>
          <DialogTitle className="font-display">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {/* Área de edição */}
        <div className="flex flex-col items-center gap-5 py-2">
          <div
            className="relative overflow-hidden rounded-xl bg-neutral-900 touch-none select-none"
            style={{ width: viewport.w, height: viewport.h, maxWidth: "100%" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
          >
            {src && (
              <img
                ref={imgRef}
                src={src}
                alt="Recorte"
                onLoad={onImgLoad}
                draggable={false}
                className="absolute left-1/2 top-1/2 max-w-none pointer-events-none"
                style={{
                  width: dispW || undefined,
                  height: dispH || undefined,
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg)`,
                  opacity: ready ? 1 : 0,
                  transformOrigin: "center",
                }}
              />
            )}

            {/* Máscara escura com recorte iluminado (efeito "spotlight") */}
            <div
              className="absolute left-1/2 top-1/2 pointer-events-none"
              style={{
                width: frame.w,
                height: frame.h,
                borderRadius: shape === "circle" ? 9999 : 12,
                transform: "translate(-50%, -50%)",
                boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
                outline: "1px solid rgba(255,255,255,0.7)",
              }}
            />

            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-white/70 animate-spin" />
              </div>
            )}
          </div>

          {/* Controle de zoom */}
          <div className="flex items-center gap-3 w-full px-1">
            <ZoomOut className="w-4 h-4 text-muted-foreground shrink-0" />
            <Slider
              value={[zoom]}
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              onValueChange={(v) => applyZoom(v[0])}
              className="flex-1"
            />
            <ZoomIn className="w-4 h-4 text-muted-foreground shrink-0" />
            <button
              onClick={handleRotate}
              className="ml-1 p-2 rounded-lg border border-border/60 text-muted-foreground hover:text-foreground hover:border-primary/40 transition-all shrink-0"
              aria-label="Girar"
              type="button"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onCancel} className="rounded-xl">
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={!ready || exporting} className="btn-premium rounded-xl gap-2">
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Confirmar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ImageCropper;
