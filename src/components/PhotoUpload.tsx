import { useState, useCallback, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Camera, X, Upload, Image as ImageIcon, Loader2, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/imageCompression";
import { guardarFotoLocal, lerFotoLocal, apagarFotoLocal, apagarFotosLocais, ehFotoLocal } from "@/lib/fotosRascunho";

interface PhotoUploadProps {
  photos: string[];
  onPhotosChange: (photos: string[]) => void;
  maxPhotos?: number;
  /** Bucket de destino no Supabase Storage. Default: imóveis. */
  bucket?: string;
  /** Pasta dentro do bucket. Default: "listings". */
  folder?: string;
  /**
   * Guarda as fotos no navegador ("local:<id>") em vez de subir na hora. O envio
   * acontece junto com o anúncio, já na pasta do imóvel (ver lib/fotosRascunho).
   */
  adiarEnvio?: boolean;
}

/** Prévia de uma foto: endereço público ou foto guardada no navegador. */
export const FotoPrevia = ({ src, alt, className }: { src: string; alt: string; className?: string }) => {
  const [url, setUrl] = useState<string | null>(ehFotoLocal(src) ? null : src);
  useEffect(() => {
    if (!ehFotoLocal(src)) { setUrl(src); return; }
    let objeto: string | null = null;
    let vivo = true;
    lerFotoLocal(src).then((f) => {
      if (!vivo || !f) return;
      objeto = URL.createObjectURL(f);
      setUrl(objeto);
    });
    return () => { vivo = false; if (objeto) URL.revokeObjectURL(objeto); };
  }, [src]);
  if (!url) return <div className={`${className ?? ""} bg-secondary/40 animate-pulse`} aria-label={alt} />;
  return <img src={url} alt={alt} className={className} />;
};

const PhotoUpload = ({ photos, onPhotosChange, maxPhotos = 10, bucket = "property-images", folder = "listings", adiarEnvio = false }: PhotoUploadProps) => {
  const [isUploading, setIsUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [aiEnhance, setAiEnhance] = useState(false);
  const [aiMode, setAiMode] = useState<"light" | "stage">("light");
  const [enhancingIdx, setEnhancingIdx] = useState<number | null>(null);
  const [enhanceQueue, setEnhanceQueue] = useState<
    Array<{ original: string; enhanced: string | null; status: "pending" | "done" | "error" }>
  >([]);
  const [showEnhanceModal, setShowEnhanceModal] = useState(false);

  // Ref que reflete a versão mais atual do array de fotos, sem depender de
  // closures dentro do handleUpload (que podia capturar a versão stale durante
  // o batch lento do enhance da IA — daí o bug "0/10" que ficava após terminar).
  const photosRef = useRef<string[]>(photos);
  useEffect(() => { photosRef.current = photos; }, [photos]);

  const fileToDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(file);
    });

  const dataUrlToFile = async (dataUrl: string, name: string) => {
    const blob = await (await fetch(dataUrl)).blob();
    return new File([blob], name, { type: blob.type || "image/png" });
  };

  // OpenAI's image edit endpoint only accepts jpeg/png/webp. Formats like AVIF
  // (comum em fotos já otimizadas) precisam ser re-encodados antes de enviar —
  // o compressImage pula arquivos < 300 KB, então deixava AVIF passar e a IA
  // rejeitava com 400. Re-encoda via canvas mantendo a resolução original.
  const OPENAI_SUPPORTED = ["image/jpeg", "image/png", "image/webp"];
  const toSupportedDataUrl = (file: File): Promise<string> => {
    if (OPENAI_SUPPORTED.includes(file.type)) return fileToDataUrl(file);
    return new Promise<string>((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        URL.revokeObjectURL(url);
        if (!ctx) return reject(new Error("no canvas context"));
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/webp", 0.92));
      };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  };

  const enhanceWithAI = async (file: File): Promise<File> => {
    try {
      const dataUrl = await toSupportedDataUrl(file);
      const { data, error } = await supabase.functions.invoke("enhance-photo", {
        body: { imageUrl: dataUrl, mode: aiMode },
      });
      if (error || !data?.imageUrl) return file;
      const enhanced = await dataUrlToFile(data.imageUrl, `ai-${file.name.replace(/\.\w+$/, ".png")}`);
      return await compressImage(enhanced);
    } catch (e) {
      if (import.meta.env.DEV) console.error("AI enhance failed", e);
      return file;
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const remainingSlots = maxPhotos - photosRef.current.length;
    if (remainingSlots <= 0) return;

    setIsUploading(true);

    const filesToUpload = Array.from(files).slice(0, remainingSlots);

    // If AI enhance is on, prepare preview queue and open modal
    if (aiEnhance) {
      const initial = await Promise.all(
        filesToUpload.map(async (f) => ({
          original: await fileToDataUrl(f),
          enhanced: null as string | null,
          status: "pending" as const,
        }))
      );
      setEnhanceQueue(initial);
      setShowEnhanceModal(true);
    }

    for (let idx = 0; idx < filesToUpload.length; idx++) {
      const rawFile = filesToUpload[idx];
      if (!rawFile.type.startsWith("image/")) continue;

      let file = await compressImage(rawFile);
      if (aiEnhance) {
        setEnhancingIdx(idx);
        file = await enhanceWithAI(file);
        try {
          const previewUrl = await fileToDataUrl(file);
          setEnhanceQueue((q) =>
            q.map((it, i) => (i === idx ? { ...it, enhanced: previewUrl, status: "done" } : it))
          );
        } catch {
          setEnhanceQueue((q) =>
            q.map((it, i) => (i === idx ? { ...it, status: "error" } : it))
          );
        }
      }

      // Generate unique filename
      const fileExt = file.name.split(".").pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
      const filePath = `${folder}/${fileName}`;

      if (adiarEnvio) {
        try {
          const ref = await guardarFotoLocal(file);
          const next = [...photosRef.current, ref];
          photosRef.current = next;
          onPhotosChange(next);
        } catch (error) {
          if (import.meta.env.DEV) console.error("Erro ao guardar a foto no navegador:", error);
        }
        continue;
      }

      try {
        const { error: uploadError } = await supabase.storage
          .from(bucket)
          .upload(filePath, file);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from(bucket)
          .getPublicUrl(filePath);

        if (urlData?.publicUrl) {
          // Update incremental: usa o ref (sempre fresh) e atualiza o ref imediatamente
          // para o próximo loop ver a contagem correta sem aguardar o re-render do pai.
          const next = [...photosRef.current, urlData.publicUrl];
          photosRef.current = next;
          onPhotosChange(next);
        }
      } catch (error) {
        if (import.meta.env.DEV) console.error("Error uploading file:", error);
      }
    }

    setEnhancingIdx(null);
    setIsUploading(false);
  };

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    handleUpload(e.dataTransfer.files);
  }, [photos]);

  const removePhoto = (index: number) => {
    void apagarFotoLocal(photos[index]);
    const newPhotos = photos.filter((_, i) => i !== index);
    onPhotosChange(newPhotos);
  };

  return (
    <div className="space-y-4">
      {/* AI Enhance preview modal */}
      <AnimatePresence>
        {showEnhanceModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-obsidian/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-background border border-border/50 rounded-2xl max-w-3xl w-full max-h-[88vh] overflow-hidden flex flex-col shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-border/40 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[hsl(40,5%,65%)]" />
                  <h3 className="font-display text-lg text-foreground">Aprimoramento por IA</h3>
                </div>
                <span className="text-xs text-muted-foreground">
                  {enhanceQueue.filter((q) => q.status === "done").length}/{enhanceQueue.length}
                </span>
              </div>
              <div className="overflow-y-auto p-5 flex-1 space-y-4">
                {enhanceQueue.map((item, i) => (
                  <div key={i} className="grid grid-cols-2 gap-3">
                    <div className="relative aspect-video rounded-lg overflow-hidden bg-secondary/30">
                      <img src={item.original} alt="Original" className="w-full h-full object-cover opacity-70" />
                      <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] uppercase tracking-wider bg-obsidian/70 text-white rounded">Original</span>
                    </div>
                    <div className="relative aspect-video rounded-lg overflow-hidden bg-secondary/30 border border-[hsl(40,5%,55%)]/40">
                      {item.enhanced ? (
                        <img src={item.enhanced} alt="Aprimorada" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-muted-foreground">
                          <Loader2 className="w-6 h-6 animate-spin text-[hsl(40,5%,65%)]" />
                          <span className="text-xs">Aprimorando…</span>
                        </div>
                      )}
                      <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] uppercase tracking-wider bg-[hsl(40,5%,55%)] text-[hsl(20,14%,8%)] rounded flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5" /> IA
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-6 py-4 border-t border-border/40 flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  {isUploading ? "Aguarde o término do aprimoramento…" : "Tudo pronto. Continue para revisar."}
                </p>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => { setShowEnhanceModal(false); setEnhanceQueue([]); }}
                  className="px-5 py-2 rounded-none text-xs font-medium uppercase tracking-[0.18em] bg-foreground text-background disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
                >
                  Continuar para revisão
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Upload area */}
      <div
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        className={`relative border-2 border-dashed rounded-xl p-8 text-center transition-all duration-300 ${
          dragActive
            ? "border-primary bg-primary/5"
            : "border-border/50 hover:border-primary/30"
        } ${photos.length >= maxPhotos ? "opacity-50 pointer-events-none" : ""}`}
      >
        <input
          type="file"
          multiple
          accept="image/*"
          onChange={(e) => handleUpload(e.target.files)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          disabled={isUploading || photos.length >= maxPhotos}
        />
        
        {isUploading ? (
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-10 h-10 text-primary animate-spin" />
            <p className="text-off-white">{adiarEnvio ? "Preparando fotos..." : "Enviando fotos..."}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
              <Upload className="w-7 h-7 text-primary" />
            </div>
            <div>
              <p className="text-off-white font-medium">
                Arraste suas fotos aqui
              </p>
              <p className="text-off-white-dark text-sm mt-1">
                ou clique para selecionar
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              Máximo {maxPhotos} fotos • JPG, PNG ou WEBP
            </p>
          </div>
        )}
      </div>


      {/* Photo counter */}
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          {photos.length} de {maxPhotos} fotos adicionadas
        </span>
        {photos.length > 0 && (
          <button
            type="button"
            onClick={() => { void apagarFotosLocais(photos); onPhotosChange([]); }}
            className="text-destructive hover:text-destructive/80 transition-colors"
          >
            Remover todas
          </button>
        )}
      </div>

      {/* Photo grid */}
      <AnimatePresence>
        {photos.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
          >
            {photos.map((photo, index) => (
              <motion.div
                key={photo}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                className="relative aspect-square rounded-lg overflow-hidden group"
              >
                <FotoPrevia src={photo} alt={`Foto ${index + 1}`} className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-obsidian/60 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center">
                  <button
                    type="button"
                    aria-label={`Remover foto ${index + 1}`}
                    onClick={() => removePhoto(index)}
                    className="w-10 h-10 rounded-full bg-destructive text-white flex items-center justify-center hover:bg-destructive/80 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {index === 0 && (
                  <span className="absolute top-2 left-2 px-2 py-1 bg-primary text-xs text-primary-foreground rounded font-medium">
                    Capa
                  </span>
                )}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tips */}
      {photos.length === 0 && (
        <div className="bg-secondary/40 border border-border/50 rounded-xl p-4">
          <p className="text-sm text-foreground">
            <strong className="text-primary">Dica:</strong> Fotos de qualidade aumentam as chances
            de venda. Tire fotos com boa iluminação, de diferentes ângulos e mostre os melhores ambientes.
          </p>
        </div>
      )}
    </div>
  );
};

export default PhotoUpload;
