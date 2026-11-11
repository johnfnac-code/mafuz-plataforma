import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FileText, Upload, X, CheckCircle, Clock, AlertCircle, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";

interface PropertyDoc {
  id: string;
  doc_type: string;
  doc_label: string;
  file_url: string | null;
  status: string;
}

const REQUIRED_DOCS = [
  { type: "matricula", label: "Matrícula do Imóvel" },
  { type: "cri", label: "Certidão de Registro (CRI)" },
  { type: "iptu", label: "IPTU" },
  { type: "planta", label: "Planta do Imóvel" },
  { type: "habite_se", label: "Habite-se" },
  { type: "condominio", label: "Declaração de Condomínio" },
  { type: "energia", label: "Conta de Energia" },
  { type: "agua", label: "Conta de Água" },
];

const statusConfig: Record<string, { icon: any; color: string; label: string }> = {
  pending: { icon: Clock, color: "text-amber-500", label: "Pendente" },
  uploaded: { icon: Upload, color: "text-blue-500", label: "Enviado" },
  approved: { icon: CheckCircle, color: "text-emerald-500", label: "Aprovado" },
  rejected: { icon: AlertCircle, color: "text-destructive", label: "Revisão" },
};

interface PropertyDocManagerProps {
  propertyId: string;
  isOpen: boolean;
  onClose: () => void;
}

const PropertyDocManager = ({ propertyId, isOpen, onClose }: PropertyDocManagerProps) => {
  const { user } = useAuth();
  const [docs, setDocs] = useState<PropertyDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);

  const fetchDocs = useCallback(async () => {
    const { data } = await supabase
      .from("property_documents")
      .select("id, doc_type, doc_label, file_url, status")
      .eq("property_id", propertyId);
    setDocs((data as PropertyDoc[]) || []);
    setLoading(false);
  }, [propertyId]);

  useEffect(() => {
    if (isOpen) fetchDocs();
  }, [isOpen, fetchDocs]);

  const handleUpload = async (docType: string, docLabel: string, file: File) => {
    if (!user) return;
    setUploading(docType);

    const ext = file.name.split(".").pop();
    const path = `${propertyId}/${docType}-${Date.now()}.${ext}`;

    const { error: uploadErr } = await supabase.storage.from("documents").upload(path, file);
    if (uploadErr) { toast.error("Erro no upload"); setUploading(null); return; }

    const { data: urlData } = supabase.storage.from("documents").getPublicUrl(path);
    const fileUrl = urlData?.publicUrl || path;

    const existing = docs.find(d => d.doc_type === docType);
    if (existing) {
      await supabase.from("property_documents").update({ file_url: fileUrl, status: "uploaded", uploaded_at: new Date().toISOString() }).eq("id", existing.id);
    } else {
      await supabase.from("property_documents").insert({
        property_id: propertyId,
        user_id: user.id,
        doc_type: docType,
        doc_label: docLabel,
        file_url: fileUrl,
        status: "uploaded",
        uploaded_at: new Date().toISOString(),
      });
    }

    await fetchDocs();
    setUploading(null);
    toast.success(`${docLabel} enviado com sucesso`);
  };

  if (!isOpen) return null;

  const completedCount = docs.filter(d => d.file_url).length;
  const completionPct = Math.round((completedCount / REQUIRED_DOCS.length) * 100);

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
          className="w-full max-w-2xl max-h-[85vh] bg-card rounded-3xl border border-border/50 shadow-2xl overflow-hidden flex flex-col"
        >
          <div className="p-6 border-b border-border/30">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-foreground">Documentação do Imóvel</h3>
                <p className="text-sm text-muted-foreground">{completedCount} de {REQUIRED_DOCS.length} documentos enviados</p>
              </div>
              <button onClick={onClose} className="p-2 rounded-xl hover:bg-secondary/50">
                <X className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>
            <Progress value={completionPct} className="h-2" />
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-3">
            {loading ? (
              <div className="text-center py-8 text-muted-foreground">Carregando...</div>
            ) : (
              REQUIRED_DOCS.map((req, i) => {
                const doc = docs.find(d => d.doc_type === req.type);
                const status = doc?.status || "pending";
                const config = statusConfig[status] || statusConfig.pending;
                const StatusIcon = config.icon;
                const isUploading = uploading === req.type;

                return (
                  <motion.div
                    key={req.type}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="flex items-center justify-between p-4 rounded-2xl border border-border/30 bg-secondary/10 hover:bg-secondary/20 transition-colors"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <FileText className={`w-5 h-5 flex-shrink-0 ${config.color}`} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{req.label}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <StatusIcon className={`w-3 h-3 ${config.color}`} />
                          <span className={`text-[11px] ${config.color}`}>{config.label}</span>
                        </div>
                      </div>
                    </div>
                    <label className="flex-shrink-0">
                      <Button variant="outline" size="sm" className="rounded-xl gap-1.5 text-xs cursor-pointer" disabled={isUploading} asChild>
                        <span>
                          {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          {doc?.file_url ? "Substituir" : "Enviar"}
                        </span>
                      </Button>
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUpload(req.type, req.label, file);
                          e.target.value = "";
                        }}
                        disabled={isUploading}
                      />
                    </label>
                  </motion.div>
                );
              })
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

export default PropertyDocManager;
