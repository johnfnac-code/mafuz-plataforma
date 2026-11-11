import { useEffect, useState, useCallback } from "react";
import { motion } from "framer-motion";
import { UserRound, Phone, Mail, MapPin, Check, X, Search, FileText, Clock, Award, ScanFace, ShieldAlert, ExternalLink } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { specialtyLabel } from "@/lib/brokerSpecialties";

// approve_broker / reject_broker ainda não estão nos types gerados. Cast destipado.
const db = supabase as any;

interface BrokerRequest {
  user_id: string;
  creci: string;
  creci_uf: string | null;
  specialty: string | null;
  areas_of_operation: string[] | null;
  years_experience: string | null;
  work_type: string | null;
  linked_company_name: string | null;
  approval_status: string;
  rejection_reason: string | null;
  created_at: string;
  // vindo de profiles (merge client-side)
  full_name?: string;
  email?: string;
  phone?: string;
  avatar_url?: string | null;
}

/** Verificação automática do CRECI, vinda de admin_broker_verifications(). */
interface VerificationRow {
  user_id: string;
  status: string;
  ocr_status: string | null;
  ocr_reason: string | null;
  ocr_extracted: {
    holder_name?: string | null;
    creci_number?: string | null;
    creci_uf?: string | null;
    cpf?: string | null;
    is_creci?: boolean;
    has_photo?: boolean;
    notes?: string | null;
  } | null;
  ocr_confidence: number | null;
  declared_name: string | null;
  declared_creci: string | null;
  declared_creci_uf: string | null;
  doc_path: string | null;
  face_enrolled: boolean;
  enrollment_similarity: number | null;
  best_similarity: number | null;
  attempts: number;
  face_checks: number;
  rejection_reason: string | null;
  last_attempt_at: string | null;
  verified_at: string | null;
}

/** Espelha o MAX_ATTEMPTS da edge function verify-creci — mudou lá, mude aqui. */
const MAX_ATTEMPTS = 6;

const STATUS_LABEL: Record<string, string> = { pending: "Pendente", approved: "Aprovado", rejected: "Recusado" };
const STATUS_COLOR: Record<string, string> = {
  pending: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  approved: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  rejected: "bg-red-500/10 text-red-500 border-red-500/30",
};
// Rótulos vêm da lista canônica: a cópia local aqui só conhecia 4 das 8
// especialidades e mostrava o código cru ("land") para as demais.

const PendingBrokersManager = () => {
  const { user, roles } = useAuth();
  const isSuperAdmin = roles.includes("super_admin" as never);
  const { toast } = useToast();
  const [items, setItems] = useState<BrokerRequest[]>([]);
  const [verifications, setVerifications] = useState<Record<string, VerificationRow>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("pending");

  const fetchItems = useCallback(async () => {
    if (!user || !isSuperAdmin) { setLoading(false); return; }
    const { data: brokers } = await supabase
      .from("broker_profiles")
      .select("*")
      .order("created_at", { ascending: false });
    const rows = (brokers as BrokerRequest[]) || [];

    // Estado da verificação automática. Sem isto a fila não dizia por que o
    // corretor caiu na análise manual — a decisão saía no escuro.
    const { data: verifs } = await db.rpc("admin_broker_verifications");
    const verifMap: Record<string, VerificationRow> = {};
    ((verifs as VerificationRow[]) || []).forEach((v) => { verifMap[v.user_id] = v; });
    setVerifications(verifMap);

    // Nome/contato moram em profiles — merge por user_id (super admin lê ambos).
    const ids = rows.map((r) => r.user_id);
    let profMap: Record<string, { full_name: string; email: string; phone: string; avatar_url: string | null }> = {};
    if (ids.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("user_id, full_name, email, phone, avatar_url")
        .in("user_id", ids);
      (profs as { user_id: string; full_name: string; email: string; phone: string; avatar_url: string | null }[] || []).forEach((p) => {
        profMap[p.user_id] = { full_name: p.full_name, email: p.email, phone: p.phone, avatar_url: p.avatar_url };
      });
    }
    setItems(rows.map((r) => ({ ...r, ...profMap[r.user_id] })));
    setLoading(false);
  }, [user, isSuperAdmin]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  useEffect(() => {
    if (!user || !isSuperAdmin) return;
    const ch = supabase
      .channel(`broker_requests_${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "broker_profiles" }, () => fetchItems())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, isSuperAdmin, fetchItems]);

  const approve = async (item: BrokerRequest) => {
    const { error } = await db.rpc("approve_broker", { p_user_id: item.user_id });
    if (error) { toast({ title: "Erro ao aprovar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Corretor aprovado", description: `${item.full_name ?? "Corretor"} agora aparece na vitrine dos imóveis.` });
    fetchItems();
  };

  const reject = async (item: BrokerRequest) => {
    const reason = window.prompt(`Motivo da recusa de "${item.full_name ?? "corretor"}" (opcional):`) ?? null;
    const { error } = await db.rpc("reject_broker", { p_user_id: item.user_id, p_reason: reason });
    if (error) { toast({ title: "Erro ao recusar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Solicitação recusada" });
    fetchItems();
  };

  /**
   * Esgotou as tentativas automáticas e continua sem verificação — é este o
   * corretor a quem a verify-creci prometeu "análise manual da nossa equipe".
   */
  const needsManualReview = (v?: VerificationRow) =>
    !!v && v.status !== "verified" && v.attempts >= MAX_ATTEMPTS;

  /**
   * Abre o documento do CRECI numa aba nova. O bucket é privado, então vai por
   * URL assinada de curta validade — nunca link permanente. A selfie não tem
   * botão equivalente de propósito: a policy de storage não a libera para o
   * super admin (biometria é dado sensível).
   */
  const openDocument = async (path: string) => {
    const { data, error } = await supabase.storage
      .from("broker-verification").createSignedUrl(path, 120);
    if (error || !data) {
      toast({ title: "Não foi possível abrir o documento", description: error?.message, variant: "destructive" });
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const filtered = items.filter((i) => {
    if (statusFilter === "manual_review") {
      if (!needsManualReview(verifications[i.user_id])) return false;
    } else if (statusFilter !== "all" && i.approval_status !== statusFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return (
        (i.full_name || "").toLowerCase().includes(s) ||
        (i.creci || "").toLowerCase().includes(s) ||
        (i.email || "").toLowerCase().includes(s)
      );
    }
    return true;
  });

  if (!isSuperAdmin) {
    return <div className="p-12 text-center text-sm text-muted-foreground">Acesso restrito ao super admin.</div>;
  }

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total", value: items.length, accent: "text-foreground" },
          { label: "Pendentes", value: items.filter((i) => i.approval_status === "pending").length, accent: "text-amber-500" },
          { label: "Análise manual", value: items.filter((i) => needsManualReview(verifications[i.user_id])).length, accent: "text-orange-500" },
          { label: "Aprovados", value: items.filter((i) => i.approval_status === "approved").length, accent: "text-emerald-500" },
        ].map((k) => (
          <div key={k.label} className="p-4 rounded-2xl border border-border/40 bg-card/80 backdrop-blur-sm">
            <p className={`text-2xl font-display font-bold ${k.accent}`}>{k.value}</p>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, CRECI, e-mail" className="pl-10 h-10 rounded-xl" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-xl border border-input bg-background px-3 text-sm">
          <option value="all">Todos</option>
          {Object.entries(STATUS_LABEL).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
          <option value="manual_review">Aguardando análise manual</option>
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="p-12 text-center text-sm text-muted-foreground">Carregando…</div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-border/40 bg-card/60">
          <UserRound className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            {items.length === 0 ? "Nenhum corretor cadastrado ainda." : "Nenhum corretor com este filtro."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <motion.div
              key={item.user_id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-5 rounded-2xl border border-border/40 bg-card/80 backdrop-blur-sm space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display font-semibold text-foreground truncate">{item.full_name ?? "— sem nome —"}</h3>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_COLOR[item.approval_status] || ""}`}>
                      {STATUS_LABEL[item.approval_status] || item.approval_status}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground mt-1.5">
                    <span className="px-2 py-1 rounded-md bg-secondary/40">CRECI {item.creci}{item.creci_uf ? `/${item.creci_uf}` : ""}</span>
                    {item.specialty && <span className="px-2 py-1 rounded-md bg-secondary/40">{specialtyLabel(item.specialty)}</span>}
                    {item.years_experience && <span className="px-2 py-1 rounded-md bg-secondary/40 flex items-center gap-1"><Award className="w-3 h-3" />{item.years_experience} anos</span>}
                  </div>
                </div>
                <p className="text-[10px] text-muted-foreground flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" />
                  {new Date(item.created_at).toLocaleDateString("pt-BR")}
                </p>
              </div>

              {(item.areas_of_operation?.length || item.work_type) && (
                <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                  {(item.areas_of_operation ?? []).map((a) => (
                    <span key={a} className="px-2 py-1 rounded-md bg-secondary/30 flex items-center gap-1"><MapPin className="w-3 h-3" />{a}</span>
                  ))}
                  {item.work_type === "linked" && item.linked_company_name && (
                    <span className="px-2 py-1 rounded-md bg-secondary/30">Vinculado: {item.linked_company_name}</span>
                  )}
                </div>
              )}

              {/* Contato */}
              <div className="p-3 rounded-xl bg-secondary/30 border border-border/30">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  {item.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{item.phone}</span>}
                  {item.email && <span className="flex items-center gap-1"><Mail className="w-3 h-3" />{item.email}</span>}
                </div>
              </div>

              {/* Verificação automática — o que sustenta a decisão manual. */}
              {(() => {
                const v = verifications[item.user_id];
                if (!v) {
                  return (
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                      <ScanFace className="w-3 h-3 shrink-0" />
                      Nunca iniciou a verificação do CRECI.
                    </p>
                  );
                }

                const ocr = v.ocr_extracted;
                const manual = needsManualReview(v);
                const similarity = v.best_similarity ?? v.enrollment_similarity;

                return (
                  <div className={`p-3 rounded-xl border space-y-2 ${
                    v.status === "verified"
                      ? "border-emerald-500/30 bg-emerald-500/5"
                      : manual
                      ? "border-orange-500/30 bg-orange-500/5"
                      : "border-border/30 bg-secondary/20"
                  }`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-medium text-foreground flex items-center gap-1.5">
                        {v.status === "verified"
                          ? <><ScanFace className="w-3 h-3 text-emerald-500" /> Verificado automaticamente</>
                          : manual
                          ? <><ShieldAlert className="w-3 h-3 text-orange-500" /> Tentativas esgotadas — revisar</>
                          : <><ScanFace className="w-3 h-3" /> Verificação incompleta</>}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {v.attempts}/{MAX_ATTEMPTS} tentativas
                        {similarity !== null && ` · similaridade ${similarity}%`}
                      </span>
                    </div>

                    {/* Declarado x lido no documento: é aqui que a divergência
                        aparece, e é o que decide a aprovação. */}
                    {ocr && (
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
                        <span className="text-muted-foreground">Titular no documento</span>
                        <span className="text-foreground truncate" title={ocr.holder_name ?? ""}>
                          {ocr.holder_name || "—"}
                        </span>
                        <span className="text-muted-foreground">Nome declarado</span>
                        <span className="text-foreground truncate" title={v.declared_name ?? ""}>
                          {v.declared_name || "—"}
                        </span>
                        <span className="text-muted-foreground">CRECI no documento</span>
                        <span className="text-foreground">
                          {ocr.creci_number || "—"}{ocr.creci_uf ? `/${ocr.creci_uf}` : ""}
                        </span>
                        <span className="text-muted-foreground">CRECI declarado</span>
                        <span className="text-foreground">
                          {v.declared_creci || "—"}{v.declared_creci_uf ? `/${v.declared_creci_uf}` : ""}
                        </span>
                      </div>
                    )}

                    {(v.rejection_reason || v.ocr_reason) && (
                      <p className="text-[10px] text-orange-900/90 bg-orange-500/10 rounded-lg px-2 py-1.5">
                        <span className="font-medium">Última falha: </span>
                        {v.rejection_reason || v.ocr_reason}
                      </p>
                    )}

                    {v.doc_path && (
                      <Button
                        size="sm" variant="outline"
                        onClick={() => openDocument(v.doc_path!)}
                        className="h-7 rounded-lg gap-1.5 text-[10px]"
                      >
                        <ExternalLink className="w-3 h-3" /> Ver carteira do CRECI
                      </Button>
                    )}
                  </div>
                );
              })()}

              {item.approval_status === "rejected" && item.rejection_reason && (
                <p className="text-xs text-red-500/90 flex items-start gap-1">
                  <FileText className="w-3 h-3 mt-0.5 shrink-0" /> {item.rejection_reason}
                </p>
              )}

              {/* Ações */}
              {item.approval_status !== "approved" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" onClick={() => approve(item)} className="gap-1.5 rounded-xl text-emerald-500 border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10">
                    <Check className="w-3.5 h-3.5" /> Aprovar
                  </Button>
                  {item.approval_status === "pending" && (
                    <Button size="sm" variant="ghost" onClick={() => reject(item)} className="gap-1.5 rounded-xl text-red-500 hover:bg-red-500/10">
                      <X className="w-3.5 h-3.5" /> Recusar
                    </Button>
                  )}
                </div>
              )}
              {item.approval_status === "approved" && (
                <Button size="sm" variant="ghost" onClick={() => reject(item)} className="gap-1.5 rounded-xl text-muted-foreground hover:bg-red-500/10 hover:text-red-500">
                  <X className="w-3.5 h-3.5" /> Revogar aprovação
                </Button>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PendingBrokersManager;
