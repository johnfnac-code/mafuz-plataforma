import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Heart, Calendar, MapPin, Sparkles, ChevronRight, Bed, Maximize, TrendingUp, Bath, Car, Eye, Layers, Clock } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Link } from "react-router-dom";
import { properties as mockProperties } from "@/data/properties";
import { fetchRegionRecommendations, type RegionRecommendation } from "@/lib/recommendations";
import { fetchUserTopProperties, fetchUserRegionAffinity, type RankedProperty, type GeoRank } from "@/lib/accessAudit";
import { fetchPropertiesByIds } from "@/lib/dbProperty";
import { preloadImages } from "@/lib/imagePreload";
import type { Property } from "@/data/properties";

interface BuyerProfile {
  interest: string;
  preferred_neighborhoods: string[];
  typology: string;
  min_bedrooms: number;
  price_range_min: number;
  price_range_max: number;
}

const BuyerDashboard = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [buyerProfile, setBuyerProfile] = useState<BuyerProfile | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  // Auditoria de acessos — visão individual
  const [regionRecs, setRegionRecs] = useState<RegionRecommendation[]>([]);
  // A edge function de recomendação não devolve imagem — só id, título, preço e
  // métricas. O card ficava com um selo de "99%" no lugar da foto, que é o
  // primeiro critério de quem procura imóvel. Hidratamos pelos ids, como a home
  // já faz em RecommendedProperties.
  const [recImages, setRecImages] = useState<Record<string, string>>({});
  const [regionSummary, setRegionSummary] = useState("");
  const [topViewed, setTopViewed] = useState<RankedProperty[]>([]);
  const [affinity, setAffinity] = useState<GeoRank[]>([]);

  useEffect(() => {
    if (!user) return;
    const fetch = async () => {
      const [bp, favs, appts] = await Promise.all([
        supabase.from("buyer_profiles").select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("favorites").select("property_id").eq("user_id", user.id),
        supabase.from("appointments").select("*").eq("buyer_id", user.id).order("scheduled_date", { ascending: false }).limit(5),
      ]);
      if (bp.data) setBuyerProfile(bp.data as BuyerProfile);
      setFavoriteIds((favs.data || []).map((f: any) => f.property_id));
      setVisits(appts.data || []);
    };
    // Recomendação por região + histórico do próprio usuário (best-effort).
    const fetchAudit = async () => {
      const [recs, top, aff] = await Promise.all([
        fetchRegionRecommendations({ limit: 4 }),
        fetchUserTopProperties(user.id, 5),
        fetchUserRegionAffinity(user.id, "region", 4),
      ]);
      setRegionRecs(recs.recommendations);
      setRegionSummary(recs.summary);
      setTopViewed(top);
      setAffinity(aff);

      // Busca as fotos dos recomendados E dos mais visitados numa chamada só.
      // Nenhuma das duas fontes devolve imagem (a de recomendação traz score, a
      // de auditoria traz contagem de acesso), e as duas listas costumam
      // repetir imóvel — hidratar junto evita buscar o mesmo id duas vezes.
      // Best-effort: falhando, o card cai no placeholder e continua clicável.
      const ids = [...new Set([
        ...recs.recommendations.map(r => r.property_id),
        ...top.map(t => t.property_id),
      ])];
      if (ids.length) {
        const full = await fetchPropertiesByIds(ids);
        const byId: Record<string, string> = {};
        full.forEach((prop: Property) => { if (prop.image) byId[prop.id] = prop.image; });
        setRecImages(byId);
        preloadImages(Object.values(byId));
      }
    };
    fetchAudit();
    fetch();
  }, [user]);

  // Fallback: simple matching from mock data
  const fallbackRecs = buyerProfile
    ? mockProperties
        .filter(p => {
          const matchType = !buyerProfile.typology || p.type.toLowerCase().includes(buyerProfile.typology);
          const matchBeds = p.bedrooms >= (buyerProfile.min_bedrooms || 0);
          const matchPrice = p.priceValue >= (buyerProfile.price_range_min || 0) && p.priceValue <= (buyerProfile.price_range_max || Infinity);
          const matchNeighborhood = !buyerProfile.preferred_neighborhoods?.length || buyerProfile.preferred_neighborhoods.some(n => p.location.toLowerCase().includes(n.toLowerCase()));
          return matchType || matchBeds || matchPrice || matchNeighborhood;
        })
        .slice(0, 4)
    : mockProperties.slice(0, 4);

  const favorites = mockProperties.filter(p => favoriteIds.includes(p.id));

  const formatPrice = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v);

  return (
    <div className="space-y-8">
      {/* A recomendação manual saiu daqui.
          Havia um card "Recomendações Inteligentes" com um botão "Gerar
          Recomendações" que o comprador tinha de apertar, e a lista "Top
          Matches IA" que ele produzia. Pedir que a pessoa peça a recomendação
          inverte o produto: a home já recomenda sozinha, a partir do perfil e
          do que ela navegou, sem clique e sem custo de chamada de IA por
          clique. O que sobra aqui é a recomendação automática por região. */}

      {/* Recomendação por região (auditoria de acessos, automática) */}
      {regionRecs.length > 0 && (
        <div>
          <h2 className="font-display text-lg font-semibold text-foreground mb-1 flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" /> Na sua região de interesse
          </h2>
          {regionSummary && <p className="text-xs text-muted-foreground mb-4">{regionSummary}</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {regionRecs.map((rec, i) => (
              <motion.div key={rec.property_id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Link to={`/imovel/${rec.property_id}`} className="group flex gap-3 p-3 rounded-2xl border border-border/40 bg-card/80 hover:border-primary/25 transition-all">
                  {/* Foto do imóvel com o match sobreposto. Antes o espaço da
                      imagem era ocupado só pelo selo de porcentagem — a lista
                      virava texto puro, e imóvel não se escolhe por texto. */}
                  <div className="relative w-24 h-20 rounded-xl overflow-hidden bg-secondary/40 flex-shrink-0">
                    {recImages[rec.property_id] ? (
                      <img
                        src={recImages[rec.property_id]}
                        alt={rec.property.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <MapPin className="w-4 h-4 text-muted-foreground/40" />
                      </div>
                    )}
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-background/85 backdrop-blur-sm text-[10px] font-display font-bold text-primary">
                      {rec.match_score}%
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{rec.property.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {rec.property.neighborhood}, {rec.property.city}
                    </p>
                    <div className="flex items-center gap-3 mt-1.5">
                      <span className="text-xs text-primary font-display font-semibold">{formatPrice(rec.property.price)}</span>
                      <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Bed className="w-3 h-3" />{rec.property.bedrooms}</span>
                      {rec.property.area_total > 0 && <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Maximize className="w-3 h-3" />{rec.property.area_total}m²</span>}
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Região de interesse (afinidade acumulada) */}
      {affinity.length > 0 && (
        <div className="p-5 rounded-2xl border border-border/40 bg-card/80">
          <h3 className="font-display text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-500" /> Suas regiões mais acessadas
          </h3>
          <div className="flex flex-wrap gap-2">
            {affinity.map((a) => (
              <Badge key={a.geo_key} variant="secondary" className="text-[11px] gap-1">
                {a.geo_label}
                <span className="text-muted-foreground/70">· {a.access_count}</span>
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Imóveis que você mais visitou */}
      {topViewed.length > 0 && (
        <div>
          <h2 className="font-display text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Eye className="w-4 h-4 text-primary" /> Imóveis que você mais visitou
          </h2>
          <div className="divide-y divide-border/30 rounded-2xl border border-border/40 bg-card/80 px-4">
            {topViewed.map((p, i) => (
              <Link key={p.property_id} to={`/imovel/${p.property_id}`} className="flex items-center gap-3 py-3 group">
                <span className="w-5 text-center font-display font-bold text-sm text-primary/80 tabular-nums">{i + 1}</span>
                {/* Foto: a lista era só texto, e ninguém reconhece o imóvel que
                    visitou pelo título ("CASA COM 4 SUITES..."). A imagem é o
                    que faz a pessoa lembrar qual era. */}
                <div className="relative w-16 h-12 rounded-lg overflow-hidden bg-secondary/40 flex-shrink-0">
                  {recImages[p.property_id] ? (
                    <img
                      src={recImages[p.property_id]}
                      alt={p.title}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <MapPin className="w-3.5 h-3.5 text-muted-foreground/40" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground truncate group-hover:text-primary transition-colors">{p.title}</p>
                  <p className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {p.neighborhood}{p.city ? `, ${p.city}` : ""}
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-semibold text-foreground tabular-nums flex items-center gap-1 justify-end">
                    <Eye className="w-3 h-3 text-muted-foreground" />{p.view_count}
                  </p>
                  {p.last_access_at && (
                    <p className="text-[10px] text-muted-foreground flex items-center gap-1 justify-end">
                      <Clock className="w-2.5 h-2.5" />{new Date(p.last_access_at).toLocaleDateString("pt-BR")}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Quick Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { icon: Heart, label: "Favoritos", value: favoriteIds.length, color: "text-red-500" },
          { icon: Calendar, label: "Visitas", value: visits.length, color: "text-blue-500" },
          { icon: MapPin, label: "Bairros", value: buyerProfile?.preferred_neighborhoods?.length || 0, color: "text-emerald-500" },
          { icon: TrendingUp, label: "Matches", value: regionRecs.length || fallbackRecs.length, color: "text-amber-500" },
        ].map(s => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            className="p-4 rounded-2xl border border-border/40 bg-card/80">
            <s.icon className={`w-5 h-5 ${s.color} mb-2`} />
            <p className="text-2xl font-display font-bold text-foreground">{s.value}</p>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{s.label}</p>
          </motion.div>
        ))}
      </div>

      {/* Complemento: entra quando a recomendação automática por região não
          trouxe nada (perfil novo, sem histórico de navegação ainda). */}
      {regionRecs.length === 0 && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-semibold text-foreground">Para Você</h2>
            <Link to="/buscar" className="text-xs text-primary hover:underline flex items-center gap-1">
              Ver todos <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {fallbackRecs.map((p, i) => (
              <motion.div key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Link to={`/imovel/${p.id}`} className="group flex gap-4 p-3 rounded-2xl border border-border/40 bg-card/80 hover:border-primary/20 transition-all">
                  <div className="w-24 h-20 rounded-xl overflow-hidden flex-shrink-0">
                    <img src={p.image} alt={p.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{p.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{p.location}</p>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-xs text-primary font-display font-semibold">{p.price}</span>
                      <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Bed className="w-3 h-3" />{p.bedrooms}</span>
                      <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Maximize className="w-3 h-3" />{p.area}m²</span>
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Favorites */}
      {favorites.length > 0 && (
        <div>
          <h2 className="font-display text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Heart className="w-4 h-4 text-red-500" /> Favoritos
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {favorites.map(p => (
              <Link key={p.id} to={`/imovel/${p.id}`} className="flex gap-4 p-3 rounded-2xl border border-border/40 bg-card/80 hover:border-primary/20 transition-all">
                <div className="w-20 h-16 rounded-xl overflow-hidden flex-shrink-0">
                  <img src={p.image} alt={p.title} className="w-full h-full object-cover" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{p.title}</p>
                  <p className="text-xs text-muted-foreground">{p.location}</p>
                  <p className="text-xs text-primary font-display font-semibold mt-1">{p.price}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Recent Visits */}
      {visits.length > 0 && (
        <div>
          <h2 className="font-display text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-500" /> Visitas Recentes
          </h2>
          <div className="space-y-2">
            {visits.map(v => (
              <div key={v.id} className="flex items-center justify-between p-4 rounded-2xl border border-border/40 bg-card/80">
                <div>
                  <p className="text-sm font-medium text-foreground">{v.buyer_name || "Visita"}</p>
                  <p className="text-xs text-muted-foreground">{new Date(v.scheduled_date).toLocaleDateString("pt-BR")} às {v.scheduled_time}</p>
                </div>
                <Badge variant={v.status === "confirmed" ? "default" : "secondary"} className="text-[10px]">
                  {v.status === "confirmed" ? "Confirmada" : v.status === "pending" ? "Pendente" : v.status}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* O card "Alertas de Novos Imóveis" saiu daqui.
          Ele anunciava "receba notificações quando novos imóveis compatíveis
          forem publicados" e exibia os bairros e a faixa de preço do perfil —
          mas não tinha controle nenhum: nada para ligar, desligar ou abrir.
          Era um aviso sobre um recurso que não existe, ocupando espaço no
          painel. Enquanto não houver assinatura de alerta de verdade (com
          preferência gravada e disparo), o lugar certo dele é lugar nenhum. */}
    </div>
  );
};

export default BuyerDashboard;
