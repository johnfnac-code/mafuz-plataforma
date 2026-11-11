import { useEffect, useState, useCallback } from "react";
import { motion } from "framer-motion";
import { Building2, Phone, Mail, MapPin, Check, X, Search, Globe, FileText, Clock } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

// approve_agency / reject_agency ainda não estão nos types gerados (types.ts é
// UTF-16 e não deve ser editado à mão). Acessamos via cast.
const db = supabase as any;

interface AgencyRequest {
  id: string;
  user_id: string;
  company_name: string;
  cnpj: string | null;
  creci_j: string | null;
  creci_uf: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  website: string | null;
  approval_status: string;
  rejection_reason: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  approved: "Aprovada",
  rejected: "Recusada",
};

const STATUS_COLOR: Record<string, string> = {
  pending: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  approved: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  rejected: "bg-red-500/10 text-red-500 border-red-500/30",
};

const PendingAgenciesManager = () => {
  const { user, roles } = useAuth();
  const isSuperAdmin = roles.includes("super_admin" as never);
  const { toast } = useToast();
  const [items, setItems] = useState<AgencyRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("pending");

  const fetchItems = useCallback(async () => {
    if (!user || !isSuperAdmin) { setLoading(false); return; }
    const { data } = await supabase
      .from("agency_profiles")
      .select("*")
      .order("created_at", { ascending: false });
    setItems((data as AgencyRequest[]) || []);
    setLoading(false);
  }, [user, isSuperAdmin]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  useEffect(() => {
    if (!user || !isSuperAdmin) return;
    const ch = supabase
      .channel(`agency_requests_${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "agency_profiles" }, () => fetchItems())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, isSuperAdmin, fetchItems]);

  const approve = async (item: AgencyRequest) => {
    const { error } = await db.rpc("approve_agency", { p_user_id: item.user_id });
    if (error) { toast({ title: "Erro ao aprovar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Imobiliária aprovada", description: `${item.company_name} agora tem acesso de agência.` });
    fetchItems();
  };

  const reject = async (item: AgencyRequest) => {
    const reason = window.prompt(`Motivo da recusa de "${item.company_name}" (opcional):`) ?? null;
    const { error } = await db.rpc("reject_agency", { p_user_id: item.user_id, p_reason: reason });
    if (error) { toast({ title: "Erro ao recusar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Solicitação recusada" });
    fetchItems();
  };

  const filtered = items.filter(i => {
    if (statusFilter !== "all" && i.approval_status !== statusFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return (
        i.company_name.toLowerCase().includes(s) ||
        (i.cnpj || "").toLowerCase().includes(s) ||
        (i.creci_j || "").toLowerCase().includes(s) ||
        (i.city || "").toLowerCase().includes(s)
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
          { label: "Pendentes", value: items.filter(i => i.approval_status === "pending").length, accent: "text-amber-500" },
          { label: "Aprovadas", value: items.filter(i => i.approval_status === "approved").length, accent: "text-emerald-500" },
          { label: "Recusadas", value: items.filter(i => i.approval_status === "rejected").length, accent: "text-red-500" },
        ].map(k => (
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
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por nome, CNPJ, CRECI, cidade" className="pl-10 h-10 rounded-xl" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-10 rounded-xl border border-input bg-background px-3 text-sm">
          <option value="all">Todas</option>
          {Object.entries(STATUS_LABEL).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="p-12 text-center text-sm text-muted-foreground">Carregando…</div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-border/40 bg-card/60">
          <Building2 className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            {items.length === 0 ? "Nenhuma solicitação de imobiliária ainda." : "Nenhuma solicitação com este filtro."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map(item => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-5 rounded-2xl border border-border/40 bg-card/80 backdrop-blur-sm space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display font-semibold text-foreground truncate">{item.company_name}</h3>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_COLOR[item.approval_status] || ""}`}>
                      {STATUS_LABEL[item.approval_status] || item.approval_status}
                    </Badge>
                  </div>
                  {(item.city || item.address) && (
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {[item.address, item.city].filter(Boolean).join(" — ")}
                    </p>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" />
                  {new Date(item.created_at).toLocaleDateString("pt-BR")}
                </p>
              </div>

              {/* Dados cadastrais */}
              <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                {item.cnpj && <span className="px-2 py-1 rounded-md bg-secondary/40">CNPJ {item.cnpj}</span>}
                {item.creci_j && <span className="px-2 py-1 rounded-md bg-secondary/40">CRECI-J {item.creci_j}{item.creci_uf ? `/${item.creci_uf}` : ""}</span>}
              </div>

              {/* Contato */}
              <div className="p-3 rounded-xl bg-secondary/30 border border-border/30 space-y-1">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  {item.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{item.phone}</span>}
                  {item.website && <span className="flex items-center gap-1"><Globe className="w-3 h-3" />{item.website}</span>}
                </div>
              </div>

              {item.approval_status === "rejected" && item.rejection_reason && (
                <p className="text-xs text-red-500/90 flex items-start gap-1">
                  <FileText className="w-3 h-3 mt-0.5 shrink-0" /> {item.rejection_reason}
                </p>
              )}

              {/* Ações */}
              {item.approval_status === "pending" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" onClick={() => approve(item)} className="gap-1.5 rounded-xl text-emerald-500 border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10">
                    <Check className="w-3.5 h-3.5" /> Aprovar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => reject(item)} className="gap-1.5 rounded-xl text-red-500 hover:bg-red-500/10">
                    <X className="w-3.5 h-3.5" /> Recusar
                  </Button>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PendingAgenciesManager;
