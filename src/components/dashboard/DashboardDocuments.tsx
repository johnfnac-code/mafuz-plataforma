import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { motion } from "framer-motion";
import { FileText, Upload, CheckCircle, AlertCircle, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";

interface PropertyDoc {
  id: string;
  property_id: string;
  doc_type: string;
  doc_label: string;
  file_url: string | null;
  status: string;
  notes: string | null;
}

const REQUIRED_DOCS = [
  { type: "matricula", label: "Matrícula do Imóvel", description: "Certidão de matrícula atualizada do cartório de registro" },
  { type: "cri", label: "Certidão de Registro (CRI)", description: "Certidão negativa de ônus reais" },
  { type: "iptu", label: "IPTU", description: "Carnê ou comprovante de quitação do IPTU" },
  { type: "planta", label: "Planta do Imóvel", description: "Planta baixa aprovada pela prefeitura" },
  { type: "habite_se", label: "Habite-se", description: "Certidão de conclusão de obra" },
  { type: "condominio", label: "Declaração de Condomínio", description: "Certidão negativa de débitos condominiais" },
  { type: "energia", label: "Conta de Energia", description: "Última conta de energia elétrica" },
  { type: "agua", label: "Conta de Água", description: "Última conta de água" },
];

const statusIcons: Record<string, { icon: any; color: string; label: string }> = {
  pending: { icon: Clock, color: "text-amber-500", label: "Pendente" },
  uploaded: { icon: Upload, color: "text-blue-500", label: "Enviado" },
  approved: { icon: CheckCircle, color: "text-emerald-500", label: "Aprovado" },
  rejected: { icon: AlertCircle, color: "text-red-500", label: "Revisão necessária" },
};

const DashboardDocuments = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [docs, setDocs] = useState<PropertyDoc[]>([]);
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const fetch = async () => {
      // Get user's first property
      const { data: props } = await supabase
        .from("properties")
        .select("id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (props) {
        setPropertyId(props.id);
        const { data: existingDocs } = await supabase
          .from("property_documents")
          .select("*")
          .eq("property_id", props.id);
        setDocs((existingDocs as PropertyDoc[]) || []);
      }
      setLoading(false);
    };
    fetch();
  }, [user]);

  const getDocStatus = (type: string) => {
    const doc = docs.find((d) => d.doc_type === type);
    return doc ? doc.status : "pending";
  };

  const getDocFile = (type: string) => docs.find((d) => d.doc_type === type);

  const completedCount = docs.filter((d) => d.status === "uploaded" || d.status === "approved").length;
  const progress = (completedCount / REQUIRED_DOCS.length) * 100;

  const handleUpload = async (docType: string, docLabel: string, file: File) => {
    if (!user || !propertyId) return;
    setUploading(docType);

    try {
      const filePath = `${user.id}/${propertyId}/${docType}-${Date.now()}.${file.name.split(".").pop()}`;
      const { error: uploadError } = await supabase.storage
        .from("user-documents")
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("user-documents")
        .getPublicUrl(filePath);

      const existingDoc = docs.find((d) => d.doc_type === docType);

      if (existingDoc) {
        await supabase
          .from("property_documents")
          .update({ file_url: urlData.publicUrl, status: "uploaded", uploaded_at: new Date().toISOString() })
          .eq("id", existingDoc.id);
        setDocs((prev) => prev.map((d) => d.id === existingDoc.id ? { ...d, file_url: urlData.publicUrl, status: "uploaded" } : d));
      } else {
        const { data: newDoc } = await supabase
          .from("property_documents")
          .insert({
            property_id: propertyId,
            user_id: user.id,
            doc_type: docType,
            doc_label: docLabel,
            file_url: urlData.publicUrl,
            status: "uploaded",
            uploaded_at: new Date().toISOString(),
          })
          .select()
          .single();
        if (newDoc) setDocs((prev) => [...prev, newDoc as PropertyDoc]);
      }

      toast({ title: "Documento enviado", description: `${docLabel} foi enviado com sucesso.` });
    } catch (err: any) {
      toast({ title: "Erro no upload", description: err.message, variant: "destructive" });
    } finally {
      setUploading(null);
    }
  };

  if (loading) return <div className="py-12 text-center text-muted-foreground">Carregando...</div>;

  if (!propertyId) {
    return (
      <div className="text-center py-20 border border-dashed border-border rounded-2xl">
        <FileText className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
        <h3 className="font-display text-lg font-semibold text-foreground mb-2">Cadastre um imóvel primeiro</h3>
        <p className="text-sm text-muted-foreground">A central de documentos ficará disponível após cadastrar seu imóvel.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground">Central de Documentos</h2>
        <p className="text-sm text-muted-foreground mt-1">Checklist documental do seu imóvel</p>
      </div>

      {/* Progress bar */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-medium text-foreground">{completedCount} de {REQUIRED_DOCS.length} documentos</span>
          <span className="text-sm text-muted-foreground">{Math.round(progress)}%</span>
        </div>
        <Progress value={progress} className="h-2" />
        {completedCount < REQUIRED_DOCS.length && (
          <div className="flex items-center gap-2 mt-3">
            <AlertCircle className="w-4 h-4 text-amber-500" />
            <span className="text-xs text-muted-foreground">Documentos pendentes não impedem o anúncio, mas completá-los agiliza a negociação.</span>
          </div>
        )}
      </div>

      {/* Document List */}
      <div className="space-y-3">
        {REQUIRED_DOCS.map((doc, i) => {
          const status = getDocStatus(doc.type);
          const config = statusIcons[status] || statusIcons.pending;
          const Icon = config.icon;
          const existingFile = getDocFile(doc.type);

          return (
            <motion.div
              key={doc.type}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              className="p-5 rounded-xl border border-border/50 bg-card flex items-center gap-4"
            >
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                status === "approved" ? "bg-emerald-500/10" :
                status === "uploaded" ? "bg-blue-500/10" :
                status === "rejected" ? "bg-red-500/10" :
                "bg-secondary"
              }`}>
                <Icon className={`w-5 h-5 ${config.color}`} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-medium text-foreground">{doc.label}</h4>
                  <Badge variant={status === "pending" ? "outline" : status === "approved" ? "default" : "secondary"} className="text-[10px]">
                    {config.label}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">{doc.description}</p>
              </div>

              <div className="shrink-0">
                <label className="cursor-pointer">
                  <input
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUpload(doc.type, doc.label, file);
                    }}
                    disabled={uploading === doc.type}
                  />
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                    uploading === doc.type ? "border-border text-muted-foreground" :
                    existingFile ? "border-border text-muted-foreground hover:border-primary/30 hover:text-foreground" :
                    "border-primary/30 text-foreground hover:bg-primary/5"
                  }`}>
                    <Upload className="w-3.5 h-3.5" />
                    {uploading === doc.type ? "Enviando..." : existingFile ? "Substituir" : "Enviar"}
                  </span>
                </label>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};

export default DashboardDocuments;
