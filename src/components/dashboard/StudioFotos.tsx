import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useImoveisDisponiveis } from "@/integrations/imoview/hooks";
import type { ImovelResumo } from "@/integrations/imoview/types";
import { useFiltrosEstoque, BarraFiltrosEstoque } from "@/components/dashboard/imoview/FiltrosEstoque";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";
import { lerManifestoStudio, gravarManifestoStudio } from "@/lib/studioManifesto";
import { imagemCdn } from "@/lib/imagemOtimizada";
import { IconeEnviar, IconeStudio } from "@/components/icones/IconesMafuz";

/**
 * Studio: fotos dos imóveis aprimoradas com IA (OpenAI Images, pelo servidor
 * da Gabi). Filtre o estoque (mesmos filtros de Painel › Estoque), escolha o
 * imóvel, marque uma ou várias fotos e um ajuste pronto ou escreva o que quer.
 * As fotos marcadas são processadas em sequência; compare antes e depois de
 * cada uma, refine e publique uma a uma ou todas de uma vez. A foto nova
 * substitui a original no site para todo mundo, e a original fica guardada.
 */

type Imovel = { id: string; title: string; neighborhood: string | null; city: string | null; external_id: string | null; preco: string; capa: string | null };
type Foto = { id: string; file_url: string; is_cover: boolean | null; sort_order: number | null };
type Preset = { id: string; nome: string; descricao: string };
type Versao = { id: string; imagem: string; pedido: string; em: number };

const PRESETS_LOCAIS: Preset[] = [
  { id: "luz", nome: "Luz natural", descricao: "Iluminação equilibrada, brancos limpos e sombras abertas." },
  { id: "ceu", nome: "Céu azul", descricao: "Troca céu nublado ou estourado por céu azul com nuvens suaves." },
  { id: "cores", nome: "Cores e nitidez", descricao: "Cores vivas e naturais, contraste refinado e mais definição." },
  { id: "crepusculo", nome: "Entardecer", descricao: "Clima de fim de tarde com luzes internas acesas." },
  { id: "arrumar", nome: "Organizar ambiente", descricao: "Remove objetos soltos, fios e pequenas bagunças." },
  { id: "hdr", nome: "Interior HDR", descricao: "Equilibra o ambiente interno com a vista das janelas." },
];

type Status = "fila" | "gerando" | "ok" | "erro";
const POR_PAGINA = 30;

const paraImovel = (r: ImovelResumo): Imovel | null =>
  r.propertyId
    ? {
        id: r.propertyId,
        title: r.titulo,
        neighborhood: r.bairro || null,
        city: r.cidade || null,
        external_id: r.codigoauxiliar || null,
        preco: r.valor || "",
        capa: r.urlFotoPrincipal || r.urlfotoprincipal || null,
      }
    : null;
const uid = () => Math.random().toString(36).slice(2, 10);

/** Comparador antes/depois com a divisória arrastável. */
const AntesDepois = ({ antes, depois }: { antes: string; depois: string }) => {
  const [pos, setPos] = useState(50);
  const caixa = useRef<HTMLDivElement>(null);
  const mover = (x: number) => {
    const r = caixa.current?.getBoundingClientRect();
    if (r) setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={caixa}
      className="relative aspect-[3/2] w-full cursor-ew-resize select-none overflow-hidden bg-muted"
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        mover(e.clientX);
      }}
      onPointerMove={(e) => e.buttons && mover(e.clientX)}
    >
      <img src={depois} alt="Depois" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <img src={antes} alt="Antes" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      </div>
      <span className="absolute inset-y-0 w-px bg-white shadow-[0_0_0_1px_rgba(0,0,0,.2)]" style={{ left: `${pos}%` }} />
      <span className="absolute left-3 top-3 bg-black/60 px-2 py-1 font-display text-[9px] uppercase tracking-[0.2em] text-white">Antes</span>
      <span className="absolute right-3 top-3 bg-black/60 px-2 py-1 font-display text-[9px] uppercase tracking-[0.2em] text-white">Depois</span>
      <input
        id="studio-comparar"
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(+e.target.value)}
        aria-label="Comparar antes e depois"
        className="sr-only"
      />
    </div>
  );
};

async function dataUrlParaBlob(d: string) {
  return (await fetch(d)).blob();
}

const StudioFotos = () => {
  const { user } = useAuth();
  const [pagina, setPagina] = useState(1);
  const filtros = useFiltrosEstoque(() => setPagina(1));
  const [imovel, setImovel] = useState<Imovel | null>(null);
  const [foco, setFoco] = useState<Foto | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [preset, setPreset] = useState<string | null>(null);
  const [pedido, setPedido] = useState("");
  const [versoes, setVersoes] = useState<Record<string, Versao[]>>({});
  const [ativas, setAtivas] = useState<Record<string, string | null>>({});
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gerando, setGerando] = useState(false);
  const [publicando, setPublicando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [refinarSobre, setRefinarSobre] = useState(false);

  const presets = useQuery({
    queryKey: ["studio-presets"],
    enabled: !!GABI_BASE,
    queryFn: () => chamarPainel<{ presets: Preset[] }>("/painel/studio/presets").then((r) => r.presets),
    staleTime: 3600000,
  });
  const listaPresets = presets.data?.length ? presets.data : PRESETS_LOCAIS;

  const consulta = useMemo(() => ({ ...filtros.query, todasFontes: true, numeroPagina: pagina, numeroRegistros: POR_PAGINA }), [filtros.query, pagina]);
  const estoque = useImoveisDisponiveis(consulta);
  const listaImoveis = useMemo(() => (estoque.data?.lista || []).map(paraImovel).filter(Boolean) as Imovel[], [estoque.data]);
  const totalPaginas = Math.max(1, Math.ceil((estoque.data?.quantidade ?? 0) / POR_PAGINA));

  const fotos = useQuery({
    queryKey: ["studio-fotos", imovel?.id],
    enabled: !!imovel,
    queryFn: async () => {
      const [{ data }, manifesto] = await Promise.all([
        supabase.from("property_images").select("id, file_url, is_cover, sort_order").eq("property_id", imovel!.id).order("sort_order", { ascending: true }),
        lerManifestoStudio(imovel!.id),
      ]);
      return { fotos: (data || []) as Foto[], publicadas: new Set(Object.values(manifesto.trocas)) };
    },
  });
  const listaFotos = fotos.data?.fotos || [];
  const porId = useMemo(() => new Map(listaFotos.map((f) => [f.id, f])), [listaFotos]);

  const limparTrabalho = () => {
    setVersoes({});
    setAtivas({});
    setStatus({});
    setErros({});
    setAviso(null);
  };
  const escolherImovel = (i: Imovel) => {
    setImovel(i);
    setFoco(null);
    setMarcadas([]);
    limparTrabalho();
  };
  const alternarMarcada = (id: string) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const tocarFoto = (f: Foto, multi: boolean) => {
    setFoco(f);
    if (multi) alternarMarcada(f.id);
  };

  const versaoAtiva = (id: string) => {
    const lista = versoes[id] || [];
    const escolhida = ativas[id];
    return escolhida === null ? null : lista.find((v) => v.id === escolhida) || lista[0] || null;
  };

  // Alvos do próximo "Aprimorar": as fotos marcadas; sem marcação, a foto em foco.
  const alvos = marcadas.length ? marcadas.filter((id) => porId.has(id)) : foco ? [foco.id] : [];

  const gerar = async () => {
    if (!alvos.length || gerando || (!preset && !pedido.trim())) return;
    setGerando(true);
    setAviso(null);
    const nome = [listaPresets.find((p) => p.id === preset)?.nome, pedido.trim()].filter(Boolean).join(" · ") || "Ajuste";
    const fila = [...alvos];
    setStatus((s) => ({ ...s, ...Object.fromEntries(fila.map((id) => [id, "fila" as Status])) }));
    let ok = 0;
    let ultimoErro = "";
    for (const id of fila) {
      const f = porId.get(id);
      if (!f) continue;
      setStatus((s) => ({ ...s, [id]: "gerando" }));
      try {
        const atual = versaoAtiva(id);
        const base = refinarSobre && atual ? atual.imagem : f.file_url;
        const r = await chamarPainel<{ imagem: string }>("/painel/studio/aprimorar", {
          method: "POST",
          timeoutMs: 200000,
          body: JSON.stringify({ imagem: base, preset, instrucao: pedido.trim() }),
        });
        const v: Versao = { id: uid(), imagem: r.imagem, pedido: nome, em: Date.now() };
        setVersoes((vs) => ({ ...vs, [id]: [v, ...(vs[id] || [])] }));
        setAtivas((a) => ({ ...a, [id]: v.id }));
        setStatus((s) => ({ ...s, [id]: "ok" }));
        setErros((e) => {
          const { [id]: _, ...resto } = e;
          return resto;
        });
        ok++;
      } catch (e) {
        ultimoErro = e instanceof Error ? e.message : "Não foi possível aprimorar agora.";
        setStatus((s) => ({ ...s, [id]: "erro" }));
        setErros((er) => ({ ...er, [id]: ultimoErro }));
      }
    }
    if (!foco || !fila.includes(foco.id)) setFoco(porId.get(fila[0]) || foco);
    setPedido("");
    setGerando(false);
    if (fila.length > 1) setAviso({ tipo: ok === fila.length ? "ok" : "erro", texto: `${ok} de ${fila.length} fotos aprimoradas.${ok < fila.length ? " As que falharam estão marcadas; tente de novo." : ""}` });
    else if (!ok) setAviso({ tipo: "erro", texto: ultimoErro || "Não foi possível aprimorar agora." });
  };

  /** Publica a versão ativa de uma foto. Devolve true quando deu certo. */
  const publicarUma = async (id: string): Promise<boolean> => {
    const f = porId.get(id);
    const v = versaoAtiva(id);
    if (!f || !v || !imovel || !user) return false;
    const blob = await dataUrlParaBlob(v.imagem);
    const caminho = `studio/${imovel.id}/${Date.now()}-${uid()}.jpg`;
    const up = await supabase.storage.from("property-images").upload(caminho, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
    if (up.error) throw new Error(up.error.message);
    const url = supabase.storage.from("property-images").getPublicUrl(caminho).data.publicUrl;
    // 1) manifesto: a troca sobrevive à próxima sincronização do Imoview
    await gravarManifestoStudio(imovel.id, f.file_url, url, user.email || user.id);
    // 2) efeito imediato em listas e cards
    const upd = await supabase.from("property_images").update({ file_url: url }).eq("id", f.id);
    if (upd.error) throw new Error(upd.error.message);
    setVersoes((vs) => {
      const { [id]: _, ...resto } = vs;
      return resto;
    });
    setAtivas((a) => ({ ...a, [id]: null }));
    setStatus((s) => {
      const { [id]: _, ...resto } = s;
      return resto;
    });
    if (foco?.id === id) setFoco({ ...f, file_url: url });
    return true;
  };

  const publicar = async (ids: string[]) => {
    if (!ids.length) return;
    setPublicando(ids.length > 1 ? "todas" : ids[0]);
    setAviso(null);
    let ok = 0;
    try {
      for (const id of ids) if (await publicarUma(id)) ok++;
      setAviso({ tipo: "ok", texto: ok > 1 ? `${ok} fotos publicadas. Elas já aparecem no site para todos.` : "Foto publicada. Ela já aparece no site para todos." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: `Não foi possível publicar${ok ? ` (${ok} publicadas antes do erro)` : ""}: ${e instanceof Error ? e.message : "erro desconhecido"}. Confira se sua conta é da administração.` });
    } finally {
      setPublicando(null);
      fotos.refetch();
    }
  };

  const baixar = (id: string) => {
    const v = versaoAtiva(id);
    if (!v) return;
    const a = document.createElement("a");
    a.href = v.imagem;
    a.download = `mafuz-studio-${imovel?.external_id || imovel?.id}-${id.slice(0, 6)}.jpg`;
    a.click();
  };

  const podeGerar = alvos.length > 0 && (!!preset || !!pedido.trim()) && !gerando && !!GABI_BASE;
  const publicadas = fotos.data?.publicadas || new Set<string>();
  const capa = useMemo(() => listaFotos.find((f) => f.is_cover) || listaFotos[0], [listaFotos]);
  const focoAtual = foco ? porId.get(foco.id) || foco : null;
  const ativaFoco = focoAtual ? versaoAtiva(focoAtual.id) : null;
  const prontas = listaFotos.filter((f) => versaoAtiva(f.id)).map((f) => f.id);
  const trabalhadas = listaFotos.filter((f) => status[f.id] || (versoes[f.id] || []).length);
  const emFila = Object.values(status).filter((s) => s === "fila" || s === "gerando").length;
  const feitas = Object.values(status).filter((s) => s === "ok" || s === "erro").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-xl text-sm text-muted-foreground">Aprimore as fotos dos imóveis com IA, uma ou várias de uma vez. Compare antes e depois e publique para todo o sistema.</p>
        {!GABI_BASE && <p className="border border-amber-500/40 bg-amber-500/5 px-4 py-2 text-xs">Servidor da Gabi não configurado neste site (VITE_GABI_API_URL).</p>}
      </div>

      {/* Filtros do estoque (mesmos de Painel › Estoque), retráteis */}
      <BarraFiltrosEstoque f={filtros} total={estoque.data?.quantidade ?? null} atualizando={estoque.isFetching} />

      <div className="grid gap-px border border-border bg-border xl:grid-cols-[300px_minmax(0,1fr)]">
        {/* 1. Imóvel */}
        <aside className="flex max-h-[78vh] min-h-[420px] flex-col bg-background">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">1 · Imóvel</p>
            {estoque.isFetching && <span className="text-[10px] text-muted-foreground">carregando…</span>}
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
            {listaImoveis.map((i) => (
              <li key={i.id}>
                <button
                  data-studio-imovel
                  onClick={() => escolherImovel(i)}
                  className={`grid w-full grid-cols-[56px_minmax(0,1fr)] items-center gap-3 px-3 py-2 text-left ${imovel?.id === i.id ? "bg-muted" : "hover:bg-muted/50"}`}
                >
                  <span className="block h-10 w-14 overflow-hidden bg-muted">
                    {i.capa && <img src={imagemCdn(i.capa, 120)} onError={(e) => { if (i.capa && e.currentTarget.src !== i.capa) e.currentTarget.src = i.capa; }} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] leading-snug">{i.title}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{[i.external_id && `Cód. ${i.external_id}`, i.neighborhood, i.preco].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
            {estoque.data && !listaImoveis.length && <li className="px-4 py-6 text-sm text-muted-foreground">Nenhum imóvel com esses filtros.</li>}
            {estoque.error && <li className="px-4 py-6 text-sm text-muted-foreground">Não foi possível carregar o estoque.</li>}
          </ul>
          {totalPaginas > 1 && (
            <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
              <button onClick={() => setPagina((p) => Math.max(1, p - 1))} disabled={pagina <= 1} className="px-2 py-1 hover:text-foreground disabled:opacity-30">
                Anterior
              </button>
              <span className="tabular-nums">
                {pagina} de {totalPaginas}
              </span>
              <button onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))} disabled={pagina >= totalPaginas} className="px-2 py-1 hover:text-foreground disabled:opacity-30">
                Próxima
              </button>
            </div>
          )}
        </aside>

        <section className="min-w-0 bg-background">
          {!imovel ? (
            <div className="flex h-full min-h-[420px] flex-col items-center justify-center px-6 text-center">
              <IconeStudio size={34} traco={0.9} />
              <p className="mt-5 font-italico text-2xl italic">Escolha um imóvel para começar.</p>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">Use a busca e os filtros acima para encontrar pelo código, bairro, tipo ou faixa de valor.</p>
            </div>
          ) : (
            <div className="space-y-6 p-4 md:p-6">
              {/* 2. Fotos */}
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <p className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                    2 · Fotos {marcadas.length > 0 && <span className="text-foreground">· {marcadas.length} marcada{marcadas.length > 1 ? "s" : ""}</span>}
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="hidden truncate md:inline">{imovel.title}</span>
                    {listaFotos.length > 1 && (
                      <button onClick={() => setMarcadas(marcadas.length === listaFotos.length ? [] : listaFotos.map((f) => f.id))} className="underline-offset-4 hover:text-foreground hover:underline">
                        {marcadas.length === listaFotos.length ? "Desmarcar todas" : "Marcar todas"}
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">Clique para ver. Marque a caixa (ou Ctrl/Cmd + clique) para aprimorar várias de uma vez.</p>
                <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
                  {listaFotos.map((f) => {
                    const marcada = marcadas.includes(f.id);
                    const st = status[f.id];
                    return (
                      <div key={f.id} className={`relative h-20 w-28 shrink-0 overflow-hidden border-2 ${focoAtual?.id === f.id ? "border-foreground" : marcada ? "border-foreground/50" : "border-transparent"}`}>
                        <button data-studio-foto onClick={(e) => tocarFoto(f, e.metaKey || e.ctrlKey)} className={`block h-full w-full ${focoAtual?.id === f.id || marcada ? "" : "opacity-75 hover:opacity-100"}`} aria-label="Ver foto">
                          <img src={versaoAtiva(f.id)?.imagem || f.file_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                        </button>
                        <label className="absolute left-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center bg-black/55" title="Marcar para aprimorar">
                          <input id={`studio-marcar-${f.id}`} type="checkbox" checked={marcada} onChange={() => alternarMarcada(f.id)} className="h-3.5 w-3.5 accent-white" aria-label="Marcar foto" />
                        </label>
                        {publicadas.has(f.file_url) && <span className="absolute bottom-0 left-0 bg-foreground px-1.5 py-0.5 font-display text-[8px] uppercase tracking-[0.16em] text-background">Studio</span>}
                        {f.id === capa?.id && <span className="absolute right-0 top-0 bg-black/60 px-1.5 py-0.5 font-display text-[8px] uppercase tracking-[0.16em] text-white">Capa</span>}
                        {st && (
                          <span className={`absolute bottom-0 right-0 px-1.5 py-0.5 text-[9px] text-white ${st === "erro" ? "bg-red-600" : st === "ok" ? "bg-emerald-700" : "bg-black/70"}`}>
                            {st === "fila" ? "na fila" : st === "gerando" ? "gerando" : st === "ok" ? "pronta" : "falhou"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {fotos.data && !listaFotos.length && <p className="text-sm text-muted-foreground">Este imóvel não tem fotos no site.</p>}
                </div>
              </div>

              <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_320px]">
                <div className="space-y-3">
                  {focoAtual ? (
                    <>
                      {ativaFoco ? <AntesDepois antes={focoAtual.file_url} depois={ativaFoco.imagem} /> : <img src={focoAtual.file_url} alt="Foto original" className="aspect-[3/2] w-full bg-muted object-cover" />}
                      {(versoes[focoAtual.id] || []).length > 0 && (
                        <div className="flex gap-2 overflow-x-auto">
                          {(versoes[focoAtual.id] || []).map((v, i, arr) => (
                            <button key={v.id} onClick={() => setAtivas((a) => ({ ...a, [focoAtual.id]: v.id }))} title={v.pedido} className={`relative h-14 w-20 shrink-0 overflow-hidden border-2 ${ativaFoco?.id === v.id ? "border-foreground" : "border-transparent opacity-70"}`}>
                              <img src={v.imagem} alt="" className="h-full w-full object-cover" />
                              <span className="absolute bottom-0 left-0 bg-black/60 px-1 text-[9px] text-white">v{arr.length - i}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {erros[focoAtual.id] && <p className="border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">{erros[focoAtual.id]}</p>}
                      {ativaFoco && (
                        <div className="flex flex-wrap gap-2">
                          <button onClick={() => publicar([focoAtual.id])} disabled={!!publicando} className="h-11 bg-foreground px-6 font-display text-[10px] uppercase tracking-[0.24em] text-background disabled:opacity-40">
                            {publicando === focoAtual.id ? "Publicando" : "Publicar esta"}
                          </button>
                          <button onClick={() => baixar(focoAtual.id)} className="h-11 border border-border px-5 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground">
                            Baixar
                          </button>
                          <button onClick={() => setAtivas((a) => ({ ...a, [focoAtual.id]: null }))} className="h-11 px-3 text-xs text-muted-foreground hover:text-foreground">
                            Ver original
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex aspect-[3/2] w-full items-center justify-center bg-muted/40 px-6 text-center text-sm text-muted-foreground">Clique em uma foto para ver em tamanho grande, ou marque várias e escolha o ajuste.</div>
                  )}

                  {/* Resultados do lote */}
                  {trabalhadas.length > 1 && (
                    <div className="border border-border">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                        <span className="font-display text-[10px] uppercase tracking-[0.22em]">
                          Lote · {gerando ? `${feitas} de ${feitas + emFila}` : `${prontas.length} pronta${prontas.length === 1 ? "" : "s"}`}
                        </span>
                        {prontas.length > 1 && !gerando && (
                          <button onClick={() => publicar(prontas)} disabled={!!publicando} className="h-8 bg-foreground px-4 font-display text-[9px] uppercase tracking-[0.22em] text-background disabled:opacity-40">
                            {publicando === "todas" ? "Publicando" : `Publicar todas (${prontas.length})`}
                          </button>
                        )}
                      </div>
                      <ul className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3 lg:grid-cols-4">
                        {trabalhadas.map((f) => {
                          const v = versaoAtiva(f.id);
                          const st = status[f.id];
                          return (
                            <li key={f.id} className="bg-background">
                              <button onClick={() => setFoco(f)} className={`block w-full text-left ${focoAtual?.id === f.id ? "outline outline-2 -outline-offset-2 outline-foreground" : ""}`}>
                                <span className="grid grid-cols-2 gap-px">
                                  <img src={f.file_url} alt="Antes" className="aspect-[4/3] w-full object-cover opacity-80" loading="lazy" />
                                  {v ? <img src={v.imagem} alt="Depois" className="aspect-[4/3] w-full object-cover" /> : <span className="flex aspect-[4/3] items-center justify-center bg-muted text-[10px] text-muted-foreground">{st === "erro" ? "falhou" : st === "gerando" ? "gerando…" : "na fila"}</span>}
                                </span>
                                <span className="block truncate px-2 py-1 text-[10px] text-muted-foreground">{v ? v.pedido : erros[f.id] || " "}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {aviso && <p className={`border px-4 py-3 text-sm ${aviso.tipo === "ok" ? "border-emerald-600/40 bg-emerald-500/5" : "border-red-500/40 bg-red-500/5"}`}>{aviso.texto}</p>}
                </div>

                {/* 3. Ajuste */}
                <div className="space-y-4">
                  <p className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">3 · Ajuste</p>
                  <div className="grid grid-cols-2 gap-px border border-border bg-border">
                    {listaPresets.map((p) => (
                      <button key={p.id} onClick={() => setPreset(preset === p.id ? null : p.id)} title={p.descricao} className={`px-3 py-3 text-left ${preset === p.id ? "bg-foreground text-background" : "bg-background hover:bg-muted"}`}>
                        <span className="block text-[13px]">{p.nome}</span>
                        <span className={`mt-1 block text-[11px] leading-snug ${preset === p.id ? "text-background/70" : "text-muted-foreground"}`}>{p.descricao}</span>
                      </button>
                    ))}
                  </div>
                  <div className="border border-border focus-within:border-foreground">
                    <textarea
                      id="studio-pedido"
                      value={pedido}
                      onChange={(e) => setPedido(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          gerar();
                        }
                      }}
                      rows={3}
                      placeholder="Escreva o que você quer. Ex.: deixe a piscina mais azul e tire o carro da garagem."
                      className="w-full resize-none bg-transparent px-3 py-3 text-sm focus:outline-none"
                    />
                    <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
                      <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <input id="studio-refinar" type="checkbox" checked={refinarSobre} disabled={!prontas.length} onChange={(e) => setRefinarSobre(e.target.checked)} />
                        Refinar a versão atual
                      </label>
                      <button onClick={gerar} disabled={!podeGerar} aria-label="Aprimorar fotos" className="flex h-9 items-center gap-2 bg-foreground px-4 font-display text-[10px] uppercase tracking-[0.2em] text-background disabled:opacity-25">
                        {gerando ? "Gerando" : alvos.length > 1 ? `Aprimorar ${alvos.length}` : "Aprimorar"} <IconeEnviar size={13} />
                      </button>
                    </div>
                  </div>
                  {!alvos.length && <p className="text-xs text-muted-foreground">Clique em uma foto ou marque várias para aprimorar.</p>}
                  {gerando && <p className="text-xs text-muted-foreground">A IA está trabalhando. Cada foto leva de 30 segundos a 1 minuto e meio; elas são feitas uma após a outra.</p>}
                  <p className="text-[11px] leading-relaxed text-muted-foreground">A IA preserva arquitetura, planta, materiais e enquadramento. Revise sempre antes de publicar. A original fica guardada.</p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default StudioFotos;
