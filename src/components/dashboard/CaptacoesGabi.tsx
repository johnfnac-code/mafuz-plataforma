import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { dataHora } from "@/lib/origemLead";
import { linkGabi } from "@/lib/mensagensGabi";
import { IconeCaptacao, IconeWhatsApp, IconeSite, IconeSeta } from "@/components/icones/IconesMafuz";

/**
 * Captações: proprietários que querem vender ou alugar com a MAFUZ.
 *
 * Três portas de entrada, um funil só:
 *  · WhatsApp · Gabi — o proprietário conversa com a Gabi, que registra o
 *    imóvel, traz a referência de preço da carteira e pede o dia da avaliação;
 *  · Calculadora — avaliação instantânea no site (que depois abre a Gabi);
 *  · Anuncie — formulário com fotos, que passa pela aprovação.
 */

type Etapa = "novo" | "avaliacao" | "anuncio" | "captado" | "perdido";
type Captacao = {
  id: string;
  porta: "whatsapp" | "calculadora" | "anuncie" | "equipe";
  nome: string;
  telefone: string;
  resumo: string;
  valor: number | null;
  quando: string;
  etapa: Etapa;
  tabela: "agency_leads" | "leads" | "pending_listings";
};

const ETAPAS: { k: Etapa; label: string }[] = [
  { k: "novo", label: "Primeiro contato" },
  { k: "avaliacao", label: "Avaliação marcada" },
  { k: "anuncio", label: "Anúncio em aprovação" },
  { k: "captado", label: "Captado" },
];
const PORTA = {
  whatsapp: { label: "WhatsApp · Gabi", Icone: IconeWhatsApp, dot: "bg-emerald-600" },
  calculadora: { label: "Calculadora", Icone: IconeCaptacao, dot: "bg-sky-600" },
  anuncie: { label: "Anuncie", Icone: IconeSite, dot: "bg-amber-500" },
  equipe: { label: "Equipe · painel", Icone: IconeCaptacao, dot: "bg-foreground" },
} as const;

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v);
const compacto = (v: number) => (v >= 1e9 ? `R$ ${(v / 1e9).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} bi` : v >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : brl(v));

/** Valor em reais citado nas notas ("Valor pretendido: R$ 4.500.000", "estimativa R$ 2.100.000 a R$ 2.500.000"). */
function valorDasNotas(notas?: string | null): number | null {
  const t = String(notas || "");
  const alvo = t.match(/Valor pretendido:\s*R\$\s*([\d.]+)/i) || t.match(/estimativa[^R]*R\$\s*([\d.]+)/i) || t.match(/Refer[êe]ncia da carteira:\s*R\$\s*([\d.]+)/i);
  if (!alvo) return null;
  const v = Number(alvo[1].replace(/\./g, ""));
  return Number.isFinite(v) && v > 1000 ? v : null;
}

const etapaDoLead = (stage?: string | null, notas?: string | null): Etapa => {
  if (stage === "won") return "captado";
  if (stage === "lost") return "perdido";
  if (["visit_scheduled", "visit_done", "proposal", "negotiation", "documentation"].includes(String(stage)) || /Avalia[çc][ãa]o:/i.test(notas || "")) return "avaliacao";
  return "novo";
};

function useCaptacoes() {
  return useQuery({
    queryKey: ["captacoes"],
    refetchInterval: 60000,
    queryFn: async () => {
      const desde = new Date(Date.now() - 180 * 86400000).toISOString();
      const [a, b, c] = await Promise.all([
        supabase.from("agency_leads").select("id, name, phone, notes, stage, created_at").eq("source", "whatsapp_captacao").gte("created_at", desde).order("created_at", { ascending: false }).limit(500),
        supabase.from("leads").select("id, name, phone, notes, status, created_at").eq("contact_type", "valuation").gte("created_at", desde).order("created_at", { ascending: false }).limit(500),
        supabase.from("pending_listings").select("id, owner_name, owner_phone, title, property_type, neighborhood, city, price, purpose, status, created_at, source").gte("created_at", desde).order("created_at", { ascending: false }).limit(500),
      ]);
      const lista: Captacao[] = [];
      for (const r of (a.data || []) as { id: string; name: string; phone: string; notes: string | null; stage: string; created_at: string }[]) {
        const linhas = String(r.notes || "").split("\n");
        lista.push({ id: r.id, porta: "whatsapp", nome: r.name, telefone: r.phone, resumo: linhas.slice(1, 3).join(" · "), valor: valorDasNotas(r.notes), quando: r.created_at, etapa: etapaDoLead(r.stage, r.notes), tabela: "agency_leads" });
      }
      for (const r of (b.data || []) as { id: string; name: string; phone: string | null; notes: string | null; status: string | null; created_at: string }[]) {
        lista.push({ id: r.id, porta: "calculadora", nome: r.name, telefone: r.phone || "", resumo: String(r.notes || "").replace(/^Avaliação pelo site:\s*/i, "").slice(0, 140), valor: valorDasNotas(r.notes), quando: r.created_at, etapa: r.status === "converted" ? "captado" : "novo", tabela: "leads" });
      }
      for (const r of (c.data || []) as { id: string; owner_name: string; owner_phone: string; title: string | null; property_type: string; neighborhood: string | null; city: string | null; price: number | null; purpose: string; status: string; created_at: string; source?: string | null }[]) {
        lista.push({
          id: r.id,
          porta: r.source === "painel_captacao" ? "equipe" : "anuncie",
          nome: r.owner_name,
          telefone: r.owner_phone,
          resumo: [r.title || r.property_type, [r.neighborhood, r.city].filter(Boolean).join(", "), r.purpose === "rent" ? "locação" : "venda"].filter(Boolean).join(" · "),
          valor: r.price,
          quando: r.created_at,
          etapa: r.status === "approved" ? "captado" : r.status === "rejected" ? "perdido" : "anuncio",
          tabela: "pending_listings",
        });
      }
      return lista.sort((x, y) => y.quando.localeCompare(x.quando));
    },
  });
}

const CaptacoesGabi = ({ irPara }: { irPara?: (aba: string) => void }) => {
  const q = useCaptacoes();
  const qc = useQueryClient();
  const [porta, setPorta] = useState<Captacao["porta"] | "todas">("todas");
  const [periodo, setPeriodo] = useState(30);
  const todas = q.data || [];
  const recorte = useMemo(() => {
    const limite = Date.now() - periodo * 86400000;
    return todas.filter((c) => Date.parse(c.quando) >= limite && (porta === "todas" || c.porta === porta));
  }, [todas, porta, periodo]);

  const ativas = recorte.filter((c) => c.etapa !== "perdido");
  const potencial = ativas.reduce((s, c) => s + (c.valor || 0), 0);
  const captados = recorte.filter((c) => c.etapa === "captado").length;
  const porPorta = (p: Captacao["porta"]) => recorte.filter((c) => c.porta === p).length;

  const moverLead = async (c: Captacao, etapa: Etapa) => {
    if (c.tabela !== "agency_leads") return;
    const stage = etapa === "captado" ? "won" : etapa === "avaliacao" ? "visit_scheduled" : etapa === "perdido" ? "lost" : "new";
    await supabase.from("agency_leads").update({ stage }).eq("id", c.id);
    qc.invalidateQueries({ queryKey: ["captacoes"] });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="max-w-xl text-sm text-muted-foreground">Proprietários que querem vender ou alugar com a MAFUZ, pela Gabi no WhatsApp, pela calculadora e pelo Anuncie.</p>
        </div>
        <div className="flex border border-border text-xs">
          {[7, 30, 90, 180].map((d) => (
            <button key={d} onClick={() => setPeriodo(d)} className={`px-3 py-2 ${periodo === d ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
              {d} dias
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border border-border bg-border md:grid-cols-5">
        {[
          ["Captações no período", String(recorte.length)],
          ["Pela Gabi (WhatsApp)", String(porPorta("whatsapp"))],
          ["Pela calculadora", String(porPorta("calculadora"))],
          ["Captados", String(captados)],
          ["Valor potencial", potencial ? compacto(potencial) : "—"],
        ].map(([r, v]) => (
          <div key={r} className="bg-background px-5 py-5">
            <p className="font-display text-3xl font-extralight tabular-nums leading-none">{q.isLoading ? "·" : v}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">{r}</p>
          </div>
        ))}
      </div>

      {/* Funil */}
      <div className="grid gap-px border border-border bg-border md:grid-cols-4">
        {ETAPAS.map((e, i) => {
          const n = recorte.filter((c) => c.etapa === e.k).length;
          const base = Math.max(1, recorte.filter((c) => c.etapa !== "perdido").length);
          return (
            <div key={e.k} className="bg-background px-5 py-4">
              <p className="font-display text-[10px] uppercase tracking-[0.22em] text-muted-foreground">{String(i + 1).padStart(2, "0")} · {e.label}</p>
              <p className="mt-3 font-display text-2xl font-extralight tabular-nums">{n}</p>
              <span className="mt-3 block h-1 bg-muted"><span className="block h-full bg-foreground" style={{ width: `${Math.round((n / base) * 100)}%` }} /></span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["todas", "whatsapp", "calculadora", "anuncie", "equipe"] as const).map((p) => (
          <button key={p} onClick={() => setPorta(p)} className={`flex items-center gap-2 border px-3 py-1.5 text-xs ${porta === p ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"}`}>
            {p !== "todas" && <span className={`h-1.5 w-1.5 ${PORTA[p].dot}`} />}
            {p === "todas" ? "Todas as portas" : PORTA[p].label}
          </button>
        ))}
      </div>

      <section className="border border-border">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead>
              <tr className="border-b border-border text-left font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                <th className="px-5 py-3 font-normal">Proprietário</th>
                <th className="py-3 font-normal">Porta</th>
                <th className="py-3 font-normal">Imóvel</th>
                <th className="py-3 font-normal">Valor</th>
                <th className="py-3 font-normal">Etapa</th>
                <th className="py-3 font-normal">Entrou em</th>
                <th className="py-3 pr-5 font-normal" />
              </tr>
            </thead>
            <tbody>
              {recorte.map((c) => {
                const P = PORTA[c.porta];
                return (
                  <tr key={`${c.tabela}-${c.id}`} className={`border-b border-border last:border-0 ${c.porta === "anuncie" && c.etapa === "anuncio" ? "bg-amber-500/5" : ""}`}>
                    <td className="px-5 py-3">
                      <span className="block">{c.nome || "Proprietário"}</span>
                      <span className="block text-xs text-muted-foreground">{c.telefone}</span>
                    </td>
                    <td className="py-3">
                      <span className="flex items-center gap-2 text-xs"><span className={`h-1.5 w-1.5 ${P.dot}`} />{P.label}</span>
                    </td>
                    <td className="max-w-[320px] py-3 text-xs text-foreground/80"><span className="line-clamp-2">{c.resumo || "—"}</span></td>
                    <td className="whitespace-nowrap py-3 text-xs tabular-nums">{c.valor ? brl(c.valor) : "—"}</td>
                    <td className="py-3">
                      {c.tabela === "agency_leads" ? (
                        <select value={c.etapa} onChange={(e) => moverLead(c, e.target.value as Etapa)} className="h-8 border border-border bg-background px-2 text-xs" aria-label={`Etapa de ${c.nome}`}>
                          <option value="novo">Primeiro contato</option>
                          <option value="avaliacao">Avaliação marcada</option>
                          <option value="captado">Captado</option>
                          <option value="perdido">Perdido</option>
                        </select>
                      ) : (
                        <span className="text-xs">{ETAPAS.find((e) => e.k === c.etapa)?.label || "Perdido"}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-3 text-xs tabular-nums text-muted-foreground">{dataHora(c.quando)}</td>
                    <td className="py-3 pr-5 text-right">
                      {c.tabela === "pending_listings" && c.etapa === "anuncio" && irPara ? (
                        <button onClick={() => irPara("pending_listings")} className="inline-flex items-center gap-1 font-display text-[10px] uppercase tracking-[0.18em] hover:underline">
                          Aprovar <IconeSeta size={11} />
                        </button>
                      ) : c.telefone ? (
                        <a href={`https://wa.me/${c.telefone.replace(/\D/g, "").replace(/^(?!55)/, "55")}`} target="_blank" rel="noopener noreferrer" className="font-display text-[10px] uppercase tracking-[0.18em] hover:underline">
                          Conversar
                        </a>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {!recorte.length && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">
                    {q.isLoading ? "Carregando captações" : "Nenhuma captação no período."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        Para testar a porta do WhatsApp, mande para a Gabi: <a className="underline" href={linkGabi("Olá, Gabi! Quero vender minha casa com a Mafuz.")} target="_blank" rel="noopener noreferrer">"Quero vender minha casa com a Mafuz"</a>.
      </p>
    </div>
  );
};

export default CaptacoesGabi;
