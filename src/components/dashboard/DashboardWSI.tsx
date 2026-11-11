import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { motion } from "framer-motion";
import {
  Award, FileText, Camera, MapPin, Building, Sparkles, DollarSign, RefreshCw,
  Stethoscope, ShieldCheck, Upload, AlertCircle, Filter,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

interface WSIScore {
  id: string;
  overall_score: number;
  documentation_score: number;
  photos_score: number;
  location_score: number;
  structure_score: number;
  amenities_score: number;
  price_competitiveness_score: number;
  calculated_at: string;
  details: Record<string, any>;
}

interface DashboardWSIProps {
  propertyId: string | null;
}

interface PropertyLite {
  id: string;
  title: string;
  neighborhood: string;
  property_type: string;
  price: number;
  bedrooms: number | null;
  bathrooms: number | null;
  area_total: number | null;
  area_built: number | null;
  year_built: number | null;
  parking_spots: number | null;
  amenities: string[] | null;
}

const scoreCategories = [
  { key: "documentation_score", label: "Documentação", icon: FileText, weight: 25, description: "Completude dos documentos essenciais" },
  { key: "photos_score", label: "Fotos", icon: Camera, weight: 20, description: "Quantidade e qualidade das imagens" },
  { key: "location_score", label: "Localização", icon: MapPin, weight: 20, description: "Bairro, mobilidade e infraestrutura" },
  { key: "structure_score", label: "Estrutura", icon: Building, weight: 15, description: "Idade, conservação e tipologia" },
  { key: "amenities_score", label: "Amenidades", icon: Sparkles, weight: 10, description: "Lazer, comodidades e diferenciais" },
  { key: "price_competitiveness_score", label: "Competitividade", icon: DollarSign, weight: 10, description: "Preço vs. mercado da região" },
];

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  apartment: "Apartamento",
  house: "Casa",
  penthouse: "Cobertura",
  mansion: "Mansão",
  commercial: "Comercial",
  land: "Terreno",
};

const REQUIRED_DOC_TYPES = [
  { type: "matricula", label: "Matrícula" },
  { type: "iptu", label: "IPTU" },
  { type: "energia", label: "Conta de Energia" },
  { type: "agua", label: "Conta de Água" },
  { type: "habite_se", label: "Habite-se" },
  { type: "planta", label: "Planta" },
  { type: "condominio", label: "Decl. Condomínio" },
  { type: "cri", label: "CRI" },
];

const getScoreColor = (score: number) => {
  if (score >= 80) return "text-emerald-500";
  if (score >= 60) return "text-amber-500";
  return "text-red-500";
};
const getScoreBg = (score: number) => {
  if (score >= 80) return "bg-emerald-500";
  if (score >= 60) return "bg-amber-500";
  return "bg-red-500";
};
const getScoreLabel = (score: number) => {
  if (score >= 90) return "Excelente";
  if (score >= 80) return "Ótimo";
  if (score >= 60) return "Bom";
  if (score >= 40) return "Regular";
  return "A melhorar";
};
// Indicadores do protocolo MFI v7.1 (exibidos quando details.version === "7.1").
const WSI_V71_INDICATORS: { key: string; label: string }[] = [
  { key: "score_bairro", label: "Score Bairro" },
  { key: "price_positioning", label: "Posicionamento de Preço" },
  { key: "scarcity", label: "Escassez (Scarcity)" },
  { key: "privacy_view", label: "Privacidade & Vista" },
  { key: "investment_momentum", label: "Momentum de Investimento" },
  { key: "traffic_mobility", label: "Trânsito & Mobilidade" },
  { key: "solar_comfort", label: "Solar & Conforto" },
  { key: "street_noise", label: "Via & Ruído" },
  { key: "walk_score", label: "Walk Score" },
  { key: "public_transport", label: "Transporte Público" },
  { key: "bike_score", label: "Bike Score" },
  { key: "seguranca", label: "Segurança" },
  { key: "area_verde", label: "Área Verde" },
];

const CLASSIFICATION_STYLE: Record<string, string> = {
  RARO: "bg-violet-500/15 text-violet-500 border-violet-500/30",
  DIAMANTE: "bg-sky-500/15 text-sky-500 border-sky-500/30",
  OURO: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  PRATA: "bg-slate-400/15 text-slate-400 border-slate-400/30",
  "EM CURADORIA": "bg-red-500/15 text-red-500 border-red-500/30",
};

const getDiagnosis = (score: number) => {
  if (score >= 85) return { tone: "emerald", title: "Imóvel em condições premium", body: "Documentação, fotos e atributos atendem ao padrão de mercado. Pronto para campanhas de destaque." };
  if (score >= 70) return { tone: "primary", title: "Imóvel competitivo, com pequenos ajustes", body: "Está bem posicionado. Pequenas melhorias elevam significativamente a conversão e o valor percebido." };
  if (score >= 50) return { tone: "amber", title: "Imóvel saudável, mas com pontos críticos", body: "Há lacunas documentais ou de apresentação que reduzem o tempo de exposição produtivo." };
  return { tone: "red", title: "Imóvel exige plano de melhorias urgente", body: "Sem ações nas categorias críticas, o imóvel terá baixa visibilidade e dificuldade de fechamento." };
};

const DashboardWSI = ({ propertyId: initialPropertyId }: DashboardWSIProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filtering state
  const [neighborhoodFilter, setNeighborhoodFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [allProperties, setAllProperties] = useState<PropertyLite[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(initialPropertyId);

  const [property, setProperty] = useState<PropertyLite | null>(null);
  const [wsi, setWsi] = useState<WSIScore | null>(null);
  const [docsCount, setDocsCount] = useState({ uploaded: 0, total: REQUIRED_DOC_TYPES.length });
  const [photosCount, setPhotosCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [uploadingDocType, setUploadingDocType] = useState<string | null>(null);

  // Sync prop change
  useEffect(() => { setSelectedPropertyId(initialPropertyId); }, [initialPropertyId]);

  // Load all of user's properties for filters
  useEffect(() => {
    if (!user) return;
    const load = async () => {
      const { data } = await supabase
        .from("properties")
        .select("id, title, neighborhood, property_type, price, bedrooms, bathrooms, area_total, area_built, year_built, parking_spots, amenities")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      setAllProperties((data || []) as PropertyLite[]);
    };
    load();
  }, [user]);

  // Distinct values for filters
  const neighborhoodOptions = useMemo(() => {
    const set = new Set(allProperties.map(p => p.neighborhood).filter(Boolean));
    return Array.from(set).sort();
  }, [allProperties]);
  const typeOptions = useMemo(() => {
    const set = new Set(allProperties.map(p => p.property_type).filter(Boolean));
    return Array.from(set).sort();
  }, [allProperties]);

  const filteredProperties = useMemo(() => {
    return allProperties.filter(p =>
      (neighborhoodFilter === "all" || p.neighborhood === neighborhoodFilter) &&
      (typeFilter === "all" || p.property_type === typeFilter)
    );
  }, [allProperties, neighborhoodFilter, typeFilter]);

  // Auto-pick first filtered property if current selection drops out of filter
  useEffect(() => {
    if (filteredProperties.length === 0) return;
    if (!selectedPropertyId || !filteredProperties.find(p => p.id === selectedPropertyId)) {
      setSelectedPropertyId(filteredProperties[0].id);
    }
  }, [filteredProperties, selectedPropertyId]);

  // Load detail for selected property
  useEffect(() => {
    if (!user || !selectedPropertyId) { setLoading(false); return; }
    const fetchAll = async () => {
      setLoading(true);
      const [propRes, scoreRes, docsRes, imgsRes] = await Promise.all([
        supabase.from("properties").select("id, title, neighborhood, property_type, price, bedrooms, bathrooms, area_total, area_built, year_built, parking_spots, amenities").eq("id", selectedPropertyId).maybeSingle(),
        supabase.from("property_wsi_scores").select("*").eq("property_id", selectedPropertyId).maybeSingle(),
        supabase.from("property_documents").select("doc_type, status").eq("property_id", selectedPropertyId),
        supabase.from("property_images").select("id").eq("property_id", selectedPropertyId),
      ]);
      setProperty((propRes.data as PropertyLite) || null);
      setWsi((scoreRes.data as WSIScore) || null);
      const uploadedDocs = (docsRes.data || []).filter((d: any) => d.status === "uploaded" || d.status === "approved").length;
      setDocsCount({ uploaded: uploadedDocs, total: REQUIRED_DOC_TYPES.length });
      setPhotosCount((imgsRes.data || []).length);
      setLoading(false);
    };
    fetchAll();
  }, [user, selectedPropertyId]);

  // Recalcula o MFI v7.1 via edge function (OpenAI + web_search + visão das fotos).
  // Modo `score_only`: só atualiza o score, sem mexer no status/publicação do imóvel.
  // A análise roda em background (202), então fazemos polling pelo novo calculated_at.
  const calculateWSI = async () => {
    if (!selectedPropertyId || !user || !property) return;
    setCalculating(true);
    try {
      const prevAt = wsi?.calculated_at ?? null;
      await supabase.functions.invoke("calculate-wsi", {
        body: { property_id: selectedPropertyId, mode: "score_only" },
      });
      let updated: WSIScore | null = null;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const { data } = await supabase
          .from("property_wsi_scores").select("*").eq("property_id", selectedPropertyId).maybeSingle();
        if (data && (data as WSIScore).calculated_at !== prevAt) { updated = data as WSIScore; break; }
      }
      if (updated) {
        setWsi(updated);
        const cls = (updated.details as any)?.classification;
        toast({ title: "MFI atualizado", description: `Mafuz Index: ${updated.overall_score}/100${cls ? ` — ${cls}` : ""}.` });
      } else {
        toast({ title: "Análise em andamento", description: "O MFI ainda está sendo calculado. Atualize novamente em instantes." });
      }
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setCalculating(false);
    }
  };

  // Build clinical recommendations
  const recommendations = useMemo(() => {
    if (!wsi || !property) return [];
    const recs: { category: string; priority: "alta" | "média" | "baixa"; action: string; gain: string }[] = [];
    if (wsi.documentation_score < 80) {
      const missing = docsCount.total - docsCount.uploaded;
      recs.push({ category: "Documentação", priority: missing >= 4 ? "alta" : "média", action: `Anexar ${missing} documento(s) pendente(s) (matrícula, IPTU, energia/água).`, gain: `+${Math.min(25, missing * 4)} pts no score geral` });
    }
    if (wsi.photos_score < 80) {
      const need = Math.max(0, 10 - photosCount);
      recs.push({ category: "Fotos", priority: photosCount < 5 ? "alta" : "média", action: `Adicionar ${need} foto(s) profissionais para alcançar o ideal de 10+.`, gain: `+${Math.min(20, need * 2)} pts e +35% de cliques` });
    }
    if (wsi.structure_score < 80) {
      const fields: { key: keyof PropertyLite; label: string }[] = [
        { key: "bedrooms", label: "quartos" }, { key: "bathrooms", label: "banheiros" },
        { key: "area_total", label: "área total" }, { key: "year_built", label: "ano de construção" },
        { key: "parking_spots", label: "vagas" },
      ];
      const missing = fields.filter(f => !property[f.key]).map(f => f.label);
      if (missing.length) recs.push({ category: "Estrutura", priority: "média", action: `Preencher dados faltantes: ${missing.join(", ")}.`, gain: `+${missing.length * 4} pts e melhor matching com IA` });
    }
    if (wsi.amenities_score < 70) {
      recs.push({ category: "Amenidades", priority: "baixa", action: "Listar pelo menos 5 amenidades do imóvel/condomínio (lazer, segurança, etc.).", gain: "+15 pts e maior atração de leads qualificados" });
    }
    if (wsi.price_competitiveness_score < 70) {
      recs.push({ category: "Preço", priority: "alta", action: "Solicitar reavaliação de mercado — preço atual pode estar acima/abaixo da média do bairro.", gain: "Reduz tempo médio de exposição em até 40%" });
    }
    if (wsi.location_score < 70) {
      recs.push({ category: "Localização", priority: "baixa", action: "Reforçar pontos fortes do entorno na descrição (mobilidade, serviços, escolas).", gain: "+10 pts e maior conversão de visitas" });
    }
    return recs;
  }, [wsi, property, docsCount, photosCount]);

  // Verified badge logic
  const hasVerifiedSeal = wsi && wsi.documentation_score >= 60 && docsCount.uploaded >= 2;

  const handleQuickUpload = async (docType: string, label: string, file: File) => {
    if (!user || !selectedPropertyId) return;
    setUploadingDocType(docType);
    try {
      const ext = file.name.split(".").pop();
      const filePath = `${user.id}/${selectedPropertyId}/${docType}-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("user-documents").upload(filePath, file);
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from("user-documents").getPublicUrl(filePath);

      // upsert
      const { data: existing } = await supabase
        .from("property_documents").select("id").eq("property_id", selectedPropertyId).eq("doc_type", docType).maybeSingle();

      if (existing) {
        await supabase.from("property_documents").update({
          file_url: urlData.publicUrl, status: "uploaded", uploaded_at: new Date().toISOString(),
        }).eq("id", existing.id);
      } else {
        await supabase.from("property_documents").insert({
          property_id: selectedPropertyId, user_id: user.id,
          doc_type: docType, doc_label: label, file_url: urlData.publicUrl,
          status: "uploaded", uploaded_at: new Date().toISOString(),
        });
      }
      setDocsCount(c => ({ ...c, uploaded: Math.min(c.total, c.uploaded + 1) }));
      toast({ title: "Documento anexado", description: `${label} enviado. Recalcule o MFI Score.` });
    } catch (err: any) {
      toast({ title: "Erro no upload", description: err.message, variant: "destructive" });
    } finally {
      setUploadingDocType(null);
    }
  };

  if (loading) return <div className="py-12 text-center text-muted-foreground">Carregando diagnóstico...</div>;

  if (allProperties.length === 0) {
    return (
      <div className="text-center py-20 border border-dashed border-border rounded-2xl">
        <Award className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
        <h3 className="font-display text-lg font-semibold text-foreground mb-2">Cadastre um imóvel para começar</h3>
        <p className="text-sm text-muted-foreground">O MFI Score precisa de pelo menos um imóvel para gerar o diagnóstico.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="font-display text-2xl font-semibold text-foreground">MFI Score</h2>
            {hasVerifiedSeal && (
              <Badge variant="default" className="gap-1 text-[10px] bg-emerald-500/15 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/20">
                <ShieldCheck className="w-3 h-3" /> Verificado
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">Diagnóstico clínico do imóvel — pontuação, lacunas e plano de ação</p>
        </div>
        <Button onClick={calculateWSI} disabled={calculating || !property} variant="outline" className="rounded-xl gap-2">
          <RefreshCw className={`w-4 h-4 ${calculating ? "animate-spin" : ""}`} />
          {calculating ? "Diagnosticando..." : wsi ? "Atualizar diagnóstico" : "Gerar diagnóstico"}
        </Button>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-2xl border border-border/50 bg-card/60 space-y-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Filter className="w-3.5 h-3.5" />
          <span className="uppercase tracking-wider">Filtrar imóveis</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 block">Bairro</label>
            <select
              value={neighborhoodFilter}
              onChange={(e) => setNeighborhoodFilter(e.target.value)}
              className="w-full h-10 rounded-lg bg-background border border-border/50 text-foreground text-sm px-3 focus:border-primary/40 focus:outline-none"
            >
              <option value="all">Todos os bairros</option>
              {neighborhoodOptions.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 block">Tipo</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full h-10 rounded-lg bg-background border border-border/50 text-foreground text-sm px-3 focus:border-primary/40 focus:outline-none"
            >
              <option value="all">Todos os tipos</option>
              {typeOptions.map(t => <option key={t} value={t}>{PROPERTY_TYPE_LABELS[t] || t}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 block">
              Imóvel ({filteredProperties.length})
            </label>
            <select
              value={selectedPropertyId || ""}
              onChange={(e) => setSelectedPropertyId(e.target.value)}
              className="w-full h-10 rounded-lg bg-background border border-border/50 text-foreground text-sm px-3 focus:border-primary/40 focus:outline-none"
            >
              {filteredProperties.map(p => (
                <option key={p.id} value={p.id}>{p.title} — {p.neighborhood}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {!property ? (
        <div className="text-center py-12 border border-dashed border-border rounded-2xl">
          <p className="text-sm text-muted-foreground">Nenhum imóvel encontrado com os filtros atuais.</p>
        </div>
      ) : !wsi ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl">
          <Stethoscope className="w-16 h-16 mx-auto text-muted-foreground/30 mb-4" />
          <h3 className="font-display text-lg font-semibold text-foreground mb-2">Diagnóstico não realizado</h3>
          <p className="text-sm text-muted-foreground mb-6">Clique em "Gerar diagnóstico" para uma análise clínica do imóvel.</p>
        </div>
      ) : (
        <>
          {/* Clinical Diagnosis Card */}
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            className="p-6 rounded-2xl border border-border/50 bg-card">
            <div className="flex flex-col md:flex-row gap-6 items-center md:items-start">
              {/* Score circle */}
              <div className="relative w-32 h-32 shrink-0">
                <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r="52" fill="none" stroke="hsl(var(--border))" strokeWidth="8" />
                  <circle cx="60" cy="60" r="52" fill="none"
                    stroke={wsi.overall_score >= 80 ? "#10b981" : wsi.overall_score >= 60 ? "#f59e0b" : "#ef4444"}
                    strokeWidth="8"
                    strokeDasharray={`${(wsi.overall_score / 100) * 327} 327`}
                    strokeLinecap="round"
                    className="transition-all duration-1000"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`font-display text-3xl font-bold ${getScoreColor(wsi.overall_score)}`}>{wsi.overall_score}</span>
                  <span className="text-xs text-muted-foreground">/100</span>
                </div>
              </div>
              <div className="flex-1 text-center md:text-left">
                <div className="flex items-center gap-2 justify-center md:justify-start mb-2">
                  <Stethoscope className="w-4 h-4 text-primary" />
                  <span className="text-[10px] uppercase tracking-widest text-muted-foreground">Diagnóstico clínico</span>
                </div>
                <h3 className={`font-display text-xl font-semibold mb-1 ${getScoreColor(wsi.overall_score)}`}>
                  {getDiagnosis(wsi.overall_score).title}
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed mb-3">
                  {getDiagnosis(wsi.overall_score).body}
                </p>
                <div className="flex flex-wrap gap-2 justify-center md:justify-start">
                  {(wsi.details as any)?.classification && (
                    <Badge variant="outline" className={`text-[10px] ${CLASSIFICATION_STYLE[(wsi.details as any).classification] || ""}`}>
                      {(wsi.details as any).classification}
                      {(wsi.details as any)?.weights_profile ? ` · ${(wsi.details as any).weights_profile}` : ""}
                    </Badge>
                  )}
                  <Badge variant="outline" className="text-[10px]">{getScoreLabel(wsi.overall_score)}</Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {docsCount.uploaded}/{docsCount.total} documentos
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">{photosCount} fotos</Badge>
                  <Badge variant="outline" className="text-[10px]">
                    Atualizado {new Date(wsi.calculated_at).toLocaleDateString("pt-BR")}
                  </Badge>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Laudo executivo + indicadores MFI v7.1 (quando disponível) */}
          {(wsi.details as any)?.version === "7.1" && (
            <>
              {(wsi.details as any)?.laudo && (
                <div className="p-5 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.04] to-transparent">
                  <div className="flex items-center gap-2 mb-2">
                    <Award className="w-4 h-4 text-primary" />
                    <h3 className="font-display text-base font-semibold text-foreground">Laudo executivo</h3>
                  </div>
                  <p className="text-sm text-foreground/90 leading-relaxed whitespace-pre-line">{(wsi.details as any).laudo}</p>
                  {Array.isArray((wsi.details as any)?.sources) && (wsi.details as any).sources.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(wsi.details as any).sources.slice(0, 8).map((src: string, i: number) => (
                        <a key={i} href={src} target="_blank" rel="noopener noreferrer"
                          className="text-[10px] px-2 py-0.5 rounded-none bg-secondary text-muted-foreground hover:text-primary truncate max-w-[180px]">
                          {(() => { try { return new URL(src).hostname.replace("www.", ""); } catch { return "fonte"; } })()}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <h3 className="font-display text-base font-semibold text-foreground mb-3">Indicadores técnicos (MFI v7.1)</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {WSI_V71_INDICATORS.map((ind, i) => {
                    const node = (wsi.details as any)?.indicators?.[ind.key];
                    if (!node || typeof node.score !== "number") return null;
                    const score = Math.round(node.score);
                    const weight = (wsi.details as any)?.used_weights?.[ind.key];
                    return (
                      <motion.div key={ind.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                        className="p-4 rounded-xl border border-border/50 bg-card">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="text-sm font-medium text-foreground">{ind.label}</h4>
                              {typeof weight === "number" && weight > 0 && (
                                <span className="text-[9px] text-muted-foreground">peso {Math.round(weight * 100)}%</span>
                              )}
                            </div>
                            {node.status && <p className="text-[10px] text-muted-foreground">{node.status}</p>}
                          </div>
                          <span className={`font-display text-lg font-semibold ${getScoreColor(score)}`}>{score}</span>
                        </div>
                        <div className="w-full bg-secondary rounded-none h-1.5 mb-2">
                          <div className={`h-1.5 rounded-full transition-all duration-700 ${getScoreBg(score)}`} style={{ width: `${score}%` }} />
                        </div>
                        {node.description && <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-3">{node.description}</p>}
                      </motion.div>
                    );
                  })}
                </div>
                {/* Indicadores de contexto (fora da fórmula) */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
                  {(() => {
                    const ind = (wsi.details as any)?.indicators ?? {};
                    const chips: { label: string; value: string }[] = [];
                    if (typeof ind?.idh?.value === "number") chips.push({ label: "IDH", value: `${ind.idh.value} · ${ind.idh.status ?? ""}` });
                    if (ind?.perfil_socioeconomico?.classe) chips.push({ label: "Perfil", value: `Classe ${ind.perfil_socioeconomico.classe}` });
                    if (typeof ind?.rental_yield?.yield_pct === "number") chips.push({ label: "Rental Yield", value: `${ind.rental_yield.yield_pct}% a.a.` });
                    return chips.map((c, i) => (
                      <div key={i} className="p-2.5 rounded-lg border border-border/40 bg-card/60">
                        <p className="text-[9px] uppercase tracking-wider text-muted-foreground">{c.label}</p>
                        <p className="text-xs text-foreground truncate">{c.value}</p>
                      </div>
                    ));
                  })()}
                </div>
              </div>
            </>
          )}

          {/* Category Breakdown (legado — só quando não há laudo v7.1) */}
          {(wsi.details as any)?.version !== "7.1" && (
          <div>
            <h3 className="font-display text-base font-semibold text-foreground mb-3">Pontuação por categoria</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {scoreCategories.map((cat, i) => {
                const score = (wsi as any)[cat.key] || 0;
                const Icon = cat.icon;
                return (
                  <motion.div key={cat.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                    className="p-4 rounded-xl border border-border/50 bg-card">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center">
                        <Icon className="w-4 h-4 text-foreground" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-medium text-foreground">{cat.label}</h4>
                          <span className="text-[9px] text-muted-foreground">peso {cat.weight}%</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground">{cat.description}</p>
                      </div>
                      <span className={`font-display text-lg font-semibold ${getScoreColor(score)}`}>{score}</span>
                    </div>
                    <div className="w-full bg-secondary rounded-none h-1.5">
                      <div className={`h-1.5 rounded-full transition-all duration-700 ${getScoreBg(score)}`} style={{ width: `${score}%` }} />
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
          )}

          {/* Plano de ação clínico */}
          {recommendations.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Stethoscope className="w-4 h-4 text-primary" />
                <h3 className="font-display text-base font-semibold text-foreground">Plano de ação para elevar o score</h3>
              </div>
              <div className="space-y-2">
                {recommendations.map((r, i) => {
                  const tone = r.priority === "alta"
                    ? "border-red-500/30 bg-red-500/5"
                    : r.priority === "média"
                      ? "border-amber-500/30 bg-amber-500/5"
                      : "border-border/50 bg-card";
                  const dot = r.priority === "alta" ? "bg-red-500" : r.priority === "média" ? "bg-amber-500" : "bg-emerald-500";
                  return (
                    <motion.div key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                      className={`p-4 rounded-xl border ${tone} flex items-start gap-3`}>
                      <span className={`mt-1.5 w-2 h-2 rounded-full ${dot} shrink-0`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="text-xs font-semibold text-foreground">{r.category}</span>
                          <span className="text-[9px] uppercase tracking-wider text-muted-foreground px-1.5 py-0.5 rounded bg-secondary">
                            Prioridade {r.priority}
                          </span>
                        </div>
                        <p className="text-sm text-foreground/90">{r.action}</p>
                        <p className="text-[11px] text-emerald-600 mt-1">↗ Ganho estimado: {r.gain}</p>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick doc upload — para destravar score e selo verificado */}
          <div className="p-5 rounded-2xl border border-border/50 bg-card">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <h3 className="font-display text-base font-semibold text-foreground">Anexar documentos</h3>
              </div>
              {!hasVerifiedSeal && (
                <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                  <AlertCircle className="w-3 h-3" /> Anexe 2+ docs para o selo Verificado
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mb-4">
              Cada documento anexado aumenta o score de Documentação e libera o selo de imóvel verificado para os compradores.
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {REQUIRED_DOC_TYPES.map(d => (
                <label key={d.type} className={`cursor-pointer p-3 rounded-lg border border-border/40 hover:border-primary/40 hover:bg-primary/5 transition-all flex flex-col items-center gap-1.5 text-center ${uploadingDocType === d.type ? "opacity-60" : ""}`}>
                  <input
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png"
                    disabled={uploadingDocType === d.type}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleQuickUpload(d.type, d.label, file);
                    }}
                  />
                  <Upload className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-[11px] text-foreground">{d.label}</span>
                  {uploadingDocType === d.type && <span className="text-[9px] text-primary">Enviando...</span>}
                </label>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default DashboardWSI;
