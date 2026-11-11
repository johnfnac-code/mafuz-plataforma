// Pool de captação — imóveis anunciados por proprietários particulares que
// ainda não têm corretor captador. O corretor aprovado reivindica a captação e
// passa a ocupar a posição 0 da vitrine daquele imóvel, sem gastar crédito.
//
// Diferente do Match de Imóveis: lá o corretor COMPRA uma vaga (3..5) num
// imóvel que já tem captador; aqui ele assume a captação de um imóvel órfão.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, MapPin, Bed, Bath, Maximize, ArrowRight, RefreshCw, Handshake, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { fetchCapturePool, claimPropertyCapture, type CapturePoolItem } from "@/lib/dbCapture";
import { fetchMyBrokerApproval } from "@/lib/dbCredits";

const PAGE_SIZE = 24;

const formatBRL = (n: number) =>
  (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

const propertyTypeLabels: Record<string, string> = {
  house: "Casa",
  apartment: "Apartamento",
  penthouse: "Cobertura",
  land: "Terreno",
  commercial: "Comercial",
  rural: "Rural",
};

/** Quanto tempo o imóvel está no pool — o que está parado há mais tempo é a oportunidade. */
const daysListed = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

const BrokerCapturePool = ({ onCountChange }: { onCountChange?: (n: number) => void }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = useState<CapturePoolItem[]>([]);
  const [total, setTotal] = useState(0);
  const [approval, setApproval] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Por ref: o pai passa um callback inline, e tê-lo nas deps de `load`
  // remontaria a busca a cada render dele.
  const notifyCount = useRef(onCountChange);
  notifyCount.current = onCountChange;

  const load = useCallback(async () => {
    setLoading(true);
    const [{ items, total }, appr] = await Promise.all([
      fetchCapturePool(PAGE_SIZE),
      user ? fetchMyBrokerApproval(user.id) : Promise.resolve(null),
    ]);
    setItems(items);
    setTotal(total);
    setApproval(appr);
    notifyCount.current?.(total);
    setLoading(false);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const claim = async (item: CapturePoolItem) => {
    setBusyId(item.id);
    const res = await claimPropertyCapture(item.id);
    setBusyId(null);
    if (!res.ok) {
      toast({ title: "Não foi possível captar", description: res.error, variant: "destructive" });
      // "ja_captado" quer dizer que a lista está velha — recarrega para não
      // deixar o corretor batendo num imóvel que já saiu do pool.
      load();
      return;
    }
    toast({
      title: "Imóvel captado!",
      description: `Você é o corretor captador de "${item.title}" e já aparece na vitrine dele.`,
    });
    setItems(prev => prev.filter(p => p.id !== item.id));
    setTotal(prev => {
      const next = Math.max(0, prev - 1);
      notifyCount.current?.(next);
      return next;
    });
  };

  const isApproved = approval === "approved";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-xl text-foreground flex items-center gap-2">
            <Handshake className="w-5 h-5 text-primary" /> Captar Imóvel
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-xl">
            Imóveis anunciados direto pelo proprietário e ainda sem corretor. Ao captar, você vira o
            corretor responsável e assume a posição de captador na vitrine — sem gastar crédito.
          </p>
        </div>
        <Button variant="outline" size="sm" className="rounded-xl gap-2" onClick={load} disabled={loading}>
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </Button>
      </div>

      {!isApproved && !loading && (
        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 text-sm text-muted-foreground">
          Seu cadastro de corretor ainda não foi aprovado. Você pode ver o pool, mas a captação
          libera depois da aprovação.
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center">
          <Store className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            Nenhum imóvel disponível para captação agora. Volte depois — o pool muda conforme
            proprietários anunciam.
          </p>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {total} imóvel(is) sem corretor{total > items.length ? ` · mostrando os ${items.length} mais recentes` : ""}
          </p>
          <div className="grid gap-4">
            {items.map(p => {
              const days = daysListed(p.created_at);
              return (
                <div key={p.id} className="rounded-2xl border border-border/50 bg-card p-5">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="min-w-0">
                      <h3 className="font-medium text-foreground truncate">{p.title}</h3>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3" /> {p.neighborhood}, {p.city} · {formatBRL(p.price)}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] shrink-0 bg-primary/10 text-primary border-primary/20">
                      {days === 0 ? "novo hoje" : `há ${days} dia${days > 1 ? "s" : ""}`}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground mb-4">
                    {p.bedrooms != null && <span className="flex items-center gap-1"><Bed className="w-3 h-3" /> {p.bedrooms}</span>}
                    {p.bathrooms != null && <span className="flex items-center gap-1"><Bath className="w-3 h-3" /> {p.bathrooms}</span>}
                    {p.area_total != null && <span className="flex items-center gap-1"><Maximize className="w-3 h-3" /> {p.area_total}m²</span>}
                    <span>{propertyTypeLabels[p.property_type] ?? p.property_type}</span>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <Link to={`/imovel/${p.id}`}>
                      <Button variant="ghost" size="sm" className="rounded-xl gap-1">Ver <ArrowRight className="w-3.5 h-3.5" /></Button>
                    </Link>
                    <Button
                      size="sm"
                      className="btn-premium rounded-xl gap-2"
                      disabled={busyId === p.id || !isApproved}
                      onClick={() => claim(p)}
                      title={isApproved ? "Assumir a captação deste imóvel" : "Disponível após aprovação do cadastro"}
                    >
                      {busyId === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Handshake className="w-4 h-4" />}
                      Captar
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default BrokerCapturePool;
