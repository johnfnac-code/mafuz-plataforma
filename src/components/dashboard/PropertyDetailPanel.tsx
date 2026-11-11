import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  X, MapPin, Bed, Bath, Car, Maximize, ExternalLink, Edit3, User as UserIcon,
  CheckCircle2, Clock, Key, Pause, DollarSign, Home, Camera, Loader2,
  ShieldCheck, XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useToast } from "@/hooks/use-toast";
import PropertyWSIPanel from "./PropertyWSIPanel";
import PropertyBrokerAssign, { type BrokerOption } from "./PropertyBrokerAssign";

export interface PropertyForPanel {
  id: string;
  title: string;
  neighborhood: string;
  city: string;
  price: number;
  bedrooms: number;
  suites: number;
  bathrooms: number;
  parking_spots: number;
  area_total: number;
  status: string;
  property_type: string;
  listing_type: string;
  address: string;
  user_id?: string;
  listing_broker_id?: string | null;
  published_at?: string | null;
}

interface PropertyImage {
  id: string;
  file_url: string;
  label: string | null;
  is_cover: boolean;
}

interface Props {
  property: PropertyForPanel;
  onClose: () => void;
  onStatusChange?: (propertyId: string, newStatus: string) => void;
  onEdit?: (property: PropertyForPanel) => void;
}

const statusMap: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive"; icon: React.ElementType }> = {
  draft: { label: "Rascunho", variant: "secondary", icon: Clock },
  analyzing: { label: "Em análise", variant: "outline", icon: Loader2 },
  pending_approval: { label: "Em aprovação", variant: "outline", icon: ShieldCheck },
  rejected: { label: "Rejeitado", variant: "destructive", icon: XCircle },
  published: { label: "Ativo", variant: "default", icon: CheckCircle2 },
  reserved: { label: "Reservado", variant: "outline", icon: Key },
  sold: { label: "Vendido", variant: "outline", icon: DollarSign },
  rented: { label: "Alugado", variant: "outline", icon: Home },
  paused: { label: "Pausado", variant: "destructive", icon: Pause },
};

/* Estados que o dono do imóvel altera sozinho. `analyzing`, `pending_approval` e
   `rejected` ficam de fora de propósito: são o veredito da curadoria, e quem os
   move é a análise do MFI ou o aprovador — nunca o anunciante. */
const STATUS_DO_DONO = ["draft", "published", "reserved", "sold", "rented", "paused"] as const;

/* Em curadoria o imóvel não é editável pelo dono nesse eixo: ele não escolhe
   entrar nem sair da fila. */
const EM_CURADORIA = new Set(["analyzing", "pending_approval", "rejected"]);

const listingTypeMap: Record<string, { label: string; className: string }> = {
  sale: { label: "Venda", className: "bg-amber-500/10 text-amber-700 border-amber-500/20" },
  rent: { label: "Aluguel", className: "bg-sky-500/10 text-sky-700 border-sky-500/20" },
  season: { label: "Temporada", className: "bg-violet-500/10 text-violet-700 border-violet-500/20" },
  launch: { label: "Lançamento", className: "bg-emerald-500/10 text-emerald-700 border-emerald-500/20" },
};

const formatPrice = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v);

const PropertyDetailPanel = ({ property, onClose, onStatusChange, onEdit }: Props) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [cover, setCover] = useState<string | null>(null);
  const [photoCount, setPhotoCount] = useState(0);
  // Duas pessoas diferentes que o painel misturava numa só linha: quem
  // ANUNCIOU (properties.user_id) e quem é o CORRETOR responsável
  // (properties.listing_broker_id). Para o proprietário que anuncia o próprio
  // imóvel os dois eram ele — e o painel o chamava de "corretor responsável".
  const [announcer, setAnnouncer] = useState<string | null>(null);
  const [broker, setBroker] = useState<{ name: string; creci: string | null } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      // O responsável sai de broker_vitrine_cards (view de corretor APROVADO)
      // e não de profiles: assim só vira "corretor responsável" quem de fato é
      // corretor na plataforma. listing_broker_id apontando para um
      // não-corretor — o dono que anunciou — lê como não atribuído, que é a
      // verdade.
      const [imagesRes, profileRes, brokerRes] = await Promise.all([
        supabase
          .from("property_images")
          .select("id, file_url, label, is_cover")
          .eq("property_id", property.id)
          .order("sort_order", { ascending: true }),
        property.user_id
          ? supabase.from("profiles").select("full_name").eq("user_id", property.user_id).maybeSingle()
          : Promise.resolve({ data: null }),
        property.listing_broker_id
          ? (supabase as unknown as SupabaseClient)
              .from("broker_vitrine_cards")
              .select("full_name, creci")
              .eq("user_id", property.listing_broker_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      if (cancelled) return;
      const imgs = (imagesRes.data as PropertyImage[]) || [];
      const coverImg = imgs.find(i => i.is_cover)?.file_url ?? imgs[0]?.file_url ?? null;
      setCover(coverImg);
      setPhotoCount(imgs.length);
      setAnnouncer((profileRes.data as { full_name?: string } | null)?.full_name ?? null);
      const b = brokerRes.data as { full_name?: string | null; creci?: string | null } | null;
      setBroker(b ? { name: b.full_name || "Corretor", creci: b.creci ?? null } : null);
      setLoading(false);
    };
    load();
    return () => { cancelled = true; };
  }, [property.id, property.user_id, property.listing_broker_id]);

  const StatusIcon = statusMap[property.status]?.icon || Clock;
  const emCuradoria = EM_CURADORIA.has(property.status);
  const jaFoiPublicado = Boolean(property.published_at) || property.status === "published";
  const code = property.id.slice(0, 8).toUpperCase();

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 25, stiffness: 200 }}
      className="fixed inset-y-0 right-0 w-full max-w-md bg-background border-l border-border shadow-2xl z-50 overflow-y-auto"
    >
      {/* Header */}
      <div className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border p-4 z-10">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
              Imóvel · #{code}
            </p>
            <h3 className="font-display text-base font-semibold text-foreground truncate">{property.title}</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-secondary/50 transition-colors shrink-0">
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Cover photo */}
        <div className="relative rounded-2xl overflow-hidden border border-border/40 aspect-[16/10] bg-secondary/30">
          {loading ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="w-5 h-5 text-muted-foreground animate-spin" />
            </div>
          ) : cover ? (
            <img src={cover} alt={property.title} className="w-full h-full object-cover" loading="lazy" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground/60">
              <Camera className="w-8 h-8 mb-2" />
              <span className="text-xs">Sem foto</span>
            </div>
          )}
          {photoCount > 0 && (
            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-medium">
              {photoCount} foto{photoCount > 1 ? "s" : ""}
            </span>
          )}
        </div>

        {/* Badges */}
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant={statusMap[property.status]?.variant || "secondary"} className="gap-1">
            <StatusIcon className="w-3 h-3" />
            {statusMap[property.status]?.label || property.status}
          </Badge>
          {property.listing_type && (
            <Badge variant="outline" className={listingTypeMap[property.listing_type]?.className}>
              {listingTypeMap[property.listing_type]?.label || property.listing_type}
            </Badge>
          )}
          {property.property_type && (
            <Badge variant="outline" className="text-[10px] capitalize">{property.property_type}</Badge>
          )}
        </div>

        {/* Price */}
        <div className="p-4 rounded-xl border border-border/40 bg-card">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Valor</p>
          <p className="font-display text-2xl font-bold text-foreground mt-0.5">{formatPrice(property.price)}</p>
        </div>

        {/* Location */}
        <div className="flex items-start gap-2 text-sm text-foreground/90">
          <MapPin className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-foreground">{property.neighborhood}, {property.city}</p>
            {property.address && property.address !== `${property.neighborhood}, ${property.city}` && (
              <p className="text-xs text-muted-foreground truncate">{property.address}</p>
            )}
          </div>
        </div>

        {/* Specs */}
        <div className="grid grid-cols-2 gap-2">
          {property.bedrooms > 0 && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-border/40 bg-card">
              <Bed className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-foreground">{property.bedrooms} quartos</span>
            </div>
          )}
          {property.bathrooms > 0 && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-border/40 bg-card">
              <Bath className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-foreground">{property.bathrooms} banheiros</span>
            </div>
          )}
          {property.parking_spots > 0 && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-border/40 bg-card">
              <Car className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-foreground">{property.parking_spots} vagas</span>
            </div>
          )}
          {property.area_total > 0 && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-border/40 bg-card">
              <Maximize className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-foreground">{property.area_total} m²</span>
            </div>
          )}
        </div>


        {/* Responsável + anunciante */}
        <div className="space-y-3">
          <div className="p-4 rounded-xl border border-border/40 bg-card space-y-3">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Corretor responsável</p>
              <div className="flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-muted-foreground shrink-0" />
                {loading ? (
                  <span className="text-sm text-muted-foreground/70">Carregando…</span>
                ) : broker ? (
                  <span className="text-sm text-foreground truncate">
                    {broker.name}{broker.creci ? ` · CRECI ${broker.creci}` : ""}
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground/70 italic">Nenhum corretor atribuído</span>
                )}
              </div>
            </div>
            {announcer && (
              <div className="pt-3 border-t border-border/30">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Anunciado por</p>
                <span className="text-sm text-foreground">{announcer}</span>
              </div>
            )}
          </div>

          {/* O caminho que faltava do lado do dono: escolher (e avisar) um
              corretor cadastrado, em vez de só esperar alguém captar no pool. */}
          <PropertyBrokerAssign
            propertyId={property.id}
            propertyTitle={property.title}
            onChange={(b: BrokerOption | null) =>
              setBroker(b ? { name: b.name, creci: b.creci } : null)}
          />
        </div>

        {/* Status quick change */}
        {onStatusChange && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Alterar status</p>
            {emCuradoria && (
              <p className="text-xs text-muted-foreground mb-2 leading-relaxed">
                Este imóvel está na curadoria. O status é definido pela análise —
                enquanto ela não termina, ele não pode ser publicado daqui.
              </p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {STATUS_DO_DONO.map((key) => {
                const val = statusMap[key];
                const Icon = val.icon;
                const isActive = property.status === key;
                /* Publicar é decisão da curadoria, não do dono. O que ele pode é
                   RE-publicar o que já esteve no ar (pausado, reservado, vendido
                   → ativo) — por isso a régua é published_at, não o status. */
                const bloqueado = key === "published" && !jaFoiPublicado;
                if (bloqueado && !isActive) return null;
                return (
                  <button
                    key={key}
                    disabled={emCuradoria}
                    onClick={() => {
                      if (isActive) return;
                      onStatusChange(property.id, key);
                      toast({ title: `Status: ${val.label}` });
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all border disabled:opacity-40 disabled:cursor-not-allowed ${
                      isActive
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-secondary/30 text-muted-foreground border-border/30 enabled:hover:border-primary/30 enabled:hover:text-foreground"
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {val.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="space-y-2">
          <Button
            onClick={() => navigate(`/imovel/${property.id}`)}
            className="w-full btn-premium rounded-xl gap-2"
          >
            <ExternalLink className="w-4 h-4" />
            Abrir página do imóvel
          </Button>
          {onEdit && (
            <Button
              onClick={() => onEdit(property)}
              variant="outline"
              className="w-full rounded-xl gap-2"
            >
              <Edit3 className="w-4 h-4" />
              Editar imóvel
            </Button>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default PropertyDetailPanel;
