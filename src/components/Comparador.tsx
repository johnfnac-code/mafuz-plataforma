import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { fetchDbProperty, fetchPublishedProperties, isUuid } from "@/lib/dbProperty";
import type { Property } from "@/data/properties";
import { linkGabi } from "@/lib/mensagensGabi";
import SmartImage from "@/components/SmartImage";
import {
  IconeArea, IconeBanheiros, IconeBusca, IconeComparar, IconeFechar, IconeQuartos, IconeSuites, IconeVagas, IconeWhatsApp,
} from "@/components/icones/IconesMafuz";

/**
 * Comparador lado a lado num cartão flutuante que cabe numa tela só: até 3 imóveis
 * em colunas enxutas, o melhor valor de cada linha marcado, e a escolha numa faixa
 * horizontal dentro do próprio cartão (busca por código, bairro ou condomínio).
 * No celular o cartão sobe de baixo. No fim, manda a comparação para a Gabi.
 */
const LIMITE = 3;
const CHAVE = "mfz-comparar";

export const lerComparacao = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) || "[]");
  } catch {
    return [];
  }
};
const gravar = (ids: string[]) => {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(ids.slice(0, LIMITE)));
  } catch {
    /* privado */
  }
};
export const adicionarAComparacao = (id: string) => {
  const ids = lerComparacao().filter((x) => x !== id);
  gravar([id, ...ids]);
};

const brl = (v: number) => (v ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v) : "Sob consulta");

type Linha = { rotulo: string; Icone?: typeof IconeArea; valor: (p: Property) => string; num?: (p: Property) => number; menorMelhor?: boolean };

const LINHAS: Linha[] = [
  { rotulo: "Preço", valor: (p) => p.price || brl(p.priceValue), num: (p) => p.priceValue, menorMelhor: true },
  { rotulo: "Preço por m²", valor: (p) => (p.priceValue && p.area ? brl(p.priceValue / p.area) : "·"), num: (p) => (p.priceValue && p.area ? p.priceValue / p.area : 0), menorMelhor: true },
  { rotulo: "Área", Icone: IconeArea, valor: (p) => (p.area ? `${Math.round(p.area).toLocaleString("pt-BR")} m²` : "·"), num: (p) => p.area },
  { rotulo: "Quartos", Icone: IconeQuartos, valor: (p) => String(p.bedrooms || "·"), num: (p) => p.bedrooms },
  { rotulo: "Suítes", Icone: IconeSuites, valor: (p) => String(p.suites || "·"), num: (p) => p.suites },
  { rotulo: "Banheiros", Icone: IconeBanheiros, valor: (p) => String(p.bathrooms || "·"), num: (p) => p.bathrooms },
  { rotulo: "Vagas", Icone: IconeVagas, valor: (p) => String(p.garages || "·"), num: (p) => p.garages },
  { rotulo: "Bairro", valor: (p) => (p.location || "").split(",")[0] || "·" },
];

const Comparador = ({ aberto, onFechar, sugestoes = [] }: { aberto: boolean; onFechar: () => void; sugestoes?: Property[] }) => {
  const [escolhidos, setEscolhidos] = useState<Property[]>([]);
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<Property[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  const [parecidos, setParecidos] = useState<Property[]>([]);

  // Recupera o que o visitante já tinha marcado para comparar.
  useEffect(() => {
    if (!aberto) return;
    const ids = lerComparacao();
    const conhecidos = sugestoes.filter((p) => ids.includes(p.id));
    // Os que o visitante marcou em outras fichas vêm do banco.
    const faltam = ids.filter((id) => !conhecidos.some((p) => p.id === id) && isUuid(id)).slice(0, LIMITE);
    Promise.all(faltam.map((id) => fetchDbProperty(id).catch(() => null))).then((extras) => {
      const todos = ids.map((id) => [...conhecidos, ...(extras.filter(Boolean) as Property[])].find((p) => p.id === id)).filter(Boolean) as Property[];
      setEscolhidos((atual) => (atual.length > 1 ? atual : todos.slice(0, LIMITE)));
    });
  }, [aberto, sugestoes]);

  // Sem busca, a faixa já mostra imóveis parecidos: mesmo bairro e, se faltar, a mesma cidade.
  useEffect(() => {
    if (!aberto) return;
    const base = escolhidos[0] || sugestoes[0];
    const bairro = (base?.location || "").split(",")[0]?.trim();
    const termo = bairro || base?.city || "";
    fetchPublishedProperties({ from: 0, to: 15, filters: termo ? { search: termo } : {} })
      .then(async ({ items }) => {
        if (items.length >= 6 || !base?.city) return items;
        const mais = await fetchPublishedProperties({ from: 0, to: 15, filters: { search: base.city } }).then((r) => r.items).catch(() => []);
        return [...items, ...mais.filter((m) => !items.some((i) => i.id === m.id))];
      })
      .then((items) => setParecidos(items.filter((p) => p.id !== base?.id)))
      .catch(() => setParecidos([]));
  }, [aberto, escolhidos[0]?.id, sugestoes]);

  useEffect(() => {
    document.documentElement.style.overflow = aberto ? "hidden" : "";
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => {
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", esc);
    };
  }, [aberto, onFechar]);

  useEffect(() => {
    const q = busca.trim();
    if (q.length < 2) {
      setResultados([]);
      return;
    }
    setBuscando(true);
    const t = setTimeout(() => {
      fetchPublishedProperties({ from: 0, to: 11, filters: { search: q } })
        .then(({ items }) => setResultados(items))
        .catch(() => setResultados([]))
        .finally(() => setBuscando(false));
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  const alternar = (p: Property) => {
    setEscolhidos((atual) => {
      const tem = atual.some((x) => x.id === p.id);
      const novo = tem ? atual.filter((x) => x.id !== p.id) : atual.length >= LIMITE ? atual : [...atual, p];
      gravar(novo.map((x) => x.id));
      return novo;
    });
  };

  const melhor = useMemo(() => {
    const m: Record<string, string> = {};
    if (escolhidos.length < 2) return m;
    for (const l of LINHAS) {
      if (!l.num) continue;
      const vals = escolhidos.map((p) => l.num!(p)).filter((v) => v > 0);
      if (vals.length < 2) continue;
      const alvo = l.menorMelhor ? Math.min(...vals) : Math.max(...vals);
      const vencedor = escolhidos.find((p) => l.num!(p) === alvo);
      if (vencedor && vals.filter((v) => v === alvo).length === 1) m[l.rotulo] = vencedor.id;
    }
    return m;
  }, [escolhidos]);

  const mensagem = `Olá, Gabi! Vim pelo site da Mafuz e estou comparando estes imóveis:\n${escolhidos
    .map((p) => `• ${p.code ? `Código ${p.code}` : p.title} · ${(p.location || "").split(",")[0]} · ${p.price}`)
    .join("\n")}\nPode me ajudar a decidir?`;

  const lista = (busca.trim().length >= 2 ? resultados : [...sugestoes, ...parecidos]).filter((p) => !escolhidos.some((x) => x.id === p.id));
  // A faixa de escolha aparece sozinha enquanto há menos de 2 imóveis; depois, só quando pedida.
  const mostrarEscolha = escolhendo || escolhidos.length < 2;

  return (
    <AnimatePresence>
      {aberto && (
        <motion.div
          key="fundo"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onFechar}
          className="fixed inset-0 z-[80] flex items-end justify-center bg-obsidian/45 backdrop-blur-[6px] sm:items-center sm:p-6"
          data-lenis-prevent
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="comparador-titulo"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.98 }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            className="flex max-h-[92dvh] w-full max-w-[980px] flex-col overflow-hidden rounded-t-[22px] border border-border bg-background sm:rounded-[22px] shadow-[0_40px_80px_-30px_hsla(60,3%,7%,0.45)] sm:max-h-[88dvh]"
          >
            {/* Cabeçalho */}
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5">
                <IconeComparar size={17} />
                <h2 id="comparador-titulo" className="font-display text-[11px] uppercase tracking-[0.26em]">Comparar imóveis</h2>
                <span className="font-display text-[10px] tabular-nums text-muted-foreground">{escolhidos.length}/{LIMITE}</span>
              </div>
              <button onClick={onFechar} aria-label="Fechar comparador" className="flex h-9 w-9 items-center justify-center border border-border hover:border-foreground">
                <IconeFechar size={14} />
              </button>
            </div>

            {/* Tabela: rola por dentro só se a tela for baixa demais */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="grid grid-cols-[76px_repeat(3,minmax(0,1fr))] sm:grid-cols-[120px_repeat(3,minmax(0,1fr))]">
                <div className="border-b border-border" />
                {Array.from({ length: LIMITE }).map((_, i) => {
                  const p = escolhidos[i];
                  return (
                    <div key={i} className="border-b border-l border-border p-2 sm:p-3">
                      {p ? (
                        <div className="group">
                          <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-stone">
                            <SmartImage src={p.image} alt={p.title} wrapperClassName="h-full w-full" className="h-full w-full object-cover" />
                            <button onClick={() => alternar(p)} aria-label={`Tirar ${p.title} da comparação`} className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center bg-background/90 hover:bg-background">
                              <IconeFechar size={11} />
                            </button>
                          </div>
                          <Link to={`/imovel/${p.id}`} onClick={onFechar} className="mt-2 block truncate text-[13px] font-medium leading-snug hover:underline" title={p.title}>
                            {(p.location || "").split(",")[0] || p.title}
                          </Link>
                          <p className="truncate font-display text-[9px] uppercase tracking-[0.2em] text-muted-foreground">{p.code ? `Cód. ${p.code}` : p.type || ""}</p>
                        </div>
                      ) : (
                        <button
                          onClick={() => setEscolhendo(true)}
                          className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
                        >
                          <span className="text-lg leading-none">+</span>
                          <span className="font-display text-[9px] uppercase tracking-[0.2em]">Adicionar</span>
                        </button>
                      )}
                    </div>
                  );
                })}
                {LINHAS.map((l) => (
                  <div key={l.rotulo} className="contents">
                    <div className="flex items-center gap-1.5 border-b border-border px-2 py-2 text-[11px] text-muted-foreground sm:px-3 sm:text-xs">
                      {l.Icone && <l.Icone size={13} className="hidden sm:block" />} {l.rotulo}
                    </div>
                    {Array.from({ length: LIMITE }).map((_, i) => {
                      const p = escolhidos[i];
                      const destaque = p && melhor[l.rotulo] === p.id;
                      return (
                        <div
                          key={i}
                          className={`flex items-center gap-1.5 border-b border-l border-border px-2 py-2 text-[12px] tabular-nums sm:px-3 sm:text-[13px] ${destaque ? "font-semibold text-foreground" : "text-foreground/85"}`}
                        >
                          {p ? <span className="truncate">{l.valor(p)}</span> : null}
                          {destaque && (
                            <span className="ml-auto shrink-0 bg-foreground px-1.5 py-0.5 font-display text-[8px] uppercase tracking-[0.16em] text-background" title="Melhor valor desta linha">
                              Melhor
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Escolha: faixa horizontal, sempre dentro do cartão */}
            <AnimatePresence initial={false}>
              {mostrarEscolha && (
                <motion.div
                  key="escolha"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden border-t border-border bg-secondary/40"
                >
                  <div className="px-4 pb-3 pt-3 sm:px-5">
                    <div className="flex items-center gap-2 border border-border bg-background px-3 focus-within:border-foreground">
                      <IconeBusca size={14} className="text-muted-foreground" />
                      <label htmlFor="comparar-busca" className="sr-only">Buscar imóvel para comparar</label>
                      <input
                        id="comparar-busca"
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                        placeholder={escolhidos.length >= LIMITE ? "Tire um imóvel para trocar" : "Código, bairro ou condomínio"}
                        disabled={escolhidos.length >= LIMITE}
                        className="h-10 flex-1 bg-transparent text-sm focus:outline-none disabled:opacity-60"
                      />
                      {buscando && <span className="text-[11px] text-muted-foreground">buscando</span>}
                    </div>
                    <div className="mt-2.5 flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
                      {lista.length === 0 ? (
                        <p className="py-3 text-xs text-muted-foreground">{busca.trim().length >= 2 && !buscando ? "Nenhum imóvel com essa busca." : "Carregando sugestões parecidas."}</p>
                      ) : (
                        lista.slice(0, 12).map((p) => (
                          <button
                            key={p.id}
                            onClick={() => alternar(p)}
                            disabled={escolhidos.length >= LIMITE}
                            className="group w-[118px] shrink-0 text-left disabled:opacity-35"
                          >
                            <span className="relative block aspect-[4/3] overflow-hidden rounded-lg bg-stone">
                              <SmartImage src={p.image} alt={p.title} wrapperClassName="h-full w-full" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                              <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center bg-background/90 text-xs">+</span>
                            </span>
                            <span className="mt-1 block truncate text-[11px] text-muted-foreground">{(p.location || "").split(",")[0]}</span>
                            <span className="block truncate text-xs font-medium">{p.price}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Rodapé */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
              {escolhidos.length >= 2 ? (
                <button onClick={() => setEscolhendo((v) => !v)} className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  {mostrarEscolha ? "Esconder a escolha" : "Trocar imóveis"}
                </button>
              ) : (
                <p className="text-xs text-muted-foreground">Escolha mais {2 - escolhidos.length} {escolhidos.length === 1 ? "imóvel" : "imóveis"} na faixa acima.</p>
              )}
              <a
                href={escolhidos.length >= 2 ? linkGabi(mensagem) : undefined}
                aria-disabled={escolhidos.length < 2}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex h-10 items-center gap-2.5 rounded-full bg-foreground px-5 font-display text-[10px] uppercase tracking-[0.2em] text-background ${escolhidos.length < 2 ? "pointer-events-none opacity-40" : "hover:bg-graphite"}`}
              >
                <IconeWhatsApp size={14} /> Pedir ajuda à Gabi
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default Comparador;
