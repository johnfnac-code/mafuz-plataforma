import { useEffect, useState, useCallback } from "react";
import { motion } from "framer-motion";
import { Phone, Mail, MapPin, Check, X, Search, Home, Clock, MessageCircle, ExternalLink } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { BRAND_NAME } from "@/lib/brand";
import { dataHora } from "@/lib/origemLead";

interface PendingListing {
  id: string;
  owner_name: string;
  owner_email: string | null;
  owner_phone: string;
  purpose: string;
  property_type: string;
  title: string | null;
  address: string | null;
  city: string | null;
  neighborhood: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spots: number | null;
  area_total: number | null;
  price: number | null;
  description: string | null;
  status: string;
  contacted_at: string | null;
  notes: string | null;
  source: string | null;
  approved_property_id: string | null;
  agency_user_id: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  contacted: "Contatado",
  approved: "Aprovado",
  rejected: "Rejeitado",
};

const STATUS_COLOR: Record<string, string> = {
  pending: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  contacted: "bg-blue-500/10 text-blue-500 border-blue-500/30",
  approved: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  rejected: "bg-red-500/10 text-red-500 border-red-500/30",
};

const fmtPrice = (n: number | null) =>
  n ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : "—";

const PendingListingsManager = () => {
  const { user, roles } = useAuth();
  const { agencyId } = useAgencyId();
  const isSuperAdmin = roles.includes("super_admin" as never);
  const { toast } = useToast();
  const [items, setItems] = useState<PendingListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("pending");

  const fetchItems = useCallback(async () => {
    if (!user) return;
    // Super admin (MAFUZ) vê TODOS os pendentes de todas as agências — a RLS
    // já libera. Agência comum vê só os seus (filtramos pelo tenant resolvido).
    if (!isSuperAdmin && !agencyId) return;
    let query = supabase
      .from("pending_listings")
      .select("*")
      .order("created_at", { ascending: false });
    if (!isSuperAdmin) query = query.eq("agency_user_id", agencyId!);
    const { data } = await query;
    setItems((data as PendingListing[]) || []);
    setLoading(false);
  }, [user, isSuperAdmin, agencyId]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  useEffect(() => {
    if (!user) return;
    if (!isSuperAdmin && !agencyId) return;
    // Super admin escuta tudo; agência só os seus.
    const ch = supabase
      .channel(`pending_listings_${user.id}`)
      .on("postgres_changes",
        isSuperAdmin
          ? { event: "*", schema: "public", table: "pending_listings" }
          : { event: "*", schema: "public", table: "pending_listings", filter: `agency_user_id=eq.${agencyId}` },
        () => fetchItems()
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, isSuperAdmin, agencyId, fetchItems]);

  const approve = async (item: PendingListing) => {
    if (!user) return;

    // Aprovação roteada via RPC SECURITY DEFINER: valida que o chamador é super admin
    // ou a agência dona, cria/reaproveita a property e publica — mesmo que a property
    // pertença a outro usuário (corretor), o que a RLS de properties bloquearia.
    // NOTE: cast — approve_pending_listing/reject_pending_listing ainda não estão
    // no types.ts gerado. Rodar `supabase gen types` após aplicar as migrations.
    const { data: propertyId, error } = await (supabase as any).rpc("approve_pending_listing", {
      p_pending_id: item.id,
    });
    if (error || !propertyId) {
      toast({ title: "Erro ao aprovar", description: error?.message || "Falha ao publicar imóvel", variant: "destructive" });
      return;
    }

    // Recalcula MFI só para informar lacunas no toast (não bloqueia a publicação).
    // mode "score_only": NÃO reabre a decisão de publicação (o imóvel acabou de ser
    // publicado por approve_pending_listing) — senão despublicaria / duplicaria a fila.
    // Usa calculate-wsi-basic (heurística determinística) DE PROPÓSITO: precisamos do
    // overall_score/breakdown de forma SÍNCRONA no retorno para montar o toast de
    // lacunas. A calculate-wsi (v7.1) é assíncrona (202, sem score no retorno).
    // mode "preview": calcula e devolve SEM gravar — senão a heurística sobrescreveria
    // o laudo e os 16 indicadores da v7.1 que já estão em property_wsi_scores.
    let wsiScore: number | null = null;
    let wsiBreakdown: Record<string, number> | null = null;
    try {
      const { data: wsiResult } = await supabase.functions.invoke("calculate-wsi-basic", {
        body: { property_id: propertyId, mode: "preview" },
      });
      wsiScore = typeof wsiResult?.overall_score === "number" ? wsiResult.overall_score : null;
      wsiBreakdown = wsiResult?.breakdown ?? null;
    } catch {}

    const gaps: string[] = [];
    if (wsiBreakdown) {
      if ((wsiBreakdown.photos_score ?? 0) < 60) gaps.push("fotos");
      if ((wsiBreakdown.documentation_score ?? 0) < 60) gaps.push("documentação");
      if ((wsiBreakdown.structure_score ?? 0) < 80) gaps.push("ficha completa");
      if ((wsiBreakdown.amenities_score ?? 0) < 40) gaps.push("amenidades");
    }
    if (wsiScore !== null && wsiScore < 60 && gaps.length) {
      toast({
        title: "Imóvel publicado",
        description: `Recomende ao dono melhorar: ${gaps.join(", ")}.`,
      });
    } else {
      toast({
        title: "Imóvel publicado",
        description: "Já está visível no site.",
      });
    }
  };

  const reject = async (item: PendingListing) => {
    if (!user) return;
    const { error } = await (supabase as any).rpc("reject_pending_listing", {
      p_pending_id: item.id,
      p_reason: null,
    });
    if (error) {
      toast({ title: "Erro ao rejeitar", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Anúncio rejeitado" });
  };

  const markContacted = async (item: PendingListing) => {
    if (!user) return;
    await supabase.from("pending_listings").update({
      status: "contacted",
      contacted_at: new Date().toISOString(),
    }).eq("id", item.id);
  };

  const callOwner = (item: PendingListing) => {
    markContacted(item);
    window.location.href = `tel:${item.owner_phone.replace(/\D/g, "")}`;
  };

  const whatsappOwner = (item: PendingListing) => {
    markContacted(item);
    const msg = `Olá ${item.owner_name}! Aqui é da ${BRAND_NAME}. Recebemos o anúncio do seu imóvel${item.neighborhood ? ` em ${item.neighborhood}` : ""}. Podemos conversar sobre os próximos passos?`;
    const phone = item.owner_phone.replace(/\D/g, "");
    const formatted = phone.startsWith("55") ? phone : `55${phone}`;
    window.open(`https://wa.me/${formatted}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const filtered = items.filter(i => {
    if (statusFilter !== "all" && i.status !== statusFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return (
        i.owner_name.toLowerCase().includes(s) ||
        (i.owner_email || "").toLowerCase().includes(s) ||
        i.owner_phone.includes(s) ||
        (i.neighborhood || "").toLowerCase().includes(s) ||
        (i.address || "").toLowerCase().includes(s)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total recebidos", value: items.length, accent: "text-foreground" },
          { label: "Aguardando", value: items.filter(i => i.status === "pending").length, accent: "text-amber-500" },
          { label: "Contatados", value: items.filter(i => i.status === "contacted").length, accent: "text-blue-500" },
          { label: "Aprovados", value: items.filter(i => i.status === "approved").length, accent: "text-emerald-500" },
        ].map(k => (
          <div key={k.label} className="p-4 rounded-none border border-border/40 bg-card/80 backdrop-blur-sm">
            <p className={`font-display text-[28px] font-extralight leading-none tabular-nums ${k.accent}`}>{k.value}</p>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por nome, telefone, bairro" className="pl-10 h-10 rounded-none" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-10 rounded-none border border-input bg-background px-3 text-sm">
          <option value="all">Todos</option>
          {Object.entries(STATUS_LABEL).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="p-12 text-center text-sm text-muted-foreground">Carregando…</div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-none border border-border/40 bg-card/60">
          <Home className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            {items.length === 0 ? "Nenhum imóvel anunciado ainda. Quando alguém anunciar pelo site, aparecerá aqui." : "Nenhum anúncio com este filtro."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map(item => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`p-5 border bg-card space-y-4 ${item.status === "pending" || item.status === "contacted" ? "border-amber-400/80 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]" : "border-border"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display font-semibold text-foreground truncate">
                      {item.title || `${item.property_type} ${item.purpose === "rent" ? "para alugar" : "à venda"}`}
                    </h3>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_COLOR[item.status] || ""}`}>
                      {STATUS_LABEL[item.status] || item.status}
                    </Badge>
                    {isSuperAdmin && (
                      <Badge variant="outline" className="text-[10px] bg-secondary/40 text-muted-foreground border-border/40">
                        {item.agency_user_id ? "Via agência" : "Direto · Mafuz"}
                      </Badge>
                    )}
                  </div>
                  {(item.neighborhood || item.city) && (
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {[item.neighborhood, item.city].filter(Boolean).join(" — ")}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-display font-semibold text-primary">{fmtPrice(item.price)}</p>
                  <p className="text-[10px] text-muted-foreground flex items-center gap-1 justify-end mt-1">
                    <Clock className="w-3 h-3" />
                    {dataHora(item.created_at)}
                  </p>
                </div>
              </div>

              {/* Specs */}
              <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                {item.bedrooms ? <span className="px-2 py-1 rounded-none bg-secondary/40">{item.bedrooms} quartos</span> : null}
                {item.bathrooms ? <span className="px-2 py-1 rounded-none bg-secondary/40">{item.bathrooms} banh.</span> : null}
                {item.parking_spots ? <span className="px-2 py-1 rounded-none bg-secondary/40">{item.parking_spots} vagas</span> : null}
                {item.area_total ? <span className="px-2 py-1 rounded-none bg-secondary/40">{item.area_total}m²</span> : null}
                <span className="px-2 py-1 rounded-none bg-primary/10 text-primary capitalize">{item.purpose === "rent" ? "Aluguel" : "Venda"}</span>
              </div>

              {/* Owner contact */}
              <div className="p-3 rounded-none bg-secondary/30 border border-border/30 space-y-1">
                <p className="text-xs font-medium text-foreground">{item.owner_name}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{item.owner_phone}</span>
                  {item.owner_email && <span className="flex items-center gap-1"><Mail className="w-3 h-3" />{item.owner_email}</span>}
                </div>
              </div>

              {item.description && (
                <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" onClick={() => callOwner(item)} className="gap-1.5 rounded-none">
                  <Phone className="w-3.5 h-3.5" /> Ligar
                </Button>
                <Button size="sm" variant="outline" onClick={() => whatsappOwner(item)} className="gap-1.5 rounded-none">
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                </Button>
                {item.status !== "approved" && (
                  <Button size="sm" variant="outline" onClick={() => approve(item)} className="gap-1.5 rounded-none text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/10">
                    <Check className="w-3.5 h-3.5" /> Aprovar
                  </Button>
                )}
                {item.status !== "rejected" && (
                  <Button size="sm" variant="ghost" onClick={() => reject(item)} className="gap-1.5 rounded-none text-red-500 hover:bg-red-500/10">
                    <X className="w-3.5 h-3.5" /> Rejeitar
                  </Button>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PendingListingsManager;
