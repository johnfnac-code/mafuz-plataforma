import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Camera, X, Upload, Loader2, Star, GripVertical, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { compressImage } from "@/lib/imageCompression";

interface PropertyImage {
  id: string;
  file_url: string;
  label: string | null;
  is_cover: boolean;
  sort_order: number;
}

interface PropertyPhotoManagerProps {
  propertyId: string;
  isOpen: boolean;
  onClose: () => void;
}

const PropertyPhotoManager = ({ propertyId, isOpen, onClose }: PropertyPhotoManagerProps) => {
  const { user } = useAuth();
  const [images, setImages] = useState<PropertyImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const fetchImages = useCallback(async () => {
    const { data } = await supabase
      .from("property_images")
      .select("id, file_url, label, is_cover, sort_order")
      .eq("property_id", propertyId)
      .order("sort_order", { ascending: true });
    setImages((data as PropertyImage[]) || []);
    setLoading(false);
  }, [propertyId]);

  useEffect(() => {
    if (isOpen) fetchImages();
  }, [isOpen, fetchImages]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || !user) return;
    setUploading(true);

    for (const rawFile of Array.from(files)) {
      if (!rawFile.type.startsWith("image/")) continue;
      const file = await compressImage(rawFile);
      const ext = file.name.split(".").pop();
      const path = `${propertyId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const { error: uploadErr } = await supabase.storage.from("property-images").upload(path, file);
      if (uploadErr) { toast.error("Erro no upload"); continue; }

      const { data: urlData } = supabase.storage.from("property-images").getPublicUrl(path);
      if (!urlData?.publicUrl) continue;

      await supabase.from("property_images").insert({
        property_id: propertyId,
        user_id: user.id,
        file_url: urlData.publicUrl,
        sort_order: images.length,
        is_cover: images.length === 0,
      });
    }

    await fetchImages();
    setUploading(false);
    toast.success("Fotos adicionadas com sucesso!");
  };

  const handleSetCover = async (imageId: string) => {
    await supabase.from("property_images").update({ is_cover: false }).eq("property_id", propertyId);
    await supabase.from("property_images").update({ is_cover: true }).eq("id", imageId);
    await fetchImages();
    toast.success("Foto de capa atualizada");
  };

  const handleDelete = async (imageId: string) => {
    await supabase.from("property_images").delete().eq("id", imageId);
    await fetchImages();
    toast.success("Foto removida");
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-3xl max-h-[85vh] bg-card rounded-3xl border border-border/50 shadow-2xl overflow-hidden flex flex-col"
        >
          <div className="p-6 border-b border-border/30 flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-foreground">Gerenciar Fotos</h3>
              <p className="text-sm text-muted-foreground">{images.length} foto(s) cadastrada(s)</p>
            </div>
            <button onClick={onClose} className="p-2 rounded-xl hover:bg-secondary/50">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Upload Area */}
            <label className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-border/50 rounded-2xl cursor-pointer hover:border-primary/30 transition-colors">
              {uploading ? (
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
              ) : (
                <>
                  <Upload className="w-8 h-8 text-muted-foreground mb-2" />
                  <p className="text-sm font-medium text-foreground">Arraste ou clique para adicionar</p>
                  <p className="text-xs text-muted-foreground mt-1">JPG, PNG, WebP • máx 10MB</p>
                </>
              )}
              <input type="file" multiple accept="image/*" className="hidden" onChange={(e) => handleUpload(e.target.files)} disabled={uploading} />
            </label>

            {/* Image Grid */}
            {loading ? (
              <div className="text-center py-8 text-muted-foreground">Carregando...</div>
            ) : images.length === 0 ? (
              <div className="text-center py-12">
                <Camera className="w-10 h-10 mx-auto text-muted-foreground/30 mb-3" />
                <p className="text-sm text-muted-foreground">Nenhuma foto cadastrada</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {images.map((img, i) => (
                  <motion.div
                    key={img.id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.05 }}
                    className="relative group rounded-2xl overflow-hidden border border-border/30 aspect-[4/3]"
                  >
                    <img src={img.file_url} alt={img.label || `Foto ${i + 1}`} className="w-full h-full object-cover" />
                    {img.is_cover && (
                      <Badge className="absolute top-2 left-2 gap-1 bg-primary/90 text-primary-foreground text-[10px]">
                        <Star className="w-3 h-3" /> Capa
                      </Badge>
                    )}
                    {/* Ações sempre visíveis no touch (mobile); reveladas por hover apenas no desktop */}
                    <div className="absolute inset-0 bg-black/25 md:bg-black/0 md:group-hover:bg-black/40 transition-colors flex items-center justify-center gap-2 opacity-100 md:opacity-0 md:group-hover:opacity-100">
                      {!img.is_cover && (
                        <button onClick={() => handleSetCover(img.id)} className="p-2 rounded-xl bg-white/20 backdrop-blur-sm text-white hover:bg-white/30">
                          <Star className="w-4 h-4" />
                        </button>
                      )}
                      <button onClick={() => handleDelete(img.id)} className="p-2 rounded-xl bg-red-500/20 backdrop-blur-sm text-white hover:bg-red-500/40">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 border-t border-border/30 flex justify-end">
            <Button onClick={onClose} variant="outline" className="rounded-xl">Fechar</Button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default PropertyPhotoManager;
