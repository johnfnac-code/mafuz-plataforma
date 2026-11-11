// Curadoria das buscas ativas.
//
// Cada linha é um briefing que o cliente enviou pelo chat da IA. O worker já
// rodou a cascata de fontes e trouxe candidatos; aqui um humano aprova ou
// rejeita imóvel a imóvel antes de qualquer coisa sair para o cliente.
//
// A origem de cada candidato fica explícita porque a confiança varia muito entre
// as camadas: estoque próprio é dado verificado; resultado de busca web é pista
// que precisa ser conferida na fonte.
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  BedDouble, Bath, Maximize, Car, Check, X, ChevronDown, ChevronRight,
  ExternalLink, Loader2, RefreshCw, Search, Clock, AlertTriangle, Send,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { PROPERTY_TYPE_LABEL, formatBriefingPrice } from "@/lib/searchBriefing";
import {
  fetchSearchQueue, fetchSearchResults, markSearchDelivered, requeueSearch,
  reviewSearchResult, type ResultSource, type SearchRequest, type SearchResult,
} from "@/lib/dbPropertySearch";

const STATUS_LABEL: Record<string, string> = {
  queued: "Na fila",
  processing: "Buscando",
  pending_review: "Aguardando curadoria",
  delivered: "Entregue",
  failed: "Falhou",
  expired: "Prazo vencido",
};

const STATUS_COLOR: Record<string, string> = {
  queued: "bg-slate-500/10 text-slate-400 border-slate-500/30",
  processing: "bg-blue-500/10 text-blue-500 border-blue-500/30",
  pending_review: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  delivered: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  failed: "bg-red-500/10 text-red-500 border-red-500/30",
  expired: "bg-red-500/10 text-red-400 border-red-500/30",
};

// A ordem aqui é a da confiabilidade — e a UI diz isso em voz alta.
const SOURCE_META: Record<ResultSource, { label: string; hint: string; color: string }> = {
  internal: {
    label: "Estoque próprio",
    hint: "Ficha publicada no site. Dado verificado.",
    color: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  },
  knowledge_base: {
    label: "Base privada",
    hint: "Planilha interna. Confirmar disponibilidade.",
    color: "bg-sky-500/10 text-sky-500 border-sky-500/30",
  },
  imoview: {
    label: "Imoview",
    hint: "Estoque do parceiro, em tempo real.",
    color: "bg-violet-500/10 text-violet-400 border-violet-500/30",
  },
  web: {
    label: "Busca web",
    hint: "Encontrado por IA. Conferir preço e disponibilidade na origem antes de enviar.",
    color: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  },
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const remaining = (deadline: string): { text: string; late: boolean } => {
  const ms = new Date(deadline).getTime() - Date.now();
  if (ms <= 0) return { text: "prazo vencido", late: true };
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return { text: `${hours}h restantes`, late: hours < 4 };
  return { text: `${Math.max(1, Math.floor(ms / 60_000))}min restantes`, late: true };
};

/** Resumo legível do briefing — é o que o curador lê para julgar os candidatos. */
const briefingLine = (b: SearchRequest["briefing"]): string => {
  const range =
    b.priceMin && b.priceMax ? `${formatBriefingPrice(b.priceMin)}–${formatBriefingPrice(b.priceMax)}`
    : b.priceMax ? `até ${formatBriefingPrice(b.priceMax)}`
    : b.priceMin ? `a partir de ${formatBriefingPrice(b.priceMin)}`
    : "";
  return [
    b.propertyType ? PROPERTY_TYPE_LABEL[b.propertyType] ?? b.propertyType : null,
    b.transaction === "rent" ? "locação" : "compra",
    [b.neighborhood, b.city].filter(Boolean).join(" · ") || null,
    b.bedrooms ? `${b.bedrooms}q` : null,
    b.bathrooms ? `${b.bathrooms} banh.` : null,
    b.areaMin ? `${b.areaMin}m²+` : null,
    range || null,
  ].filter(Boolean).join(" · ");
};

const ResultCard = ({
  result, onReview,
}: { result: SearchResult; onReview: (id: string, s: "approved" | "rejected") => void }) => {
  const meta = SOURCE_META[result.source];
  const decided = result.review_status !== "pending";
  const specs = [
    result.bedrooms ? { icon: BedDouble, v: result.bedrooms } : null,
    result.bathrooms ? { icon: Bath, v: result.bathrooms } : null,
    result.area ? { icon: Maximize, v: `${result.area}m²` } : null,
    result.parking ? { icon: Car, v: result.parking } : null,
  ].filter(Boolean) as { icon: typeof BedDouble; v: string | number }[];

  return (
    <div
      className={`rounded-xl border p-3 transition-opacity ${
        result.review_status === "rejected"
          ? "border-border/20 opacity-40"
          : result.review_status === "approved" || result.review_status === "sent"
          ? "border-emerald-500/30 bg-emerald-500/5"
          : "border-border/30"
      }`}
    >
      <div className="flex items-start gap-3">
        {result.image_url ? (
          <img src={result.image_url} alt="" className="w-20 h-16 rounded-lg object-cover shrink-0" />
        ) : (
          <div className="w-20 h-16 rounded-lg bg-muted/30 flex items-center justify-center shrink-0 text-muted-foreground/50">
            <Search className="w-4 h-4" />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium text-foreground line-clamp-2 leading-tight">{result.title}</p>
            {result.match_score !== null && (
              <span className="text-sm font-bold tabular-nums text-primary shrink-0">{result.match_score}%</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <Badge variant="outline" className={`text-[9px] ${meta.color}`} title={meta.hint}>
              {meta.label}
            </Badge>
            {result.price && (
              <span className="text-xs font-semibold text-primary">{formatBriefingPrice(result.price)}</span>
            )}
            {[result.neighborhood, result.city].filter(Boolean).length > 0 && (
              <span className="text-[10px] text-muted-foreground">
                {[result.neighborhood, result.city].filter(Boolean).join(" · ")}
              </span>
            )}
          </div>

          {specs.length > 0 && (
            <div className="flex items-center gap-3 mt-1.5 text-[10px] text-muted-foreground">
              {specs.map((s, i) => (
                <span key={i} className="flex items-center gap-1"><s.icon className="w-3 h-3" />{s.v}</span>
              ))}
            </div>
          )}

          {result.rationale && (
            <p className="text-[10px] text-muted-foreground/80 mt-1.5 line-clamp-2">{result.rationale}</p>
          )}

          <div className="flex items-center gap-2 mt-2.5">
            {result.external_url && (
              <a
                href={result.external_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
              >
                Conferir na origem <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
            {result.property_id && (
              <a
                href={`/imovel/${result.property_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
              >
                Ver ficha <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
            <div className="flex-1" />
            {decided ? (
              <span className="text-[10px] text-muted-foreground">
                {result.review_status === "rejected" ? "Rejeitado"
                  : result.review_status === "sent" ? "Enviado" : "Aprovado"}
              </span>
            ) : (
              <>
                <button
                  onClick={() => onReview(result.id, "rejected")}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border/40 text-[10px] text-muted-foreground hover:border-red-500/40 hover:text-red-500 transition-colors"
                >
                  <X className="w-3 h-3" /> Rejeitar
                </button>
                <button
                  onClick={() => onReview(result.id, "approved")}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[10px] text-emerald-500 hover:bg-emerald-500/20 transition-colors"
                >
                  <Check className="w-3 h-3" /> Aprovar
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const PropertySearchQueue = () => {
  const { toast } = useToast();
  const [requests, setRequests] = useState<SearchRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, SearchResult[]>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setRequests(await fetchSearchQueue());
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggle = async (id: string) => {
    if (expanded === id) { setExpanded(null); return; }
    setExpanded(id);
    if (!results[id]) {
      const rows = await fetchSearchResults(id);
      setResults((r) => ({ ...r, [id]: rows }));
    }
  };

  const review = async (requestId: string, resultId: string, status: "approved" | "rejected") => {
    const ok = await reviewSearchResult(resultId, status);
    if (!ok) { toast({ title: "Não foi possível salvar", variant: "destructive" }); return; }
    setResults((r) => ({
      ...r,
      [requestId]: (r[requestId] ?? []).map((x) =>
        x.id === resultId ? { ...x, review_status: status } : x),
    }));
    setRequests((rs) => rs.map((r) => r.id === requestId
      ? {
          ...r,
          results_pending: Math.max(0, r.results_pending - 1),
          results_approved: status === "approved" ? r.results_approved + 1 : r.results_approved,
        }
      : r));
  };

  const deliver = async (requestId: string) => {
    setBusy(requestId);
    const ok = await markSearchDelivered(requestId);
    setBusy(null);
    if (!ok) { toast({ title: "Não foi possível concluir", variant: "destructive" }); return; }
    toast({
      title: "Busca concluída",
      description: "Os aprovados estão marcados como enviados. O disparo ao cliente ainda é manual.",
    });
    load();
  };

  const requeue = async (requestId: string) => {
    setBusy(requestId);
    const ok = await requeueSearch(requestId);
    setBusy(null);
    if (ok) {
      toast({ title: "Recolocada na fila", description: "O worker roda a cada 10 minutos." });
      setResults((r) => ({ ...r, [requestId]: [] }));
      load();
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Carregando fila...
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <div className="text-center py-16">
        <Search className="w-10 h-10 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-display text-lg text-foreground mb-1">Nenhuma busca ativa</h3>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Quando um cliente enviar o briefing pelo chat da IA, a busca aparece aqui — já com os
          candidatos que o robô encontrou, prontos para curadoria.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl text-foreground">Buscas ativas</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Briefings do chat da IA. Aprove os imóveis antes de enviar ao cliente.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-2 rounded-xl">
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </Button>
      </div>

      {requests.map((r) => {
        const isOpen = expanded === r.id;
        const time = remaining(r.deadline_at);
        const rows = results[r.id] ?? [];
        return (
          <motion.div
            key={r.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-border/30 bg-card/50 overflow-hidden"
          >
            <button
              onClick={() => toggle(r.id)}
              className="w-full flex items-start gap-3 p-4 text-left hover:bg-muted/20 transition-colors"
            >
              {isOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                      : <ChevronRight className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{r.contact_name}</span>
                  <Badge variant="outline" className={`text-[9px] ${STATUS_COLOR[r.status]}`}>
                    {STATUS_LABEL[r.status] ?? r.status}
                  </Badge>
                  {r.status !== "delivered" && (
                    <span className={`text-[10px] flex items-center gap-1 ${time.late ? "text-red-400" : "text-muted-foreground"}`}>
                      <Clock className="w-2.5 h-2.5" /> {time.text}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-1 truncate">{briefingLine(r.briefing)}</p>
                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] text-muted-foreground/70">
                  <span>{r.contact_phone}</span>
                  <span>·</span>
                  <span>{fmtDate(r.created_at)}</span>
                  {r.results_total > 0 && (
                    <>
                      <span>·</span>
                      <span className="text-foreground">{r.results_total} candidatos</span>
                      {r.results_pending > 0 && (
                        <span className="text-amber-500">{r.results_pending} a revisar</span>
                      )}
                      {r.results_approved > 0 && (
                        <span className="text-emerald-500">{r.results_approved} aprovados</span>
                      )}
                    </>
                  )}
                </div>
                {r.last_error && (
                  <p className="text-[10px] text-amber-500/80 mt-1.5 flex items-center gap-1">
                    <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> {r.last_error}
                  </p>
                )}
              </div>
              {r.best_match !== null && (
                <span className="text-sm font-bold tabular-nums text-primary shrink-0">{r.best_match}%</span>
              )}
            </button>

            {isOpen && (
              <div className="px-4 pb-4 space-y-2 border-t border-border/20 pt-3">
                {r.briefing.amenities && r.briefing.amenities.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-2">
                    {r.briefing.amenities.map((a) => (
                      <span key={a} className="px-2 py-0.5 rounded-none bg-muted/40 text-[10px] text-muted-foreground">{a}</span>
                    ))}
                  </div>
                )}
                {r.briefing.notes && (
                  <p className="text-[11px] text-muted-foreground italic mb-2">“{r.briefing.notes}”</p>
                )}

                {rows.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">
                    {r.status === "queued" || r.status === "processing"
                      ? "O robô ainda não rodou esta busca."
                      : "Nenhum candidato encontrado nas fontes disponíveis."}
                  </p>
                ) : (
                  rows.map((res) => (
                    <ResultCard key={res.id} result={res} onReview={(id, s) => review(r.id, id, s)} />
                  ))
                )}

                <div className="flex items-center gap-2 pt-2">
                  <Button
                    variant="outline" size="sm" disabled={busy === r.id}
                    onClick={() => requeue(r.id)} className="gap-1.5 rounded-xl text-xs"
                  >
                    <RefreshCw className="w-3 h-3" /> Buscar de novo
                  </Button>
                  <div className="flex-1" />
                  {r.results_approved > 0 && r.status !== "delivered" && (
                    <Button
                      size="sm" disabled={busy === r.id}
                      onClick={() => deliver(r.id)} className="gap-1.5 rounded-xl text-xs"
                    >
                      <Send className="w-3 h-3" /> Concluir ({r.results_approved})
                    </Button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        );
      })}
    </div>
  );
};

export default PropertySearchQueue;
