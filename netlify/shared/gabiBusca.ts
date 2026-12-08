/**
 * Busca da Gabi IA do site: combinação em % e perguntas de refino.
 *
 * Funções puras (sem rede), usadas pela função gabi-chat e testadas com a
 * carteira real. O fluxo:
 *   1. a OpenAI lê a conversa e devolve os Criterios;
 *   2. o banco devolve candidatos;
 *   3. `ranquear` dá a cada um o % de combinação (com crédito parcial) e fica
 *      com os 5 melhores;
 *      A semelhança semântica (vetor do pedido x vetor de cada imóvel, no banco)
 *      entra como componente do % quando o pedido tem desejos fora dos filtros
 *      ("cara de fazenda", "pé-direito alto") e desempata o resto.
 *   4. `montarRefinos` escolhe 3 perguntas com respostas prontas, sobre o que o
 *      pedido ainda não disse, usando opções que EXISTEM entre os candidatos
 *      (bairros, faixas de valor, tipos, diferenciais).
 */

export type Finalidade = "venda" | "aluguel";

export type Criterios = {
  quer_imoveis: boolean;
  finalidade: Finalidade | null;
  tipos: string[];
  locais: string[];
  quartos_min: number | null;
  suites_min: number | null;
  vagas_min: number | null;
  preco_min: number | null;
  preco_max: number | null;
  area_min: number | null;
  desejos: string[];
  /** Desejos que não cabem em filtro (estilo, sensação, entorno): vão para a busca semântica. */
  termos_livres: string;
};

export type Linha = {
  id: string;
  external_id: string | null;
  title: string | null;
  property_type: string | null;
  listing_type: string | null;
  neighborhood: string | null;
  city: string | null;
  price: number | null;
  bedrooms: number | null;
  suites: number | null;
  parking_spots?: number | null;
  area_total: number | null;
  area_built?: number | null;
  amenities?: string[] | null;
  condo_name?: string | null;
};

export type Achado = { l: Linha; match: number; motivo: string[] };

export type OpcaoRefino = { rotulo: string; mensagem: string };
export type Refino = { id: string; pergunta: string; opcoes: OpcaoRefino[] };

export const CRITERIOS_VAZIOS: Criterios = {
  quer_imoveis: false, finalidade: null, tipos: [], locais: [], quartos_min: null, suites_min: null,
  vagas_min: null, preco_min: null, preco_max: null, area_min: null, desejos: [], termos_livres: "",
};

export const TIPOS = ["house", "apartment", "cobertura", "penthouse", "mansao", "studio", "land", "lote_condominio", "commercial", "sala", "rural"];

const TIPO_NO_BANCO: Record<string, string> = { cobertura: "penthouse", mansao: "house", studio: "apartment", lote_condominio: "land", sala: "commercial" };

export const TIPO_PT: Record<string, string> = {
  house: "Casa", apartment: "Apartamento", cobertura: "Cobertura", penthouse: "Cobertura", mansao: "Mansão", studio: "Studio",
  land: "Lote", lote_condominio: "Lote em condomínio", commercial: "Comercial", sala: "Sala comercial", rural: "Rural",
};

/** Tipos parecidos ganham meio ponto (quem pede apartamento aceita ver cobertura). */
const FAMILIA: Record<string, string> = {
  house: "casa", mansao: "casa", apartment: "apto", cobertura: "apto", penthouse: "apto", studio: "apto",
  land: "lote", lote_condominio: "lote", commercial: "comercial", sala: "comercial", rural: "rural",
};

/** Diferenciais que a Gabi entende, com as palavras que os denunciam no anúncio. */
export const DESEJOS: Record<string, { rotulo: string; mensagem: string; termos: string[] }> = {
  piscina: { rotulo: "Piscina", mensagem: "Com piscina", termos: ["piscina"] },
  vista: { rotulo: "Vista", mensagem: "Com vista", termos: ["vista"] },
  gourmet: { rotulo: "Área gourmet", mensagem: "Com área gourmet", termos: ["gourmet", "churrasqueira"] },
  pets: { rotulo: "Aceita pets", mensagem: "Que aceite pets", termos: ["pets", "animais"] },
  seguranca: { rotulo: "Portaria 24h", mensagem: "Com portaria 24 horas", termos: ["portaria 24", "seguranca 24", "segurança 24"] },
  lazer: { rotulo: "Lazer completo", mensagem: "Com lazer completo no condomínio", termos: ["academia", "salao de festas", "salão de festas", "quadra", "playground"] },
  mobiliado: { rotulo: "Mobiliado", mensagem: "Mobiliado", termos: ["mobiliad"] },
};

export const norm = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const ehVenda = (lt: string | null) => !lt || ["sale", "launch"].includes(lt);
const ehAluguel = (lt: string | null) => !!lt && ["rent", "season"].includes(lt);

/** Valor em texto curto: 2500000 → "R$ 2,5 mi"; 15000 → "R$ 15 mil". */
export function valorCurto(v: number): string {
  if (v >= 1e6) return `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1e3) return `R$ ${Math.round(v / 1e3).toLocaleString("pt-BR")} mil`;
  return `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
}
const valorExtenso = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;

/** Arredonda para um número "redondo" de mercado (2,5 mi; 4 mi; 12 mil). */
export function redondo(v: number): number {
  if (v <= 0) return 0;
  const passo = v >= 1e7 ? 1e6 : v >= 1e6 ? 5e5 : v >= 1e5 ? 5e4 : v >= 1e4 ? 1e3 : 500;
  return Math.max(passo, Math.round(v / passo) * passo);
}

/** Bairro e condomínio do imóvel. O título fica de fora: quase todo título cita a cidade ("Nova Lima"), e aí qualquer imóvel parecia estar no bairro pedido. */
const ondeFica = (l: Linha) => norm(`${l.neighborhood || ""} ${l.condo_name || ""}`);

const ALIAS_CIDADE: Record<string, string> = { bh: "belo horizonte", "b h": "belo horizonte", beaga: "belo horizonte", "nova-lima": "nova lima" };
const CIDADES_CONHECIDAS = ["belo horizonte", "nova lima", "lagoa santa", "brumadinho", "itabirito", "vespasiano", "confins", "santa luzia", "contagem", "sabara", "rio acima", "betim"];
const comoCidade = (x: string) => ALIAS_CIDADE[norm(x)] || norm(x);

/** Separa os locais citados em cidades e bairros/condomínios. */
export function separarLocais(locais: string[], cidadesDaCarteira: Iterable<string> = []): { cidades: string[]; bairros: string[] } {
  const conhecidas = new Set([...CIDADES_CONHECIDAS, ...[...cidadesDaCarteira].map(norm)]);
  const cidades: string[] = [];
  const bairros: string[] = [];
  for (const l of locais) {
    const c = comoCidade(l);
    if (conhecidas.has(c)) cidades.push(c);
    else if (norm(l)) bairros.push(norm(l));
  }
  return { cidades, bairros };
}

/* ------------------------------------------------------------ pontuação --- */

/**
 * % de combinação do imóvel com o pedido. Só entram os critérios que a pessoa
 * disse, cada um com peso; dentro de cada critério há crédito parcial (um pouco
 * acima do valor, um quarto a menos, tipo parecido). Sem nenhum critério, não
 * inventa número: devolve 0 e quem chama decide como mostrar.
 */
export function pontuar(l: Linha, c: Criterios, cidadesDaCarteira: Iterable<string> = [], semantica?: number): { match: number; motivo: string[] } {
  let pts = 0;
  let max = 0;
  const motivo: string[] = [];
  const add = (peso: number, nota: number, porque?: string) => {
    max += peso;
    pts += peso * Math.max(0, Math.min(1, nota));
    if (porque && nota >= 0.99) motivo.push(porque);
  };

  if (c.locais.length) {
    // Bairro citado manda; cidade citada sozinha vale inteira; com bairro, a cidade vale meio ponto.
    const { cidades, bairros } = separarLocais(c.locais, cidadesDaCarteira);
    const onde = ondeFica(l);
    const cidade = norm(l.city);
    const noBairro = bairros.find((b) => onde.includes(b));
    const naCidade = cidades.some((x) => cidade && (cidade === x || cidade.includes(x)));
    const nota = bairros.length ? (noBairro ? 1 : naCidade ? 0.5 : 0) : naCidade ? 1 : 0;
    add(30, nota, noBairro ? l.neighborhood || noBairro : !bairros.length && naCidade ? l.city || undefined : undefined);
  }
  if (c.tipos.length) {
    const t = l.property_type || "";
    const exato = c.tipos.includes(t);
    // Casa e rural se aceitam pela metade: quem pede "casa com cara de fazenda" quer ver sítio e chácara.
    const vizinhos = (x: string, y: string) => (FAMILIA[x] === "casa" && FAMILIA[y] === "rural") || (FAMILIA[x] === "rural" && FAMILIA[y] === "casa");
    const parecido = !exato && c.tipos.some((x) => FAMILIA[x] && (FAMILIA[x] === FAMILIA[t] || vizinhos(x, t)));
    add(15, exato ? 1 : parecido ? 0.5 : 0);
  }
  if (c.preco_max || c.preco_min) {
    const p = l.price || 0;
    let nota = 0;
    if (!p) nota = 0.3;
    else if (c.preco_max && p > c.preco_max) nota = 1 - (p / c.preco_max - 1) / 0.4; // zera em +40%
    else if (c.preco_min && p < c.preco_min) nota = 1 - (1 - p / c.preco_min) / 0.5;
    else nota = 1;
    add(25, nota, nota >= 0.99 && c.preco_max ? `dentro de ${valorCurto(c.preco_max)}` : undefined);
  }
  if (c.quartos_min) {
    const q = l.bedrooms || 0;
    add(10, q >= c.quartos_min ? 1 : q === c.quartos_min - 1 ? 0.5 : 0, q >= c.quartos_min ? `${q} quartos` : undefined);
  }
  if (c.suites_min) {
    const s = l.suites || 0;
    add(8, s >= c.suites_min ? 1 : s === c.suites_min - 1 ? 0.5 : 0, s >= c.suites_min ? `${s} suítes` : undefined);
  }
  if (c.vagas_min) {
    const g = l.parking_spots || 0;
    add(4, g >= c.vagas_min ? 1 : g === c.vagas_min - 1 ? 0.5 : 0, g >= c.vagas_min ? `${g} vagas` : undefined);
  }
  if (c.area_min) {
    const a = l.area_built || l.area_total || 0;
    add(8, a >= c.area_min ? 1 : a >= c.area_min * 0.85 ? 0.6 : 0, a >= c.area_min ? `${Math.round(a)} m²` : undefined);
  }
  if (c.desejos.length) {
    const texto = norm(`${(l.amenities || []).join(" ")} ${l.title || ""}`);
    const atende = c.desejos.filter((d) => (DESEJOS[d]?.termos || [d]).some((t) => texto.includes(norm(t))));
    add(10, atende.length / c.desejos.length);
    for (const d of atende) motivo.push((DESEJOS[d]?.rotulo || d).toLowerCase());
  }
  if (c.termos_livres) {
    // Com o índice semântico: semelhança relativa (0 a 1). Sem ele: palavras do pedido no anúncio.
    const nota = semantica ?? notaLexica(l, c.termos_livres);
    add(max ? 20 : 100, nota, nota >= 0.8 ? "parecido com o que você descreveu" : undefined);
  }
  return { match: max ? Math.round((pts / max) * 100) : 0, motivo: [...new Set(motivo)].slice(0, 4) };
}

const PALAVRAS_VAZIAS = new Set("a o e de da do das dos em no na nos nas um uma com sem para por que bem muito mais perto casa imovel imoveis".split(" "));
/** Fração das palavras do pedido livre que aparecem no título e nos diferenciais. */
export function notaLexica(l: Linha, termos: string): number {
  const palavras = norm(termos).split(/[^a-z0-9]+/).filter((p) => p.length > 2 && !PALAVRAS_VAZIAS.has(p));
  if (!palavras.length) return 0;
  const texto = norm(`${l.title || ""} ${(l.amenities || []).join(" ")}`);
  return palavras.filter((p) => texto.includes(p.slice(0, Math.max(4, p.length - 2)))).length / palavras.length;
}

/**
 * Semelhança semântica bruta (cosseno) → nota de 0 a 1, relativa ao melhor da
 * carteira: o mais parecido vale 1 e quem está a 0,2 ou mais dele vale 0.
 */
export function normalizarSemantica(brutos: Map<string, number>): Map<string, number> {
  const valores = [...brutos.values()];
  if (!valores.length) return new Map();
  const topo = Math.max(...valores);
  return new Map([...brutos].map(([id, s]) => [id, Math.max(0, Math.min(1, 1 - (topo - s) / 0.2))]));
}

/**
 * Texto que vira o vetor da busca. Com desejos livres, só eles e o tipo pedido
 * (o nome de uma cidade "perto de BH" puxaria imóveis DENTRO de BH); sem eles,
 * as últimas mensagens da pessoa.
 */
export function textoSemantico(c: Criterios, mensagensDoCliente: string[]): string {
  if (c.termos_livres) {
    const tipos = [...new Set(c.tipos.map((t) => (TIPO_PT[t] || t).toLowerCase()))].join(" ou ");
    return [tipos, semCidadeDeReferencia(c.termos_livres) || c.termos_livres].filter(Boolean).join(" ");
  }
  return mensagensDoCliente.slice(-4).join(". ").slice(0, 2000);
}

const CIDADE_REF = ["bh", "b h", "belo horizonte", "nova lima", "lagoa santa", "contagem", "betim", "capital"].join("|");
const PERTO_DE_CIDADE = new RegExp(
  "(?:perto|pr[oó]xim[oa]|a \\d+ ?(?:min|minutos|km)|a poucos minutos|pertinho)\\s+(?:de|da|do|a|ao)\\s+(?:" + CIDADE_REF + ")(?![a-z])",
  "gi",
);
/** Tira "perto de BH" e afins (cidade de referência), que puxariam imóveis DENTRO da cidade. */
export function semCidadeDeReferencia(t: string): string {
  return t
    .replace(PERTO_DE_CIDADE, "")
    .replace(/\s*,\s*(,\s*)+/g, ", ")
    .replace(/^[\s,;.]+|[\s,;.]+$/g, "")
    .trim();
}

/** Quantos critérios a pessoa já deu (finalidade conta). */
export const criteriosDados = (c: Criterios) =>
  [c.finalidade, c.tipos.length, c.locais.length, c.preco_max || c.preco_min, c.quartos_min, c.suites_min, c.vagas_min, c.area_min, c.desejos.length, c.termos_livres].filter(Boolean).length;

/**
 * Os N mais compatíveis. A finalidade não entra no %: é filtro (quem quer alugar
 * não pode receber imóvel à venda). Empate: preço mais perto do alvo e depois o
 * de maior área.
 */
export function ranquear(linhas: Linha[], c: Criterios, n = 5, semantica: Map<string, number> = new Map()): Achado[] {
  const vistos = new Set<string>();
  const alvo = c.preco_max ? (c.preco_min ? (c.preco_min + c.preco_max) / 2 : c.preco_max * 0.85) : 0;
  const cidades = new Set(linhas.map((l) => norm(l.city)).filter(Boolean));
  return linhas
    .filter((l) => {
      if (vistos.has(l.id)) return false;
      vistos.add(l.id);
      if (c.finalidade === "venda") return ehVenda(l.listing_type);
      if (c.finalidade === "aluguel") return ehAluguel(l.listing_type);
      return true;
    })
    .map((l) => ({ l, ...pontuar(l, c, cidades, semantica.size ? semantica.get(l.id) ?? 0 : undefined), sem: semantica.get(l.id) ?? 0 }))
    .sort(
      (a, b) =>
        b.match - a.match ||
        b.sem - a.sem ||
        (alvo ? Math.abs((a.l.price || 0) - alvo) - Math.abs((b.l.price || 0) - alvo) : 0) ||
        (b.l.area_built || b.l.area_total || 0) - (a.l.area_built || a.l.area_total || 0),
    )
    .slice(0, n)
    .map(({ l, match, motivo }) => ({ l, match, motivo }));
}

/* --------------------------------------------------------------- refino --- */

const contar = <T,>(itens: T[]) => {
  const m = new Map<T, number>();
  for (const i of itens) m.set(i, (m.get(i) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const quantil = (ordenados: number[], q: number) => ordenados[Math.min(ordenados.length - 1, Math.max(0, Math.floor(q * (ordenados.length - 1))))];

/**
 * Até 3 perguntas de refino, cada uma com 2 a 4 respostas prontas. A ordem de
 * prioridade é o que mais muda o resultado: finalidade, região, valor, tipo,
 * quartos, diferenciais, suítes, vagas. Quando o pedido já está completo, as
 * perguntas viram ajustes (valor um pouco acima, mais espaço, diferenciais).
 *
 * `base` são os candidatos (antes do corte em 5): é deles que saem os bairros e
 * as faixas de valor, para nunca oferecer uma resposta sem imóvel por trás.
 */
export function montarRefinos(c: Criterios, base: Linha[], quantos = 3): Refino[] {
  const pool = base.filter((l) => (c.finalidade === "aluguel" ? ehAluguel(l.listing_type) : c.finalidade === "venda" ? ehVenda(l.listing_type) : true));
  const fontes = pool.length ? pool : base;
  const refinos: Refino[] = [];
  const pode = (r: Refino | null) => {
    if (r && r.opcoes.length >= 2 && refinos.length < quantos && !refinos.some((x) => x.id === r.id)) refinos.push(r);
  };

  if (!c.finalidade) {
    const temAluguel = base.some((l) => ehAluguel(l.listing_type));
    pode({ id: "finalidade", pergunta: "Você quer comprar ou alugar?", opcoes: [{ rotulo: "Comprar", mensagem: "Quero comprar" }, ...(temAluguel ? [{ rotulo: "Alugar", mensagem: "Quero alugar" }] : [])] });
  }

  const { cidades: cidadesDitas, bairros: bairrosDitos } = separarLocais(c.locais, base.map((l) => l.city || ""));
  if (!bairrosDitos.length) {
    const naCidade = cidadesDitas.length ? fontes.filter((l) => cidadesDitas.includes(norm(l.city))) : fontes;
    const bairros = contar(naCidade.map((l) => (l.neighborhood || "").trim()).filter(Boolean)).slice(0, 4).map(([b]) => b);
    pode({
      id: "regiao",
      pergunta: "Qual região faz mais sentido para você?",
      opcoes: [...bairros.slice(0, 3).map((b) => ({ rotulo: b, mensagem: `Prefiro no ${b}` })), { rotulo: "Tanto faz", mensagem: "Tanto faz a região" }],
    });
  }

  if (!c.preco_max && !c.preco_min) {
    const precos = fontes.map((l) => l.price || 0).filter((p) => p > 0).sort((a, b) => a - b);
    if (precos.length >= 4) {
      const marcos = [...new Set([0.3, 0.55, 0.8].map((q) => redondo(quantil(precos, q))))].filter((v) => v > 0);
      const opcoes = marcos.map((v) => ({ rotulo: `Até ${valorCurto(v)}`, mensagem: `Até ${valorExtenso(v)}` }));
      const topo = marcos[marcos.length - 1];
      if (topo) opcoes.push({ rotulo: `Acima de ${valorCurto(topo)}`, mensagem: `A partir de ${valorExtenso(topo)}` });
      pode({ id: "valor", pergunta: c.finalidade === "aluguel" ? "Qual aluguel cabe no mês?" : "Até quanto você quer investir?", opcoes: opcoes.slice(0, 4) });
    }
  }

  if (!c.tipos.length) {
    const tipos = contar(fontes.map((l) => FAMILIA[l.property_type || ""] ? l.property_type! : "").filter(Boolean))
      .map(([t]) => t)
      .filter((t, i, arr) => arr.findIndex((x) => FAMILIA[x] === FAMILIA[t]) === i)
      .slice(0, 4);
    pode({ id: "tipo", pergunta: "Que tipo de imóvel?", opcoes: tipos.map((t) => ({ rotulo: TIPO_PT[t] || t, mensagem: `Prefiro ${(TIPO_PT[t] || t).toLowerCase()}` })) });
  }

  const moradia = !c.tipos.length || c.tipos.some((t) => ["casa", "apto"].includes(FAMILIA[t]));
  if (!c.quartos_min && !c.suites_min && moradia) {
    pode({ id: "quartos", pergunta: "Quantos quartos, no mínimo?", opcoes: [2, 3, 4, 5].map((n) => ({ rotulo: `${n}+`, mensagem: `Com pelo menos ${n} quartos` })) });
  }

  const desejosDisponiveis = Object.entries(DESEJOS)
    .filter(([k]) => !c.desejos.includes(k))
    .map(([k, d]) => ({ k, d, n: fontes.filter((l) => d.termos.some((t) => norm(`${(l.amenities || []).join(" ")} ${l.title || ""}`).includes(norm(t)))).length }))
    .filter((x) => x.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4);
  pode({ id: "desejos", pergunta: "Algum diferencial indispensável?", opcoes: desejosDisponiveis.map(({ d }) => ({ rotulo: d.rotulo, mensagem: d.mensagem })) });

  if (!c.suites_min && moradia) {
    pode({ id: "suites", pergunta: "Quantas suítes?", opcoes: [1, 2, 3, 4].map((n) => ({ rotulo: `${n}+`, mensagem: `Com pelo menos ${n} suítes` })) });
  }
  if (!c.vagas_min && moradia) {
    pode({ id: "vagas", pergunta: "Quantas vagas de garagem?", opcoes: [2, 3, 4].map((n) => ({ rotulo: `${n}+`, mensagem: `Com pelo menos ${n} vagas` })) });
  }

  // Pedido completo: perguntas de ajuste fino.
  if (c.preco_max) {
    const mais = redondo(c.preco_max * 1.15);
    const menos = redondo(c.preco_max * 0.8);
    pode({ id: "ajuste-valor", pergunta: "Quer ajustar o valor?", opcoes: [{ rotulo: `Até ${valorCurto(mais)}`, mensagem: `Pode ser até ${valorExtenso(mais)}` }, { rotulo: `Até ${valorCurto(menos)}`, mensagem: `Prefiro até ${valorExtenso(menos)}` }] });
  }
  const areas = fontes.map((l) => l.area_built || l.area_total || 0).filter((a) => a > 0).sort((a, b) => a - b);
  if (!c.area_min && areas.length >= 4) {
    const marcos = [...new Set([0.4, 0.7].map((q) => Math.round(quantil(areas, q) / 50) * 50))].filter((a) => a >= 50);
    pode({ id: "area", pergunta: "Quanto espaço você precisa?", opcoes: [...marcos.map((a) => ({ rotulo: `${a}+ m²`, mensagem: `Com pelo menos ${a} m²` })), { rotulo: "Tanto faz", mensagem: "O tamanho não importa tanto" }] });
  }
  return refinos;
}

/** O que a Gabi entendeu, em etiquetas curtas para mostrar acima dos resultados. */
export function entendido(c: Criterios): string[] {
  const e: string[] = [];
  if (c.finalidade) e.push(c.finalidade === "aluguel" ? "Aluguel" : "Compra");
  for (const t of c.tipos) e.push(TIPO_PT[t] || t);
  for (const l of c.locais) e.push(l);
  if (c.preco_min && c.preco_max) e.push(`${valorCurto(c.preco_min)} a ${valorCurto(c.preco_max)}`);
  else if (c.preco_max) e.push(`Até ${valorCurto(c.preco_max)}`);
  else if (c.preco_min) e.push(`A partir de ${valorCurto(c.preco_min)}`);
  if (c.quartos_min) e.push(`${c.quartos_min}+ quartos`);
  if (c.suites_min) e.push(`${c.suites_min}+ suítes`);
  if (c.vagas_min) e.push(`${c.vagas_min}+ vagas`);
  if (c.area_min) e.push(`${c.area_min}+ m²`);
  for (const d of c.desejos) e.push(DESEJOS[d]?.rotulo || d);
  if (c.termos_livres) e.push(`“${c.termos_livres.slice(0, 40)}”`);
  return [...new Set(e)];
}

/** Normaliza o JSON que a OpenAI devolve para Criterios válidos. */
export function lerCriterios(c: Record<string, unknown> | null | undefined): Criterios {
  if (!c || typeof c !== "object") return { ...CRITERIOS_VAZIOS };
  const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const arr = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []);
  // Valor de compra citado sem dizer "comprar": ninguém aluga por R$ 200 mil ao mês.
  const valorCitado = Math.max(n(c.preco_max) || 0, n(c.preco_min) || 0);
  const finalidadeDita = c.finalidade === "aluguel" || c.finalidade === "venda" ? c.finalidade : null;
  return {
    quer_imoveis: !!c.quer_imoveis,
    finalidade: finalidadeDita ?? (valorCitado >= 200000 ? "venda" : null),
    // O banco só tem house, apartment, penthouse, land, commercial e rural: os
    // sinônimos viram o valor real (cobertura pedida = penthouse na carteira).
    tipos: [...new Set(arr(c.tipos).filter((t) => TIPOS.includes(t)).map((t) => TIPO_NO_BANCO[t] ?? t))].slice(0, 4),
    locais: arr(c.locais).filter((l) => !/^(tanto faz|qualquer|indiferente)/i.test(l)).slice(0, 5),
    quartos_min: n(c.quartos_min),
    suites_min: n(c.suites_min),
    vagas_min: n(c.vagas_min),
    preco_min: n(c.preco_min),
    preco_max: n(c.preco_max),
    area_min: n(c.area_min),
    desejos: arr(c.desejos).map(norm).filter((d) => d in DESEJOS).slice(0, 5),
    termos_livres: typeof c.termos_livres === "string" ? c.termos_livres.replace(/\s+/g, " ").trim().slice(0, 160) : "",
  };
}
