import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowUp, Building2, ChevronDown, Home, LandPlot, MapPin, Search, Sparkles, Store, Warehouse, X } from "lucide-react";
import { MafuzMonogram } from "@/components/BrandLogo";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fetchPublishedNeighborhoods, fetchPublishedProperties } from "@/lib/dbProperty";
import { publicarFiltros } from "@/lib/filtrosHome";
import { BRAND_AI_NAME } from "@/lib/brand";
import {
  AREA_MAX,
  AREA_MIN,
  DEFAULT_FILTERS,
  PRICE_MAX,
  PRICE_MIN,
  filtersToQuery,
  filtersToSearchParams,
  type Purpose,
  type UnifiedFilters,
} from "@/lib/propertyFilters";

/**
 * Console de busca da home, que sobe sobre o vídeo.
 *
 * Em cima, a conversa com a Gabi IA: ela se apresenta digitando, o campo mostra
 * exemplos que se escrevem sozinhos, e o envio abre a Gabi com a pergunta.
 * Embaixo, os filtros em uma barra só: finalidade, tipo, região com busca
 * inteligente, valor, área e cômodos, com a contagem ao vivo da carteira.
 */

const TIPOS = [
  { value: "all", label: "Todos", icon: Sparkles },
  { value: "house", label: "Casa", icon: Home },
  { value: "apartment", label: "Apartamento", icon: Building2 },
  { value: "penthouse", label: "Cobertura", icon: Warehouse },
  { value: "land", label: "Lote", icon: LandPlot },
  { value: "commercial", label: "Comercial", icon: Store },
];

const CIDADES = ["Nova Lima", "Belo Horizonte", "Lagoa Santa", "Vespasiano", "Brumadinho"];
const PRECOS_VENDA = [0, 500_000, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000, PRICE_MAX];
const PRECOS_ALUGUEL = [0, 3_000, 5_000, 8_000, 12_000, 20_000, 30_000, PRICE_MAX];
const AREAS = [AREA_MIN, 80, 150, 250, 400, 600, 1000, AREA_MAX];
const COMODOS = [0, 1, 2, 3, 4, 5];

const EXEMPLOS = [
  "Casa com piscina no Alphaville até 4 milhões",
  "Apartamento de 4 suítes perto da Savassi",
  "Cobertura com vista no Vila da Serra",
  "Quanto custa o m² no Belvedere?",
  "Lote plano em condomínio em Lagoa Santa",
];

const SAUDACAO = "Olá, eu sou a Gabi. Me conte o imóvel que você imagina.";

const semAcento = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const brl = (n: number) =>
  n >= 1_000_000
    ? `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`
    : n >= 1000
      ? `R$ ${(n / 1000).toLocaleString("pt-BR")} mil`
      : `R$ ${n}`;

/** Lê uma frase livre e devolve os filtros que ela contém, mais o que sobrou como região. */
export function interpretarBusca(texto: string): Partial<UnifiedFilters> & { regiao?: string } {
  const t = semAcento(texto);
  const out: Partial<UnifiedFilters> & { regiao?: string } = {};
  let resto = ` ${t} `;
  const tirar = (re: RegExp) => {
    resto = resto.replace(re, " ");
  };

  if (/\b(alugar|aluguel|locacao|para alugar)\b/.test(t)) {
    out.purpose = "rent";
    tirar(/\b(alugar|aluguel|locacao|para alugar)\b/g);
  } else if (/\b(comprar|compra|venda|a venda)\b/.test(t)) {
    out.purpose = "sale";
    tirar(/\b(comprar|compra|venda|a venda)\b/g);
  }

  const tipos: [RegExp, string][] = [
    [/\b(cobertura|penthouse)\b/, "penthouse"],
    [/\b(apartamento|apto|ap)\b/, "apartment"],
    [/\b(casa|casas|sobrado)\b/, "house"],
    [/\b(lote|terreno)\b/, "land"],
    [/\b(sala|loja|comercial)\b/, "commercial"],
  ];
  for (const [re, v] of tipos) {
    if (re.test(t)) {
      out.type = v;
      tirar(new RegExp(re.source, "g"));
      break;
    }
  }

  const quartos = t.match(/(\d+)\s*(quartos?|qts?|dormitorios?|suites?)/);
  if (quartos) {
    out.bedrooms = Math.min(5, Number(quartos[1]));
    tirar(/(\d+)\s*(quartos?|qts?|dormitorios?|suites?)/g);
  }

  const area = t.match(/(\d{2,5})\s*(m2|m²|metros)/);
  if (area) {
    out.areaRange = [Number(area[1]), AREA_MAX];
    tirar(/(\d{2,5})\s*(m2|m²|metros)/g);
  }

  const preco = t.match(/ate\s*r?\$?\s*([\d.,]+)\s*(milhoes|milhao|mil|mi|k)?\b/);
  if (preco) {
    const n = Number(preco[1].replace(/\./g, "").replace(",", "."));
    const u = preco[2] || "";
    const mult = u === "mil" || u === "k" ? 1000 : /^mi/.test(u) ? 1_000_000 : 1;
    const v = n * mult;
    if (v > 0) out.priceRange = [PRICE_MIN, Math.min(PRICE_MAX, v)];
    tirar(/ate\s*r?\$?\s*([\d.,]+)\s*(milhoes|milhao|mil|mi|k)?\b/g);
  }

  const regiao = resto
    .replace(/\b(no|na|nos|nas|em|com|e|um|uma|para|quero|procuro|perto|bairro|condominio)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(de|da|do|dos|das)\s+/, "")
    .replace(/\s+(de|da|do|dos|das)$/, "");
  if (regiao.length >= 3) out.regiao = regiao;
  return out;
}

/* ───────────── Efeitos de digitação ───────────── */

/** Escreve um texto uma vez, letra a letra, quando `ativo` vira true. */
const useDigitarUmaVez = (texto: string, ativo: boolean, velocidade = 32) => {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!ativo) return;
    if (reduce) {
      setN(texto.length);
      return;
    }
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= texto.length) clearInterval(t);
    }, velocidade);
    return () => clearInterval(t);
  }, [ativo, texto, velocidade, reduce]);
  return texto.slice(0, n);
};

/** Placeholder vivo: digita um exemplo, segura, apaga e passa ao próximo. */
const usePlaceholderVivo = (frases: string[], pausado: boolean) => {
  const reduce = useReducedMotion();
  const [texto, setTexto] = useState("");
  useEffect(() => {
    if (pausado || reduce) return;
    let idx = 0;
    let pos = 0;
    let apagando = false;
    let t: ReturnType<typeof setTimeout>;
    const passo = () => {
      const alvo = frases[idx];
      if (!apagando) {
        pos += 1;
        setTexto(alvo.slice(0, pos));
        if (pos >= alvo.length) {
          apagando = true;
          t = setTimeout(passo, 2200);
          return;
        }
        t = setTimeout(passo, 42);
      } else {
        pos -= 1;
        setTexto(alvo.slice(0, pos));
        if (pos <= 0) {
          apagando = false;
          idx = (idx + 1) % frases.length;
          t = setTimeout(passo, 380);
          return;
        }
        t = setTimeout(passo, 18);
      }
    };
    t = setTimeout(passo, 900);
    return () => clearTimeout(t);
  }, [frases, pausado, reduce]);
  return reduce ? frases[0] : texto;
};

/* ───────────── Peças da barra de filtros ───────────── */

const Campo = ({
  rotulo,
  valor,
  ativo,
  children,
  largura = "w-[min(92vw,340px)]",
  className = "",
}: {
  rotulo: string;
  valor: string;
  ativo: boolean;
  children: ReactNode;
  largura?: string;
  className?: string;
}) => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        className={`group flex h-[68px] w-full min-w-0 flex-col items-start justify-center gap-1 px-5 text-left transition-colors hover:bg-stone/70 data-[state=open]:bg-stone/70 ${className}`}
      >
        <span className="font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">{rotulo}</span>
        <span className="flex w-full items-center justify-between gap-2">
          <span className={`min-w-0 truncate text-[15px] ${ativo ? "text-foreground" : "text-foreground/70"}`} title={valor}>{valor}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
        </span>
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" sideOffset={6} className={`${largura} rounded-none border-border p-5 shadow-[var(--shadow-elegant)]`}>
      {children}
    </PopoverContent>
  </Popover>
);

const Opcao = ({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={ativo}
    className={`h-10 min-w-[2.75rem] border px-3 text-[13px] tabular-nums transition-colors ${
      ativo ? "border-foreground bg-foreground text-background" : "border-border text-foreground/75 hover:border-foreground/50 hover:text-foreground"
    }`}
  >
    {children}
  </button>
);

const RotuloPopover = ({ children }: { children: ReactNode }) => (
  <p className="mb-3 font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">{children}</p>
);

const Faixa = ({
  valores,
  atual,
  formatar,
  onChange,
  rotuloMin,
  rotuloMax,
}: {
  valores: number[];
  atual: [number, number];
  formatar: (v: number) => string;
  onChange: (v: [number, number]) => void;
  rotuloMin: string;
  rotuloMax: string;
}) => {
  const maior = valores[valores.length - 1];
  return (
    <div className="grid grid-cols-2 gap-5">
      <div>
        <RotuloPopover>{rotuloMin}</RotuloPopover>
        <div className="flex flex-col">
          {valores.slice(0, -1).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onChange([v, Math.max(v, atual[1])])}
              className={`flex h-9 items-center justify-between border-b border-border text-left text-[13px] tabular-nums ${
                atual[0] === v ? "font-medium text-foreground" : "text-foreground/65 hover:text-foreground"
              }`}
            >
              {v === valores[0] ? "Sem mínimo" : formatar(v)}
              {atual[0] === v && <span className="h-1.5 w-1.5 bg-foreground" />}
            </button>
          ))}
        </div>
      </div>
      <div>
        <RotuloPopover>{rotuloMax}</RotuloPopover>
        <div className="flex flex-col">
          {valores.slice(1).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onChange([Math.min(atual[0], v), v])}
              className={`flex h-9 items-center justify-between border-b border-border text-left text-[13px] tabular-nums ${
                atual[1] === v ? "font-medium text-foreground" : "text-foreground/65 hover:text-foreground"
              }`}
            >
              {v === maior ? "Sem limite" : formatar(v)}
              {atual[1] === v && <span className="h-1.5 w-1.5 bg-foreground" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ───────────── Console ───────────── */

const AdvancedSearch = () => {
  const navigate = useNavigate();
  const [f, setF] = useState<UnifiedFilters>({ ...DEFAULT_FILTERS, purpose: "sale" });
  const [regiaoTexto, setRegiaoTexto] = useState("");
  const [bairros, setBairros] = useState<string[]>([]);
  const [abrirSugestoes, setAbrirSugestoes] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [contando, setContando] = useState(false);
  const [pergunta, setPergunta] = useState("");
  const [focoGabi, setFocoGabi] = useState(false);
  const caixaRegiao = useRef<HTMLDivElement>(null);
  const console_ = useRef<HTMLDivElement>(null);
  const visivel = useInView(console_, { once: true, margin: "-40px" });

  const saudacao = useDigitarUmaVez(SAUDACAO, visivel);
  const placeholder = usePlaceholderVivo(EXEMPLOS, focoGabi || pergunta.length > 0);
  const [estreito, setEstreito] = useState(() => typeof window !== "undefined" && window.innerWidth < 480);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 479px)");
    const f = () => setEstreito(mq.matches);
    f();
    mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);

  useEffect(() => {
    fetchPublishedNeighborhoods().then(setBairros).catch(() => setBairros([]));
  }, []);

  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (caixaRegiao.current && !caixaRegiao.current.contains(e.target as Node)) setAbrirSugestoes(false);
    };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, []);

  useEffect(() => {
    setContando(true);
    const t = setTimeout(async () => {
      try {
        const { count } = await fetchPublishedProperties({ from: 0, to: 0, filters: filtersToQuery(f) });
        setTotal(count);
        // Filtros aplicados também mudam os "Imóveis em destaque" logo abaixo.
        const aplicados = [
          f.type !== "all",
          f.neighborhood !== "all" || !!f.search,
          f.priceRange[0] > PRICE_MIN || f.priceRange[1] < PRICE_MAX,
          f.areaRange[0] > AREA_MIN || f.areaRange[1] < AREA_MAX,
          f.bedrooms > 0,
          f.bathrooms > 0,
          f.purpose === "rent",
        ].some(Boolean);
        publicarFiltros(
          aplicados
            ? {
                filtros: filtersToQuery(f),
                total: count,
                resumo: [
                  f.purpose === "rent" ? "Aluguel" : "Compra",
                  TIPOS.find((t) => t.value === f.type && t.value !== "all")?.label,
                  f.neighborhood !== "all" ? f.neighborhood : f.search || "",
                  f.bedrooms ? `${f.bedrooms}+ quartos` : "",
                ]
                  .filter(Boolean)
                  .join(" · "),
              }
            : null,
        );
      } catch {
        setTotal(null);
      } finally {
        setContando(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [f]);

  const sugestoes = useMemo(() => {
    const q = semAcento(regiaoTexto);
    if (q.length < 2) return [] as { label: string; tipo: "bairro" | "cidade" }[];
    const pontua = (nome: string) => {
      const n = semAcento(nome);
      if (n.startsWith(q)) return 3;
      if (n.split(/\s+/).some((p) => p.startsWith(q))) return 2;
      return n.includes(q) ? 1 : 0;
    };
    const cidades = CIDADES.map((c) => ({ label: c, tipo: "cidade" as const, s: pontua(c) + 0.5 }));
    const bs = bairros.map((b) => ({ label: b, tipo: "bairro" as const, s: pontua(b) }));
    return [...cidades, ...bs]
      .filter((x) => x.s > 0.5)
      .sort((a, b) => b.s - a.s || a.label.localeCompare(b.label))
      .slice(0, 7);
  }, [regiaoTexto, bairros]);

  const atualizar = (parcial: Partial<UnifiedFilters>) => setF((atual) => ({ ...atual, ...parcial }));

  const escolherRegiao = (label: string, tipo: "bairro" | "cidade") => {
    setRegiaoTexto(label);
    setAbrirSugestoes(false);
    if (tipo === "bairro") atualizar({ neighborhood: label, search: "" });
    else atualizar({ neighborhood: "all", search: label });
  };

  const aplicarTextoLivre = () => {
    if (!regiaoTexto.trim()) {
      atualizar({ neighborhood: "all", search: "" });
      return;
    }
    const exato = bairros.find((b) => semAcento(b) === semAcento(regiaoTexto));
    if (exato) return escolherRegiao(exato, "bairro");
    const r = interpretarBusca(regiaoTexto);
    const { regiao, ...filtros } = r;
    atualizar({ ...filtros, neighborhood: "all", search: regiao || "" });
    if (regiao !== undefined || Object.keys(filtros).length) setRegiaoTexto(regiao || "");
  };

  const precos = f.purpose === "rent" ? PRECOS_ALUGUEL : PRECOS_VENDA;
  const tipoAtual = TIPOS.find((t) => t.value === f.type) ?? TIPOS[0];
  const faixaPreco =
    f.priceRange[0] <= PRICE_MIN && f.priceRange[1] >= PRICE_MAX
      ? "Qualquer valor"
      : f.priceRange[1] >= PRICE_MAX
        ? `A partir de ${brl(f.priceRange[0])}`
        : f.priceRange[0] <= PRICE_MIN
          ? `Até ${brl(f.priceRange[1])}`
          : `${brl(f.priceRange[0])} a ${brl(f.priceRange[1])}`;
  const faixaArea =
    f.areaRange[0] <= AREA_MIN && f.areaRange[1] >= AREA_MAX
      ? "Qualquer área"
      : f.areaRange[1] >= AREA_MAX
        ? `Desde ${f.areaRange[0]} m²`
        : f.areaRange[0] <= AREA_MIN
          ? `Até ${f.areaRange[1]} m²`
          : `${f.areaRange[0]} a ${f.areaRange[1]} m²`;
  const comodos =
    f.bedrooms || f.bathrooms
      ? [f.bedrooms ? `${f.bedrooms}+ qts` : "", f.bathrooms ? `${f.bathrooms}+ ban.` : ""].filter(Boolean).join(" · ")
      : "Qualquer";

  const ativos = [
    f.type !== "all",
    f.neighborhood !== "all" || !!f.search,
    f.priceRange[0] > PRICE_MIN || f.priceRange[1] < PRICE_MAX,
    f.areaRange[0] > AREA_MIN || f.areaRange[1] < AREA_MAX,
    f.bedrooms > 0,
    f.bathrooms > 0,
  ].filter(Boolean).length;

  const limpar = () => {
    setF({ ...DEFAULT_FILTERS, purpose: f.purpose });
    setRegiaoTexto("");
  };

  const buscar = (e?: FormEvent) => {
    e?.preventDefault();
    navigate(`/imoveis?${filtersToSearchParams(f).toString()}`);
  };

  const perguntarGabi = (e?: FormEvent) => {
    e?.preventDefault();
    const texto = pergunta.trim();
    if (!texto) return;
    navigate(`/mercado?describe=${encodeURIComponent(texto)}`);
  };

  const rotuloBotao =
    contando && total === null ? "Contando" : total === null ? "Buscar" : `Ver ${total.toLocaleString("pt-BR")}`;

  return (
    <section id="busca" aria-label="Buscar imóveis" className="relative z-20 -mt-28 px-4 pb-4 md:-mt-36 md:px-8 md:pb-6">
      <motion.div
        ref={console_}
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-[1180px] border border-border bg-card shadow-[var(--shadow-elegant)]"
      >
        {/* ── Conversa com a Gabi ── */}
        <form onSubmit={perguntarGabi} className="border-b border-border px-5 pb-5 pt-6 md:px-8 md:pb-7 md:pt-8">
          <div className="flex items-start gap-4">
            <span className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center bg-ink text-paper">
              <MafuzMonogram className="h-4 w-4" strokeWidth={6} />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-emerald-500" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[10px] uppercase tracking-[0.28em] text-muted-foreground">{BRAND_AI_NAME} · online</p>
              <p className="mt-1.5 min-h-[1.5em] text-[15px] leading-relaxed md:text-base" aria-label={SAUDACAO}>
                {saudacao}
                {saudacao.length < SAUDACAO.length && <span className="ml-0.5 inline-block h-4 w-px translate-y-0.5 animate-pulse bg-foreground" />}
              </p>
            </div>
          </div>

          <div
            className={`mt-5 flex items-center gap-3 border bg-background px-4 transition-colors md:ml-14 md:px-5 ${
              focoGabi ? "border-foreground" : "border-border"
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
            <input
              id="busca-gabi"
              value={pergunta}
              onChange={(e) => setPergunta(e.target.value)}
              onFocus={() => setFocoGabi(true)}
              onBlur={() => setFocoGabi(false)}
              placeholder={focoGabi ? "Escreva e aperte Enter" : `${placeholder}${placeholder ? "|" : ""}`}
              aria-label={`Pergunte à ${BRAND_AI_NAME}`}
              className="h-14 min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-muted-foreground/75 focus:outline-none md:h-16 md:text-base"
              autoComplete="off"
              enterKeyHint="send"
            />
            <AnimatePresence>
              <motion.button
                type="submit"
                aria-label={`Enviar para a ${BRAND_AI_NAME}`}
                disabled={!pergunta.trim()}
                whileTap={{ scale: 0.92 }}
                className="flex h-10 w-10 shrink-0 items-center justify-center bg-foreground text-background transition-opacity disabled:opacity-25"
              >
                <ArrowUp className="h-4 w-4" />
              </motion.button>
            </AnimatePresence>
          </div>
        </form>

        {/* ── Filtros ── */}
        <form onSubmit={buscar}>
          {/* Linha 1: finalidade, onde e buscar */}
          <div className="grid grid-cols-1 border-b border-border lg:grid-cols-[230px_minmax(0,1fr)_250px]">
            {/* Finalidade */}
            <div className="flex items-center border-b border-border p-3 lg:border-b-0 lg:border-r" role="radiogroup" aria-label="Finalidade">
              <div className="relative grid w-full grid-cols-2 bg-stone/70 p-1 ">
                <motion.span
                  animate={{ x: f.purpose === "rent" ? "100%" : "0%" }}
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  className="absolute inset-y-1 left-1 w-[calc(50%-4px)] bg-foreground"
                  aria-hidden
                />
                {(["sale", "rent"] as Purpose[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={f.purpose === p}
                    onClick={() => atualizar({ purpose: p, priceRange: [PRICE_MIN, PRICE_MAX] })}
                    className={`relative z-10 h-10 font-display text-[11px] uppercase tracking-[0.2em] transition-colors ${
                      f.purpose === p ? "text-background" : "text-foreground/70 hover:text-foreground"
                    }`}
                  >
                    {p === "sale" ? "Comprar" : "Alugar"}
                  </button>
                ))}
              </div>
            </div>

            {/* Região inteligente */}
            <div ref={caixaRegiao} className="relative border-b border-border lg:border-b-0 lg:border-r">
              <label htmlFor="busca-regiao" className="flex h-[68px] flex-col justify-center gap-1 px-5 hover:bg-stone/70 focus-within:bg-stone/70">
                <span className="font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Onde</span>
                <span className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <input
                    id="busca-regiao"
                    value={regiaoTexto}
                    onChange={(e) => {
                      setRegiaoTexto(e.target.value);
                      setAbrirSugestoes(true);
                    }}
                    onFocus={() => setAbrirSugestoes(true)}
                    onBlur={() => setTimeout(aplicarTextoLivre, 150)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setAbrirSugestoes(false);
                        aplicarTextoLivre();
                      }
                    }}
                    placeholder={estreito ? "Bairro, condomínio ou código" : "Bairro, condomínio, cidade ou código do imóvel"}
                    title="Bairro, condomínio, cidade ou código do imóvel"
                    className="h-7 w-full min-w-0 bg-transparent text-[15px] placeholder:text-foreground/60 focus:outline-none"
                    autoComplete="off"
                  />
                  {regiaoTexto && (
                    <button
                      type="button"
                      aria-label="Limpar região"
                      onClick={() => {
                        setRegiaoTexto("");
                        atualizar({ neighborhood: "all", search: "" });
                      }}
                    >
                      <X className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  )}
                </span>
              </label>
              <AnimatePresence>
                {abrirSugestoes && sugestoes.length > 0 && (
                  <motion.ul
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="absolute left-0 top-full z-30 mt-1 w-[min(92vw,380px)] border border-border bg-popover shadow-[var(--shadow-elegant)]"
                    role="listbox"
                  >
                    {sugestoes.map((s) => (
                      <li key={`${s.tipo}-${s.label}`}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => escolherRegiao(s.label, s.tipo)}
                          className="flex w-full items-center justify-between px-4 py-3 text-left text-sm hover:bg-stone"
                        >
                          <span>{s.label}</span>
                          <span className="font-display text-[10px] uppercase tracking-[0.22em] text-muted-foreground">{s.tipo}</span>
                        </button>
                      </li>
                    ))}
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>

            <div className="hidden p-3 lg:block">
              <button
                type="submit"
                className="group flex h-14 w-full items-center justify-center gap-3 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.22em] text-background transition-colors hover:bg-graphite lg:h-full"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap tabular-nums">{rotuloBotao}</span>
                <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
              </button>
            </div>
          </div>
          {/* Linha 2: tipo, valor, área e cômodos */}
          <div className="grid grid-cols-2 border-b border-border lg:grid-cols-4">
            {/* Tipo */}
            <div className="border-b border-r border-border lg:border-b-0">
              <Campo rotulo="Tipo" valor={tipoAtual.label === "Todos" ? "Todos os tipos" : tipoAtual.label} ativo={f.type !== "all"}>
                <RotuloPopover>Tipo de imóvel</RotuloPopover>
                <div className="grid grid-cols-2 gap-2">
                  {TIPOS.map((t) => {
                    const Icone = t.icon;
                    const ativo = f.type === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => atualizar({ type: t.value })}
                        aria-pressed={ativo}
                        className={`flex h-16 flex-col items-start justify-between border p-3 text-left text-[13px] transition-colors ${
                          ativo ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/50"
                        }`}
                      >
                        <Icone className="h-4 w-4" strokeWidth={1.4} />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </Campo>
            </div>

            {/* Valor */}
            <div className="border-b border-border lg:border-b-0 lg:border-r">
              <Campo
                rotulo={f.purpose === "rent" ? "Aluguel" : "Valor"}
                valor={faixaPreco}
                ativo={f.priceRange[0] > PRICE_MIN || f.priceRange[1] < PRICE_MAX}
              >
                <Faixa
                  valores={precos}
                  atual={f.priceRange}
                  formatar={brl}
                  onChange={(v) => atualizar({ priceRange: v })}
                  rotuloMin="Mínimo"
                  rotuloMax="Máximo"
                />
              </Campo>
            </div>

            {/* Área */}
            <div className="border-r border-border">
              <Campo rotulo="Área" valor={faixaArea} ativo={f.areaRange[0] > AREA_MIN || f.areaRange[1] < AREA_MAX}>
                <Faixa
                  valores={AREAS}
                  atual={f.areaRange}
                  formatar={(v) => `${v} m²`}
                  onChange={(v) => atualizar({ areaRange: v })}
                  rotuloMin="Mínima"
                  rotuloMax="Máxima"
                />
              </Campo>
            </div>

            {/* Cômodos */}
            <div className="">
              <Campo rotulo="Cômodos" valor={comodos} ativo={f.bedrooms > 0 || f.bathrooms > 0}>
                <RotuloPopover>Quartos</RotuloPopover>
                <div className="flex flex-wrap gap-2">
                  {COMODOS.map((n) => (
                    <Opcao key={`q${n}`} ativo={f.bedrooms === n} onClick={() => atualizar({ bedrooms: n })}>
                      {n === 0 ? "Todos" : `${n}+`}
                    </Opcao>
                  ))}
                </div>
                <div className="mt-5">
                  <RotuloPopover>Banheiros</RotuloPopover>
                  <div className="flex flex-wrap gap-2">
                    {COMODOS.map((n) => (
                      <Opcao key={`b${n}`} ativo={f.bathrooms === n} onClick={() => atualizar({ bathrooms: n })}>
                        {n === 0 ? "Todos" : `${n}+`}
                      </Opcao>
                    ))}
                  </div>
                </div>
              </Campo>
            </div>

          </div>
          <div className="border-b border-border p-3 lg:hidden">
              <button
                type="submit"
                className="group flex h-14 w-full items-center justify-center gap-3 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.22em] text-background transition-colors hover:bg-graphite lg:h-full"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap tabular-nums">{rotuloBotao}</span>
                <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
              </button>
          </div>

          <div className="flex min-h-[44px] items-center justify-between gap-3 px-5 py-2 md:px-8">
            <AnimatePresence initial={false}>
              {ativos > 0 ? (
                <motion.button
                  key="limpar"
                  type="button"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={limpar}
                  className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground hover:text-foreground"
                >
                  Limpar filtros ({ativos})
                </motion.button>
              ) : (
                <motion.span key="dica" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-xs text-muted-foreground">
                  Dica: escreva “casa 4 quartos Alphaville até 5 mi” em Onde.
                </motion.span>
              )}
            </AnimatePresence>
            <span className="hidden font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground sm:inline tabular-nums">
              {total === null ? "" : `${total.toLocaleString("pt-BR")} ${total === 1 ? "imóvel" : "imóveis"} na carteira`}
            </span>
          </div>
        </form>
      </motion.div>
    </section>
  );
};

export default AdvancedSearch;
