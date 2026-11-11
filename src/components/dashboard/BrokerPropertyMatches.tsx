import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Loader2, Sparkles, MapPin, Coins, RefreshCw, Store, ArrowRight, Bed, Bath, Maximize, Trophy, Users2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { useToast } from "@/hooks/use-toast";
import {
  fetchAgencyApproval, fetchCreditBalance, fetchMeritCreditBalance, fetchMyBrokerApproval,
  occupyMeritVitrineSlot, occupyVitrineSlot, occupyVitrineSlotAsAgency,
} from "@/lib/dbCredits";

/**
 * Com qual perfil o Match está sendo usado (item 85).
 *
 * `broker` — o corretor ocupa vaga para si, com os créditos dele. Com vínculo a
 * uma imobiliária, as sugestões são da carteira dela; autônomo vê o mercado.
 * `agency` — a imobiliária coloca corretores DA EQUIPE na vitrine de imóveis DA
 * CARTEIRA, com os créditos que recebe pelo plano. A regra de carteira vive em
 * `supabase/functions/_shared/matchScope.ts` e é aplicada no servidor.
 */
export type PerfilDoMatch = "broker" | "agency";

interface MatchRec {
  property_id: string;
  match_score: number;
  justification: string;
  vitrine_cost: number;
  free_slots: number;
  /** Só no perfil imobiliária: o corretor da equipe sugerido para a vaga. */
  broker_user_id?: string;
  broker_name?: string;
  /** Corretores que já ocupam vaga neste imóvel — não podem ser escolhidos. */
  ocupantes?: string[];
  property: {
    id: string;
    title: string;
    neighborhood: string;
    city: string;
    price: number;
    bedrooms: number | null;
    bathrooms: number | null;
    area_total: number | null;
    property_type: string;
  } | null;
}

interface MembroDaEquipe {
  user_id: string;
  full_name: string;
}

interface ResultadoDoMatch {
  recommendations: MatchRec[];
  summary: string;
  escopo?: "carteira" | "mercado";
  equipe?: MembroDaEquipe[];
}

// Cache dos matches (resultado da LLM) no localStorage.
// O saldo de créditos e o status de aprovação NÃO são cacheados — são leituras
// baratas e precisam estar sempre frescos.
const CACHE_TTL = 1000 * 60 * 60 * 24; // 24h

/* v2: a resposta ganhou `escopo` e `equipe`, e a chave ganhou o perfil. A mesma
   conta pode ser corretor e administrar uma imobiliária — sem o perfil na chave,
   a lista de um apareceria no painel do outro. */
const cacheKey = (perfil: PerfilDoMatch, contaId: string) => `broker-matches:v2:${perfil}:${contaId}`;

const readCache = (key: string): ResultadoDoMatch | null => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.ts || Date.now() - parsed.ts > CACHE_TTL) return null;
    return {
      recommendations: parsed.recommendations || [],
      summary: parsed.summary || "",
      escopo: parsed.escopo,
      equipe: parsed.equipe || [],
    };
  } catch {
    return null;
  }
};

const writeCache = (key: string, resultado: ResultadoDoMatch) => {
  try {
    localStorage.setItem(key, JSON.stringify({ ...resultado, ts: Date.now() }));
  } catch {
    /* quota/localStorage indisponível — segue sem cache */
  }
};

const formatBRL = (n: number) =>
  (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

const scoreColor = (s: number) =>
  s >= 85 ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
    : s >= 70 ? "bg-primary/10 text-primary border-primary/20"
    : "bg-amber-500/10 text-amber-600 border-amber-500/30";

interface Props {
  perfil?: PerfilDoMatch;
}

const BrokerPropertyMatches = ({ perfil = "broker" }: Props) => {
  const { user } = useAuth();
  const { agencyId } = useAgencyId();
  const { toast } = useToast();
  const ehImobiliaria = perfil === "agency";
  /* De qual conta sai o crédito: a do corretor, ou a DA IMOBILIÁRIA (item 85).
     Para um co-admin, a da imobiliária não é o uid dele — vem do vínculo. */
  const contaId = ehImobiliaria ? agencyId : user?.id ?? null;

  const [recs, setRecs] = useState<MatchRec[]>([]);
  const [summary, setSummary] = useState("");
  const [escopo, setEscopo] = useState<"carteira" | "mercado" | null>(null);
  const [equipe, setEquipe] = useState<MembroDaEquipe[]>([]);
  /* Corretor escolhido por imóvel, quando a imobiliária troca o sugerido. */
  const [escolhido, setEscolhido] = useState<Record<string, string>>({});
  const [balance, setBalance] = useState(0);
  const [meritBalance, setMeritBalance] = useState(0);
  const [approval, setApproval] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const aplicar = useCallback((r: ResultadoDoMatch) => {
    setRecs(r.recommendations || []);
    setSummary(r.summary || "");
    setEscopo(r.escopo ?? null);
    setEquipe(r.equipe ?? []);
  }, []);

  // Saldo + aprovação: sempre frescos (leituras baratas), rodam a cada carga.
  const loadMeta = useCallback(async () => {
    if (!contaId) return;
    if (ehImobiliaria) {
      const [bal, appr] = await Promise.all([fetchCreditBalance(contaId), fetchAgencyApproval(contaId)]);
      setBalance(bal);
      setApproval(appr);
      setMeritBalance(0);
      return;
    }
    const [bal, meritBal, appr] = await Promise.all([
      fetchCreditBalance(contaId),
      fetchMeritCreditBalance(contaId),
      fetchMyBrokerApproval(contaId),
    ]);
    setBalance(bal);
    setMeritBalance(meritBal);
    setApproval(appr);
  }, [contaId, ehImobiliaria]);

  // Matches (LLM): cache-first. Só dispara a requisição se `force` ou sem cache
  // válido — evita re-rankear (e variar o resultado) a cada montagem da tela.
  const loadMatches = useCallback(async (force = false) => {
    if (!contaId) return;
    const key = cacheKey(perfil, contaId);

    if (!force) {
      const cached = readCache(key);
      if (cached) {
        aplicar(cached);
        setLoading(false);
        return;
      }
    }

    if (force) setRefreshing(true); else setLoading(true);

    /* O perfil vai no corpo: é o servidor que decide a carteira, e ele valida
       que a conta é mesmo corretor ou administra a imobiliária. */
    const { data, error } = await supabase.functions.invoke("recommend-broker-matches", { body: { perfil } });
    if (error) {
      // Em refresh mantém a lista atual; na primeira carga mostra o fallback.
      if (!force) {
        aplicar({ recommendations: [], summary: "Não foi possível gerar os matches agora. Tente novamente." });
      } else {
        toast({ title: "Não foi possível atualizar", description: "Tente novamente em instantes.", variant: "destructive" });
      }
    } else {
      const resultado: ResultadoDoMatch = {
        recommendations: (data?.recommendations as MatchRec[]) || [],
        summary: data?.summary || "",
        escopo: data?.escopo,
        equipe: (data?.equipe as MembroDaEquipe[]) || [],
      };
      aplicar(resultado);
      writeCache(key, resultado);
    }

    setLoading(false);
    setRefreshing(false);
  }, [contaId, perfil, aplicar, toast]);

  const refresh = useCallback(() => {
    loadMeta();
    loadMatches(true);
  }, [loadMeta, loadMatches]);

  useEffect(() => {
    loadMeta();
    loadMatches(false);
  }, [loadMeta, loadMatches]);

  /** Tira o imóvel ocupado da lista — e do cache, senão ele volta na próxima montagem. */
  const removerDaLista = (propertyId: string) => {
    setRecs((prev) => {
      const next = prev.filter((r) => r.property_id !== propertyId);
      if (contaId) {
        writeCache(cacheKey(perfil, contaId), { recommendations: next, summary, escopo: escopo ?? undefined, equipe });
      }
      return next;
    });
  };

  /** Quem pode ir para a vitrine deste imóvel: a equipe menos quem já está lá. */
  const opcoesDe = (rec: MatchRec): MembroDaEquipe[] => {
    const ocupados = new Set(rec.ocupantes ?? []);
    const livres = equipe.filter((m) => !ocupados.has(m.user_id));
    if (livres.length > 0) return livres;
    return rec.broker_user_id ? [{ user_id: rec.broker_user_id, full_name: rec.broker_name ?? "Corretor" }] : [];
  };

  const corretorDe = (rec: MatchRec): string =>
    escolhido[rec.property_id] ?? rec.broker_user_id ?? opcoesDe(rec)[0]?.user_id ?? "";

  const occupy = async (rec: MatchRec) => {
    const corretor = corretorDe(rec);
    if (ehImobiliaria && !corretor) {
      toast({ title: "Escolha um corretor da equipe", variant: "destructive" });
      return;
    }
    setBusyId(rec.property_id);
    const res = ehImobiliaria
      ? await occupyVitrineSlotAsAgency(rec.property_id, corretor)
      : await occupyVitrineSlot(rec.property_id);
    setBusyId(null);
    if (!res.ok) { toast({ title: "Não foi possível ocupar", description: res.error, variant: "destructive" }); return; }

    const nome = equipe.find((m) => m.user_id === corretor)?.full_name ?? rec.broker_name ?? "O corretor";
    toast({
      title: "Vaga ocupada!",
      description: ehImobiliaria
        ? `${nome} aparece na vitrine de "${rec.property?.title}" por 30 dias.`
        : `Você aparece na vitrine de "${rec.property?.title}" por 30 dias.`,
    });
    if (contaId) setBalance(await fetchCreditBalance(contaId));
    removerDaLista(rec.property_id);
  };

  const occupyMerit = async (rec: MatchRec) => {
    setBusyId(rec.property_id);
    const res = await occupyMeritVitrineSlot(rec.property_id);
    setBusyId(null);
    if (!res.ok) { toast({ title: "Não foi possível ocupar", description: res.error, variant: "destructive" }); return; }
    toast({ title: "Vaga de mérito ocupada!", description: `Você aparece na vitrine de "${rec.property?.title}" por 30 dias.` });
    if (contaId) setMeritBalance(await fetchMeritCreditBalance(contaId));
    removerDaLista(rec.property_id);
  };

  const isApproved = approval === "approved";
  const motivoBloqueio = ehImobiliaria
    ? "Disponível após a aprovação da imobiliária"
    : "Disponível após aprovação do cadastro";

  const descricao = ehImobiliaria
    ? "A IA cruza os imóveis da sua carteira que têm vaga livre na vitrine com o perfil de cada corretor da sua equipe. A vaga é paga com os créditos da imobiliária."
    : escopo === "carteira"
    ? "A IA cruza suas preferências (especialidade, região, ticket) com os imóveis da carteira da sua imobiliária que têm vaga livre na vitrine — ocupe uma vaga para aparecer aos compradores."
    : "A IA cruza suas preferências (especialidade, região, ticket) com os imóveis que têm vaga livre na vitrine — ocupe uma vaga para aparecer aos compradores.";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-xl text-foreground flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" /> Match de Imóveis
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-xl">{descricao}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-sm text-muted-foreground flex items-center gap-3">
            <span className="flex items-center gap-1">
              <Coins className="w-4 h-4 text-primary" /> {balance} créditos{ehImobiliaria ? " da imobiliária" : ""}
            </span>
            {!ehImobiliaria && (
              <span className="flex items-center gap-1 text-amber-700"><Trophy className="w-4 h-4" /> {meritBalance} mérito</span>
            )}
          </div>
          <Button variant="outline" size="sm" className="rounded-xl gap-2" onClick={refresh} disabled={loading || refreshing}>
            <RefreshCw className={`w-4 h-4 ${loading || refreshing ? "animate-spin" : ""}`} /> Atualizar
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : (
        <>
          {summary && (
            <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-4 text-sm text-muted-foreground flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-primary mt-0.5 shrink-0" /> {summary}
            </div>
          )}

          {recs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center">
              <Store className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">Nenhum match disponível no momento.</p>
            </div>
          ) : (
            <div className="grid gap-4">
              {recs.map((rec) => {
                const p = rec.property;
                const canAfford = balance >= rec.vitrine_cost;
                const canUseMerit = meritBalance >= rec.vitrine_cost;
                const opcoes = opcoesDe(rec);
                const corretor = corretorDe(rec);
                const idSelect = `corretor-${rec.property_id}`;
                return (
                  <div key={rec.property_id} className="rounded-2xl border border-border/50 bg-card p-5">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="min-w-0">
                        <h3 className="font-medium text-foreground truncate">{p?.title ?? "Imóvel"}</h3>
                        <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3" /> {p ? `${p.neighborhood}, ${p.city}` : "—"} · {p ? formatBRL(p.price) : ""}
                        </p>
                      </div>
                      <Badge variant="outline" className={`text-[10px] shrink-0 ${scoreColor(rec.match_score)}`}>{rec.match_score}% match</Badge>
                    </div>

                    {p && (
                      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground mb-3">
                        {p.bedrooms != null && <span className="flex items-center gap-1"><Bed className="w-3 h-3" /> {p.bedrooms}</span>}
                        {p.bathrooms != null && <span className="flex items-center gap-1"><Bath className="w-3 h-3" /> {p.bathrooms}</span>}
                        {p.area_total != null && <span className="flex items-center gap-1"><Maximize className="w-3 h-3" /> {p.area_total}m²</span>}
                        <span className="capitalize">{p.property_type}</span>
                      </div>
                    )}

                    <p className="text-sm text-foreground/80 italic p-3 rounded-xl bg-secondary/30 border border-border/30 mb-3">
                      "{rec.justification}"
                    </p>

                    {/* Imobiliária: QUEM vai para a vitrine. A IA sugere; a
                        imobiliária decide — conhece a agenda da própria equipe. */}
                    {ehImobiliaria && (
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <label htmlFor={idSelect} className="text-xs text-muted-foreground flex items-center gap-1">
                          <Users2 className="w-3.5 h-3.5" /> Corretor na vitrine
                        </label>
                        <select
                          id={idSelect}
                          value={corretor}
                          onChange={(e) => setEscolhido((prev) => ({ ...prev, [rec.property_id]: e.target.value }))}
                          className="h-9 rounded-xl border border-border/60 bg-background px-3 text-sm text-foreground"
                        >
                          {opcoes.map((m) => (
                            <option key={m.user_id} value={m.user_id}>{m.full_name}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm text-foreground flex items-center gap-1">
                        <Coins className="w-4 h-4 text-primary" /> <span className="font-semibold">{rec.vitrine_cost}</span>
                        <span className="text-xs text-muted-foreground">créditos · {rec.free_slots} vaga(s) livre(s)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {p && (
                          <Link to={`/imovel/${p.id}`}><Button variant="ghost" size="sm" className="rounded-xl gap-1">Ver <ArrowRight className="w-3.5 h-3.5" /></Button></Link>
                        )}
                        <Button
                          size="sm"
                          className="btn-premium rounded-xl"
                          disabled={busyId === rec.property_id || !isApproved || !canAfford || (ehImobiliaria && !corretor)}
                          onClick={() => occupy(rec)}
                          title={!isApproved ? motivoBloqueio : canAfford ? "Ocupar vaga" : "Créditos insuficientes"}
                        >
                          {busyId === rec.property_id ? <Loader2 className="w-4 h-4 animate-spin" /> : "Ocupar vaga"}
                        </Button>
                        {/* Mérito é crédito do CORRETOR, ganho por desempenho — não
                            existe na conta da imobiliária. */}
                        {!ehImobiliaria && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="rounded-xl"
                            disabled={busyId === rec.property_id || !isApproved || !canUseMerit}
                            onClick={() => occupyMerit(rec)}
                          >
                            Mérito
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default BrokerPropertyMatches;
