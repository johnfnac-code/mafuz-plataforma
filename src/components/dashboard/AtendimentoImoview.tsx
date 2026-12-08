/**
 * "No Imoview": o atendimento completo do lead, lido do espelho no banco
 * (migração 20261208130000). A administração vê tudo; o corretor do lead vê
 * sem renda, FGTS, entrada e nascimento (o banco já entrega sem esses campos).
 * Se o lead não veio do Imoview, a seção não aparece.
 */
import { Building2, Clock, Thermometer, Megaphone, CalendarCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useAtendimentoDoLead, comoLista, type ImovelDoAtendimento } from "@/integrations/imoview/espelho";

const ROTULOS_PERFIL: Record<string, string> = {
  tiposimoveis: "Tipo", cidades: "Cidades", bairros: "Bairros", regioes: "Regiões", valorde: "Valor de", valorate: "Valor até",
  numeroquarto: "Quartos", numerosuite: "Suítes", numerobanheiro: "Banheiros", numerovaga: "Vagas",
  areainternade: "Área de", areainternaate: "Área até", edificio: "Edifício", statusobra: "Obra",
  aceitafinanciamento: "Financiamento", aceitapermuta: "Permuta", mobiliado: "Mobiliado", piscina: "Piscina", varanda: "Varanda",
};
const DINHEIRO = new Set(["valorde", "valorate"]);
const AREA = new Set(["areainternade", "areainternaate"]);

function valorLegivel(v: unknown): string | null {
  if (v == null || v === "" || v === 0 || v === "0") return null;
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === "object" ? (x as { nome?: string }).nome ?? "" : String(x))).filter(Boolean).join(", ") : null;
  if (typeof v === "object") return null;
  if (typeof v === "boolean") return v ? "sim" : null;
  return String(v);
}

function Imoveis({ titulo, itens }: { titulo: string; itens: ImovelDoAtendimento[] }) {
  if (!itens.length) return null;
  return (
    <div>
      <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{titulo} · {itens.length}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {itens.slice(0, 6).map((i, n) => (
          <div key={`${i.codigo ?? n}`} className="flex gap-3 border border-border/60 p-2">
            {i.urlfotoprincipal
              ? <img src={i.urlfotoprincipal} alt="" loading="lazy" className="h-14 w-20 shrink-0 object-cover" />
              : <div className="flex h-14 w-20 shrink-0 items-center justify-center bg-muted"><Building2 className="h-4 w-4 text-muted-foreground" /></div>}
            <div className="min-w-0 text-xs">
              <p className="truncate font-medium text-foreground">{i.titulo || i.tipo || `Imóvel ${i.codigo}`}</p>
              <p className="truncate text-muted-foreground">{[i.bairro, i.cidade].filter(Boolean).join(", ")}</p>
              <p className="text-muted-foreground">{[i.datavisita ? `visita ${i.datavisita}` : null, i.valor, i.numeroquartos ? `${i.numeroquartos} qts` : null, i.areaprincipal].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AtendimentoImoview({ leadId }: { leadId: string }) {
  const { data } = useAtendimentoDoLead(leadId);
  if (!data?.atendimento) return null;
  const a = data.atendimento;
  const perfil = Object.entries(a.perfil ?? {})
    .map(([k, v]) => {
      const t = valorLegivel(v);
      const fmt = t && DINHEIRO.has(k) ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : t && AREA.has(k) ? `${t} m²` : t;
      return [ROTULOS_PERFIL[k] ?? null, fmt] as const;
    })
    .filter((x): x is readonly [string, string] => !!x[0] && !!x[1]);
  const interacoes = [...(a.interacoes ?? [])].slice(0, 12);

  return (
    <section className="space-y-4 border-t border-border/30 pt-4" aria-label="Atendimento no Imoview">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-display text-[11px] uppercase tracking-[0.24em] text-foreground">No Imoview</h4>
        <span className="text-[10px] text-muted-foreground">atendimento {a.codigo}</span>
        {a.situacao && <Badge variant="outline" className="rounded-none text-[10px]">{a.situacao}</Badge>}
        {a.funil && <Badge variant="outline" className="rounded-none text-[10px]">{a.funil}</Badge>}
        {a.leadqualificado && <Badge className="rounded-none bg-ok/15 text-[10px] text-ok">qualificado</Badge>}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div><dt className="flex items-center gap-1 text-muted-foreground"><Thermometer className="h-3 w-3" /> Termômetro</dt><dd>{a.termometro || "não classificado"}</dd></div>
        <div><dt className="flex items-center gap-1 text-muted-foreground"><Megaphone className="h-3 w-3" /> Mídia</dt><dd>{[a.midia, a.campanha].filter(Boolean).join(" · ") || "—"}</dd></div>
        <div><dt className="flex items-center gap-1 text-muted-foreground"><Clock className="h-3 w-3" /> Última interação</dt><dd>{a.datahoraultimainteracao || "—"}</dd></div>
        <div><dt className="text-muted-foreground">Corretor no Imoview</dt><dd>{a.corretor || "sem corretor"}</dd></div>
      </dl>

      {perfil.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {perfil.map(([k, v]) => <span key={k} className="border border-border/60 px-2 py-1 text-[11px]"><span className="text-muted-foreground">{k}:</span> {v}</span>)}
        </div>
      )}

      <Imoveis titulo="Negócio" itens={comoLista(a.imoveisnegocio)} />
      <Imoveis titulo="Proposta" itens={comoLista(a.imoveisproposta)} />
      <Imoveis titulo="Visitou" itens={comoLista(a.imoveisvisita)} />
      <Imoveis titulo="Carrinho" itens={comoLista(a.imoveiscarrinho)} />

      {data.agenda.length > 0 && (
        <div>
          <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Agenda · {data.agenda.length}</p>
          <ul className="space-y-1.5 text-xs">
            {data.agenda.slice(0, 8).map((g, n) => (
              <li key={g.codigo ?? n} className="flex gap-2">
                <CalendarCheck className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${g.realizada ? "text-ok" : "text-muted-foreground"}`} />
                <span><span className="text-muted-foreground">{g.datahorainicio}</span> {g.nometipo || g.titulo}{g.nomeusuario ? ` · ${g.nomeusuario}` : ""}{g.notas?.[0]?.texto ? ` · ${g.notas[0].texto}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {interacoes.length > 0 && (
        <div>
          <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Interações no Imoview · {a.interacoes?.length}</p>
          <ol className="space-y-2 border-l border-border pl-3 text-xs">
            {interacoes.map((i, n) => (
              <li key={n}>
                <p className="text-muted-foreground">{i.datahora}{i.usuario ? ` · ${i.usuario}` : ""}</p>
                <p className="whitespace-pre-line text-foreground">{i.descricao}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="text-[10px] text-muted-foreground">Somente leitura. Sincronizado {new Date(data.sincronizado_em).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}.</p>
    </section>
  );
}
