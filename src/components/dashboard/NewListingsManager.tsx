import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { fetchCoverImagesByPropertyIds } from "@/lib/dbProperty";
import { dataHora } from "@/lib/origemLead";
import PendingListingsManager from "./PendingListingsManager";

/**
 * Novos imóveis: o que acabou de entrar no sistema, com data e hora da entrada.
 * Imóveis do Imoview entram pela sincronização; os anunciados pelo próprio site
 * ficam com borda âmbar e passam pela sub-aba Aprovações.
 */
type Linha = {
  id: string;
  title: string;
  neighborhood: string | null;
  city: string | null;
  price: number | null;
  listing_type: string | null;
  property_type: string | null;
  created_at: string;
  external_source: string | null;
  external_id: string | null;
  bedrooms: number | null;
  area_built: number | null;
};

const TIPO: Record<string, string> = { house: "Casa", apartment: "Apartamento", penthouse: "Cobertura", land: "Lote", commercial: "Comercial", rural: "Rural", condo: "Casa em condomínio" };
const brl = (v?: number | null) => (v ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v) : "Sob consulta");
const PERIODOS = [
  { id: "24h", label: "Últimas 24 h", horas: 24 },
  { id: "7d", label: "7 dias", horas: 24 * 7 },
  { id: "30d", label: "30 dias", horas: 24 * 30 },
];

function useNovos(horas: number) {
  return useQuery({
    queryKey: ["novos-imoveis", horas],
    queryFn: async () => {
      const desde = new Date(Date.now() - horas * 3600000).toISOString();
      const { data, error } = await supabase
        .from("properties")
        .select("id, title, neighborhood, city, price, listing_type, property_type, created_at, external_source, external_id, bedrooms, area_built")
        .eq("status", "published")
        .gte("created_at", desde)
        .order("created_at", { ascending: false })
        .limit(120);
      if (error) throw error;
      const linhas = (data || []) as Linha[];
      const capas = linhas.length ? await fetchCoverImagesByPropertyIds(linhas.map((l) => l.id)) : {};
      return { linhas, capas };
    },
    refetchInterval: 60000,
  });
}

function usePendentes() {
  return useQuery({
    queryKey: ["aprovacoes-pendentes"],
    queryFn: async () => {
      const { count } = await supabase.from("pending_listings").select("id", { count: "exact", head: true }).in("status", ["pending", "contacted"]);
      return count || 0;
    },
    refetchInterval: 60000,
  });
}

const NewListingsManager = ({ abaInicial = "publicados" }: { abaInicial?: "publicados" | "aprovacoes" }) => {
  const { user } = useAuth();
  const [aba, setAba] = useState<"publicados" | "aprovacoes">(abaInicial);
  useEffect(() => setAba(abaInicial), [abaInicial]);
  const [periodo, setPeriodo] = useState(PERIODOS[1]);
  const [origem, setOrigem] = useState<"todos" | "imoview" | "site">("todos");
  const novos = useNovos(periodo.horas);
  const pendentes = usePendentes();

  // Tempo real: um imóvel novo inserido na base atualiza a lista na hora.
  const refetch = novos.refetch;
  const ouvir = useCallback(() => {
    const ch = supabase
      .channel(`novos_imoveis_${user?.id || "x"}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "properties" }, () => refetch())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user?.id, refetch]);
  useEffect(() => ouvir(), [ouvir]);

  const linhas = useMemo(() => {
    const l = novos.data?.linhas || [];
    if (origem === "imoview") return l.filter((x) => x.external_source === "imoview");
    if (origem === "site") return l.filter((x) => x.external_source !== "imoview");
    return l;
  }, [novos.data, origem]);
  const nImoview = (novos.data?.linhas || []).filter((x) => x.external_source === "imoview").length;
  const nSite = (novos.data?.linhas || []).length - nImoview;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="font-display text-[22px] font-extralight uppercase tracking-[0.08em] text-foreground">Novos imóveis</h3>
          <p className="mt-1 text-sm text-muted-foreground">Imóveis que foram publicados recentemente.</p>
        </div>
        <div className="flex border border-border" role="tablist">
          {[
            { id: "publicados" as const, label: "Publicados", n: novos.data?.linhas.length },
            { id: "aprovacoes" as const, label: "Aprovações", n: pendentes.data },
          ].map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={aba === t.id}
              onClick={() => setAba(t.id)}
              className={`flex items-center gap-2 px-4 py-2.5 font-display text-[10px] uppercase tracking-[0.2em] transition-colors ${aba === t.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
            >
              {t.label}
              {t.n ? <span className={`min-w-5 px-1.5 text-center tabular-nums ${t.id === "aprovacoes" ? "bg-amber-400 text-black" : aba === t.id ? "bg-background/20" : "bg-secondary"}`}>{t.n}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {aba === "aprovacoes" ? (
        <div className="space-y-4">
          <p className="border-l-2 border-amber-400 pl-3 text-sm text-muted-foreground">
            Imóveis anunciados diretamente pelo site. Ficam marcados em âmbar até a aprovação do administrador.
          </p>
          <PendingListingsManager />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex border border-border">
              {PERIODOS.map((p) => (
                <button key={p.id} onClick={() => setPeriodo(p)} className={`px-3 py-2 text-xs transition-colors ${periodo.id === p.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              {[
                { id: "todos" as const, label: `Todos · ${nImoview + nSite}` },
                { id: "imoview" as const, label: `Imoview · ${nImoview}` },
                { id: "site" as const, label: `Site · ${nSite}` },
              ].map((o) => (
                <button key={o.id} onClick={() => setOrigem(o.id)} className={`border-b pb-0.5 transition-colors ${origem === o.id ? "border-foreground text-foreground" : "border-transparent hover:text-foreground"}`}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {novos.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-64 animate-pulse bg-secondary/50" />)}
            </div>
          ) : linhas.length === 0 ? (
            <div className="border border-dashed border-border py-16 text-center text-sm text-muted-foreground">Nenhum imóvel novo neste período.</div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {linhas.map((l) => {
                const doSite = l.external_source !== "imoview";
                const capa = novos.data?.capas[l.id];
                return (
                  <Link
                    key={l.id}
                    to={`/imovel/${l.id}`}
                    target="_blank"
                    className={`group block border bg-card transition-colors hover:border-foreground/40 ${doSite ? "border-amber-400/80 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]" : "border-border"}`}
                  >
                    <div className="relative aspect-[16/10] overflow-hidden bg-secondary">
                      {capa && <img src={capa} alt={l.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />}
                      <span className="absolute left-3 top-3 bg-background/95 px-2 py-1 font-display text-[9px] uppercase tracking-[0.2em] text-foreground">
                        {l.listing_type === "rent" ? "Locação" : "Venda"}
                      </span>
                      <span className={`absolute right-3 top-3 px-2 py-1 font-display text-[9px] uppercase tracking-[0.2em] ${doSite ? "bg-amber-400 text-black" : "bg-foreground text-background"}`}>
                        {doSite ? "Site" : "Imoview"}
                      </span>
                    </div>
                    <div className="space-y-2 p-4">
                      <p className="font-display text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                        {[l.neighborhood, l.city].filter(Boolean).join(" · ")}{l.external_id ? ` · Cód. ${l.external_id}` : ""}
                      </p>
                      <p className="line-clamp-2 text-sm text-foreground">{l.title}</p>
                      <div className="flex items-end justify-between gap-2 pt-1">
                        <span className="font-display text-base font-light tabular-nums">{brl(l.price)}</span>
                        <span className="text-[11px] text-muted-foreground">{[TIPO[l.property_type || ""] || l.property_type, l.bedrooms ? `${l.bedrooms} qts` : "", l.area_built ? `${Math.round(l.area_built)} m²` : ""].filter(Boolean).join(" · ")}</span>
                      </div>
                      <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
                        Entrou no sistema em <span className="text-foreground tabular-nums">{dataHora(l.created_at)}</span>
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default NewListingsManager;
