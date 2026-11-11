import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { fetchPublishedProperties } from "@/lib/dbProperty";
import type { Property } from "@/data/properties";
import { linkGabi } from "@/lib/mensagensGabi";
import SmartImage from "@/components/SmartImage";
import {
  IconeArea, IconeBanheiros, IconeBusca, IconeComparar, IconeFechar, IconeQuartos, IconeSuites, IconeVagas, IconeWhatsApp,
} from "@/components/icones/IconesMafuz";

/**
 * Comparador lado a lado: até 3 imóveis em colunas com fio de 1 px.
 * Escolhe entre os destaques ou busca por código, bairro ou condomínio.
 * No fim, manda a comparação para a Gabi no WhatsApp.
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

  // Recupera o que o visitante já tinha marcado para comparar.
  useEffect(() => {
    if (!aberto) return;
    const ids = lerComparacao();
    const conhecidos = sugestoes.filter((p) => ids.includes(p.id));
    setEscolhidos((atual) => (atual.length ? atual : conhecidos.slice(0, LIMITE)));
  }, [aberto, sugestoes]);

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

  const lista = busca.trim().length >= 2 ? resultados : sugestoes;

  return (
    <AnimatePresence>
      {aberto && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Comparar imóveis"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] overflow-y-auto bg-background"
          data-lenis-prevent
        >
          <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur-sm">
            <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 md:h-20 md:px-8 lg:px-12">
              <div className="flex items-center gap-3">
                <IconeComparar size={20} />
                <span className="font-display text-[11px] uppercase tracking-[0.3em]">Comparar imóveis · {escolhidos.length}/{LIMITE}</span>
              </div>
              <button onClick={onFechar} aria-label="Fechar comparador" className="flex h-10 w-10 items-center justify-center border border-border hover:border-foreground">
                <IconeFechar size={16} />
              </button>
            </div>
          </div>

          <div className="mx-auto max-w-[1440px] px-4 py-8 md:px-8 md:py-12 lg:px-12">
            {/* Tabela */}
            <div className="overflow-x-auto">
              <div className="grid min-w-[680px] grid-cols-[150px_repeat(3,minmax(0,1fr))] border-t border-foreground">
                <div className="border-b border-border py-4 pr-4 font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Imóvel</div>
                {Array.from({ length: LIMITE }).map((_, i) => {
                  const p = escolhidos[i];
                  return (
                    <div key={i} className="border-b border-l border-border p-3 md:p-4">
                      {p ? (
                        <div>
                          <div className="relative aspect-[4/3] overflow-hidden bg-stone">
                            <SmartImage src={p.image} alt={p.title} wrapperClassName="h-full w-full" className="h-full w-full object-cover" />
                            <button onClick={() => alternar(p)} aria-label={`Tirar ${p.title} da comparação`} className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center bg-background/90 hover:bg-background">
                              <IconeFechar size={13} />
                            </button>
                          </div>
                          <p className="mt-3 font-display text-[9px] uppercase tracking-[0.24em] text-muted-foreground">{p.code ? `Cód. ${p.code}` : ""}</p>
                          <Link to={`/imovel/${p.id}`} onClick={onFechar} className="mt-1 line-clamp-2 block font-display text-sm uppercase leading-snug tracking-[0.06em] hover:underline">
                            {p.title}
                          </Link>
                        </div>
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center border border-dashed border-border text-center text-xs text-muted-foreground">
                          Escolha abaixo
                        </div>
                      )}
                    </div>
                  );
                })}
                {LINHAS.map((l) => (
                  <div key={l.rotulo} className="contents">
                    <div className="flex items-center gap-2 border-b border-border py-3.5 pr-4 text-sm text-muted-foreground">
                      {l.Icone && <l.Icone size={15} />} {l.rotulo}
                    </div>
                    {Array.from({ length: LIMITE }).map((_, i) => {
                      const p = escolhidos[i];
                      const destaque = p && melhor[l.rotulo] === p.id;
                      return (
                        <div key={i} className={`border-b border-l border-border px-4 py-3.5 text-sm tabular-nums ${destaque ? "bg-foreground text-background" : ""}`}>
                          {p ? l.valor(p) : ""}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            {escolhidos.length >= 2 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs text-muted-foreground">Em destaque, o melhor valor de cada linha.</p>
                <a href={linkGabi(mensagem)} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-3 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.22em] text-background">
                  <IconeWhatsApp size={16} /> Enviar comparação para a Gabi
                </a>
              </div>
            )}

            {/* Escolha */}
            <div className="mt-14">
              <label htmlFor="comparar-busca" className="font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                Escolher imóveis
              </label>
              <div className="mt-3 flex items-center gap-3 border border-border px-4 focus-within:border-foreground">
                <IconeBusca size={16} className="text-muted-foreground" />
                <input
                  id="comparar-busca"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Código, bairro ou condomínio"
                  className="h-12 flex-1 bg-transparent text-[15px] focus:outline-none"
                />
                {buscando && <span className="text-xs text-muted-foreground">buscando</span>}
              </div>
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {lista.map((p) => {
                  const marcado = escolhidos.some((x) => x.id === p.id);
                  return (
                    <button
                      key={p.id}
                      onClick={() => alternar(p)}
                      disabled={!marcado && escolhidos.length >= LIMITE}
                      aria-pressed={marcado}
                      className={`group text-left transition-opacity disabled:opacity-35 ${marcado ? "" : ""}`}
                    >
                      <span className={`relative block aspect-[4/5] overflow-hidden bg-stone ${marcado ? "outline outline-2 outline-offset-2 outline-foreground" : ""}`}>
                        <SmartImage src={p.image} alt={p.title} wrapperClassName="h-full w-full" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                        <span className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center text-xs ${marcado ? "bg-foreground text-background" : "bg-background/90"}`}>
                          {marcado ? escolhidos.findIndex((x) => x.id === p.id) + 1 : "+"}
                        </span>
                      </span>
                      <span className="mt-2 block truncate text-xs text-muted-foreground">{(p.location || "").split(",")[0]}</span>
                      <span className="block truncate text-sm">{p.price}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default Comparador;
