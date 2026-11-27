import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";
import { isUuid } from "@/lib/dbProperty";

/**
 * Relatório para o proprietário: o que aconteceu com o imóvel dele no período
 * (visualizações no site, fotos abertas, compartilhamentos, contatos, visitas,
 * o que a Gabi fez com ele no WhatsApp) e como o preço se compara aos imóveis
 * parecidos da carteira no mesmo bairro. Sai em PDF (imprimir) e em texto para
 * o WhatsApp. Só números reais; o que não existe não aparece.
 */

type Imovel = { id: string; title: string; neighborhood: string | null; city: string | null; price: number | null; area_built: number | null; property_type: string | null; listing_type: string | null; external_id: string | null; created_at: string; views_count: number | null };

type Relatorio = {
  imovel: Imovel;
  dias: number;
  eventos: Record<string, number>;
  sessoes: number;
  porSemana: { semana: string; n: number }[];
  contatosSite: number;
  visitasSite: number;
  gabi: { apresentado_whatsapp: number; apareceu_em_buscas: number; visitas: number; nota_media: number | null; favoritos: number; comentarios: { nota: number | null; texto: string }[] } | null;
  mercado: { amostra: number; m2Mediano: number | null; precoMediano: number | null } | null;
};

const brl = (v?: number | null) => (v ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v) : "·");
const n = (v?: number | null) => (v ?? 0).toLocaleString("pt-BR");
const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

async function montar(imovel: Imovel, dias: number): Promise<Relatorio> {
  const desde = new Date(Date.now() - dias * 86400000).toISOString();
  const [ev, leadsSite, visitas, parecidos] = await Promise.all([
    // Tabela fora dos tipos gerados (mesmo caso de lib/propertyAccess.ts).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as unknown as { from: (t: string) => any }).from("property_access_events").select("event_type, session_id, created_at").eq("property_id", imovel.id).gte("created_at", desde).limit(20000) as Promise<{ data: unknown[] | null }>,
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("property_id", imovel.id).gte("created_at", desde),
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("property_id", imovel.id).gte("created_at", desde),
    imovel.neighborhood
      ? supabase
          .from("properties")
          .select("price, area_built")
          .eq("status", "published")
          .eq("listing_type", imovel.listing_type || "sale")
          .eq("property_type", imovel.property_type || "house")
          .ilike("neighborhood", `%${imovel.neighborhood.split(",")[0].trim()}%`)
          .neq("id", imovel.id)
          .limit(400)
      : Promise.resolve({ data: [] as { price: number | null; area_built: number | null }[] }),
  ]);
  const eventos: Record<string, number> = {};
  const sessoes = new Set<string>();
  const semanas: Record<string, number> = {};
  for (const e of (ev.data || []) as unknown as { event_type: string; session_id: string | null; created_at: string }[]) {
    eventos[e.event_type] = (eventos[e.event_type] || 0) + 1;
    if (e.session_id) sessoes.add(e.session_id);
    if (e.event_type === "view") {
      const d = new Date(e.created_at);
      const seg = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
      const k = seg.toISOString().slice(0, 10);
      semanas[k] = (semanas[k] || 0) + 1;
    }
  }
  const amostra = ((parecidos.data || []) as { price: number | null; area_built: number | null }[]).filter((p) => p.price);
  const m2 = amostra.filter((p) => p.area_built && p.area_built > 20).map((p) => (p.price as number) / (p.area_built as number));
  let gabi: Relatorio["gabi"] = null;
  const codigo = imovel.external_id || imovel.id;
  if (GABI_BASE) {
    try {
      gabi = await chamarPainel(`/painel/imovel/estatisticas?codigo=${encodeURIComponent(codigo)}&dias=${dias}`, { timeoutMs: 10000 });
    } catch {
      gabi = null;
    }
  }
  return {
    imovel,
    dias,
    eventos,
    sessoes: sessoes.size,
    porSemana: Object.entries(semanas).sort().map(([semana, q]) => ({ semana, n: q })),
    contatosSite: leadsSite.count || 0,
    visitasSite: visitas.count || 0,
    gabi,
    mercado: amostra.length >= 3 ? { amostra: amostra.length, m2Mediano: mediana(m2), precoMediano: mediana(amostra.map((p) => p.price as number)) } : null,
  };
}

function textoWhatsApp(r: Relatorio) {
  const i = r.imovel;
  const m2 = i.price && i.area_built ? i.price / i.area_built : null;
  const linhas = [
    `*MAFUZ · Relatório do seu imóvel*`,
    `${i.title}${i.external_id ? ` (cód. ${i.external_id})` : ""}`,
    `Últimos ${r.dias} dias`,
    "",
    `Visualizações no site: ${n(r.eventos.view)}${r.sessoes ? ` (${n(r.sessoes)} visitantes)` : ""}`,
    r.eventos.gallery_open ? `Galeria de fotos aberta: ${n(r.eventos.gallery_open)}` : "",
    r.eventos.share ? `Compartilhamentos: ${n(r.eventos.share)}` : "",
    `Contatos pelo site: ${n(r.contatosSite + (r.eventos.lead || 0))}`,
    `Visitas agendadas: ${n(r.visitasSite + (r.gabi?.visitas || 0))}`,
    r.gabi ? `Apresentado pela Gabi no WhatsApp: ${n(r.gabi.apresentado_whatsapp)} clientes` : "",
    r.gabi && r.gabi.favoritos ? `Salvo como favorito: ${n(r.gabi.favoritos)}` : "",
    r.mercado && m2 && r.mercado.m2Mediano
      ? `Valor do m²: ${brl(m2)} · mediana de ${n(r.mercado.amostra)} imóveis parecidos no bairro: ${brl(r.mercado.m2Mediano)}`
      : "",
    "",
    "Qualquer dúvida, estou à disposição.",
  ];
  return linhas.filter((l, idx, a) => l !== "" || (a[idx - 1] !== "" && idx > 0)).join("\n");
}

function imprimir(r: Relatorio) {
  const i = r.imovel;
  const m2 = i.price && i.area_built ? i.price / i.area_built : null;
  const linha = (rot: string, v: string) => `<tr><td>${rot}</td><td>${v}</td></tr>`;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
  const max = Math.max(1, ...r.porSemana.map((s) => s.n));
  const barras = r.porSemana
    .map((s) => `<div class="b"><span style="height:${Math.round((s.n / max) * 100)}%"></span><em>${new Date(s.semana + "T12:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</em><b>${s.n}</b></div>`)
    .join("");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório do imóvel · MAFUZ</title>
<style>@page{size:A4;margin:18mm}*{box-sizing:border-box}body{font:13px/1.5 "Helvetica Neue",Arial,sans-serif;color:#111110;margin:0}
h1{font-weight:300;letter-spacing:.2em;text-transform:uppercase;font-size:13px;margin:0 0 28px}h2{font-weight:300;font-size:24px;margin:0}
.m{color:#6b6a66}table{width:100%;border-collapse:collapse;margin-top:18px}td{padding:9px 0;border-bottom:1px solid #d6d3cc}td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.s{font-size:10px;letter-spacing:.24em;text-transform:uppercase;color:#6b6a66;margin:30px 0 6px}.g{display:flex;gap:6px;align-items:flex-end;height:120px;border-bottom:1px solid #d6d3cc}
.b{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;position:relative}.b span{width:60%;background:#111110;display:block}.b em{position:absolute;bottom:-18px;font-style:normal;font-size:9px;color:#6b6a66}.b b{font-size:9px;font-weight:400}
q{display:block;margin:8px 0;color:#333}footer{margin-top:40px;font-size:10px;color:#6b6a66;border-top:1px solid #d6d3cc;padding-top:10px}</style></head><body>
<h1>MAFUZ · Relatório do imóvel</h1><h2>${esc(i.title)}</h2><p class="m">${esc([i.neighborhood, i.city].filter(Boolean).join(", "))}${i.external_id ? ` · cód. ${esc(i.external_id)}` : ""} · ${brl(i.price)} · últimos ${r.dias} dias</p>
<p class="s">Site mafuzimoveisdeluxo.com</p><table>${linha("Visualizações da ficha", n(r.eventos.view))}${linha("Visitantes diferentes", n(r.sessoes))}${linha("Galeria de fotos aberta", n(r.eventos.gallery_open))}${linha("Compartilhamentos", n(r.eventos.share))}${linha("Contatos pelo site", n(r.contatosSite + (r.eventos.lead || 0)))}${linha("Visitas agendadas pelo site", n(r.visitasSite))}</table>
${r.porSemana.length > 1 ? `<p class="s">Visualizações por semana</p><div class="g">${barras}</div><div style="height:22px"></div>` : ""}
${r.gabi ? `<p class="s">WhatsApp · Gabi</p><table>${linha("Clientes que receberam o imóvel", n(r.gabi.apresentado_whatsapp))}${linha("Buscas em que apareceu", n(r.gabi.apareceu_em_buscas))}${linha("Visitas pedidas", n(r.gabi.visitas))}${linha("Salvo como favorito", n(r.gabi.favoritos))}${r.gabi.nota_media !== null ? linha("Nota média no pós-visita", `${r.gabi.nota_media} / 5`) : ""}</table>${r.gabi.comentarios.map((c) => `<q>${c.nota ? `Nota ${c.nota}: ` : ""}${esc(c.texto)}</q>`).join("")}` : ""}
${r.mercado ? `<p class="s">Comparação com a carteira</p><table>${linha("Imóveis parecidos no bairro", n(r.mercado.amostra))}${linha("Preço mediano deles", brl(r.mercado.precoMediano))}${r.mercado.m2Mediano ? linha("Valor do m² mediano deles", brl(r.mercado.m2Mediano)) : ""}${m2 ? linha("Valor do m² deste imóvel", brl(m2)) : ""}</table><p class="m">Comparação com os anúncios ativos da MAFUZ. Não é avaliação oficial.</p>` : ""}
<footer>Mafuz Imóveis de Luxo · relatório gerado em ${new Date().toLocaleDateString("pt-BR")}</footer><script>window.onload=()=>{window.print()}</script></body></html>`;
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

const RelatorioProprietario = ({ onFechar }: { onFechar: () => void }) => {
  const [busca, setBusca] = useState("");
  const [dias, setDias] = useState(30);
  const [opcoes, setOpcoes] = useState<Imovel[]>([]);
  const [rel, setRel] = useState<Relatorio | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [copiado, setCopiado] = useState(false);

  const procurar = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = busca.trim();
    if (!q) return;
    setErro("");
    setCarregando(true);
    const campos = "id, title, neighborhood, city, price, area_built, property_type, listing_type, external_id, created_at, views_count";
    let consulta = supabase.from("properties").select(campos).limit(8);
    if (isUuid(q)) consulta = consulta.eq("id", q);
    else if (/^\d{2,9}$/.test(q)) consulta = consulta.eq("external_id", q);
    else consulta = consulta.or(`title.ilike.%${q.replace(/[%,()]/g, " ")}%,neighborhood.ilike.%${q.replace(/[%,()]/g, " ")}%`);
    const { data, error } = await consulta;
    setCarregando(false);
    if (error) return setErro("Não foi possível buscar agora.");
    const lista = (data || []) as Imovel[];
    setOpcoes(lista);
    if (!lista.length) setErro("Nenhum imóvel encontrado com esse código ou nome.");
    if (lista.length === 1) void gerar(lista[0]);
  };

  const gerar = async (i: Imovel, d = dias) => {
    setCarregando(true);
    setErro("");
    try {
      setRel(await montar(i, d));
    } catch {
      setErro("Não foi possível montar o relatório agora.");
    } finally {
      setCarregando(false);
    }
  };

  const rotulo = "font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 md:p-10" role="dialog" aria-modal="true" aria-label="Relatório para o proprietário">
      <div className="w-full max-w-2xl border border-border bg-background">
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="font-display text-[12px] uppercase tracking-[0.26em]">Relatório para o proprietário</h2>
          <button onClick={onFechar} aria-label="Fechar" className="p-1 text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="space-y-5 p-5">
          <form onSubmit={procurar} className="flex flex-wrap gap-2">
            <input
              id="relatorio-busca"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Código do Imoview, nome ou bairro"
              className="h-11 min-w-0 flex-1 border border-border bg-background px-3 text-sm focus:border-foreground focus:outline-none"
            />
            <select
              id="relatorio-dias"
              value={dias}
              onChange={(e) => {
                const d = +e.target.value;
                setDias(d);
                if (rel) void gerar(rel.imovel, d);
              }}
              className="h-11 border border-border bg-background px-3 text-sm"
            >
              {[7, 30, 90].map((d) => (
                <option key={d} value={d}>
                  Últimos {d} dias
                </option>
              ))}
            </select>
            <button className="h-11 bg-foreground px-5 font-display text-[10px] uppercase tracking-[0.22em] text-background">Buscar</button>
          </form>
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          {opcoes.length > 1 && !rel && (
            <ul className="divide-y divide-border border border-border">
              {opcoes.map((o) => (
                <li key={o.id}>
                  <button onClick={() => gerar(o)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-muted/40">
                    <span className="min-w-0 truncate">{o.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{o.external_id ? `cód. ${o.external_id}` : o.neighborhood}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {carregando && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Montando o relatório
            </p>
          )}
          {rel && !carregando && (
            <div className="space-y-4">
              <div>
                <p className={rotulo}>{rel.imovel.external_id ? `Cód. ${rel.imovel.external_id}` : "Imóvel"}</p>
                <p className="mt-1 text-lg font-light">{rel.imovel.title}</p>
              </div>
              <dl className="grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-3">
                {[
                  ["Visualizações", n(rel.eventos.view)],
                  ["Visitantes", n(rel.sessoes)],
                  ["Fotos abertas", n(rel.eventos.gallery_open)],
                  ["Contatos no site", n(rel.contatosSite + (rel.eventos.lead || 0))],
                  ["Visitas", n(rel.visitasSite + (rel.gabi?.visitas || 0))],
                  ["Enviado pela Gabi", rel.gabi ? n(rel.gabi.apresentado_whatsapp) : "·"],
                ].map(([k, v]) => (
                  <div key={k} className="bg-background px-4 py-3">
                    <dd className="font-display text-2xl font-extralight tabular-nums">{v}</dd>
                    <dt className="text-[11px] text-muted-foreground">{k}</dt>
                  </div>
                ))}
              </dl>
              {rel.mercado && (
                <p className="text-sm text-muted-foreground">
                  {n(rel.mercado.amostra)} imóveis parecidos no bairro · preço mediano {brl(rel.mercado.precoMediano)}
                  {rel.mercado.m2Mediano ? ` · m² mediano ${brl(rel.mercado.m2Mediano)}` : ""}
                  {rel.imovel.price && rel.imovel.area_built ? ` · este imóvel: ${brl(rel.imovel.price / rel.imovel.area_built)} por m²` : ""}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button onClick={() => imprimir(rel)} className="h-11 bg-foreground px-5 font-display text-[10px] uppercase tracking-[0.22em] text-background">
                  Gerar PDF
                </button>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(textoWhatsApp(rel));
                      setCopiado(true);
                      setTimeout(() => setCopiado(false), 2500);
                    } catch {
                      setErro("Não foi possível copiar.");
                    }
                  }}
                  className="h-11 border border-border px-5 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground"
                >
                  {copiado ? "Texto copiado" : "Copiar texto para WhatsApp"}
                </button>
                <button onClick={() => setRel(null)} className="h-11 px-3 font-display text-[10px] uppercase tracking-[0.22em] text-muted-foreground hover:text-foreground">
                  Outro imóvel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RelatorioProprietario;
export { textoWhatsApp as textoRelatorioProprietario };
