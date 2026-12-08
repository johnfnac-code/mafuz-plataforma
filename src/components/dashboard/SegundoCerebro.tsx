import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AnimatePresence, motion } from "framer-motion";
import { MafuzMonogram } from "@/components/BrandLogo";
import GabiEmblema from "@/components/GabiEmblema";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { coletarFatos, fatosParaServidor, PERGUNTAS_SUGERIDAS, responderLocal, type Fatos } from "@/lib/cerebro";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";
import { IconeBusca, IconeEnviar, IconeFechar, IconeNota } from "@/components/icones/IconesMafuz";

/**
 * 2º Cérebro: a memória operacional da MAFUZ em forma de conversa.
 *
 * Tela limpa, no mesmo espírito da Gabi IA: a marca no centro, uma pergunta e
 * a resposta. À esquerda ficam o histórico de conversas e os projetos (cada
 * projeto tem instruções próprias que acompanham todas as perguntas feitas
 * dentro dele). A memória da equipe abre num painel à direita.
 *
 * Responde com os números do painel (captações, visitas, corretores, leads,
 * aprovações), com as conversas da Gabi no WhatsApp e com o que a equipe ensina
 * a ele. Sem servidor, as perguntas de rotina continuam respondidas aqui mesmo.
 */

type Msg = { id: string; papel: "voce" | "cerebro"; texto: string; fonte?: "dados" | "ia"; em?: number };
type Chat = { id: string; titulo: string; projetoId: string | null; msgs: Msg[]; criadoEm: number; atualizadoEm: number; fixado?: boolean; modo?: Modo };
type Modo = "operacao" | "imoveis" | "mercado" | "anuncio";

/* Modos de uso (o "jeito ChatGPT" da Windoor): o modo vai como contexto na
   conversa; o motor é o mesmo. Só "Operação" usa a resposta local por números. */
const MODOS: { id: Modo; rotulo: string; dica: string; contexto: string; sugestoes: string[] }[] = [
  { id: "operacao", rotulo: "Operação", dica: "Números do painel, Imoview e Gabi", contexto: "", sugestoes: [] },
  { id: "imoveis", rotulo: "Imóveis", dica: "Encontrar no estoque da MAFUZ", contexto: "Modo busca de imóveis: responda com imóveis do estoque publicado da MAFUZ (código, bairro, valor). Não invente imóveis.", sugestoes: ["Casa em condomínio em Nova Lima com 4 suítes", "Apartamento no Vila da Serra até R$ 3 milhões", "Cobertura com terraço no Belvedere"] },
  { id: "mercado", rotulo: "Mercado", dica: "Preço por m², comparativos, tendência", contexto: "Modo mercado: análise de preço por m², comparativos entre bairros e tendência do alto padrão. Use só os dados que você tem e diga quando não tiver.", sugestoes: ["Compare Vila da Serra e Vale do Sereno", "Como está a procura por casas em Alphaville?", "Quais bairros mais geraram atendimentos no mês?"] },
  { id: "anuncio", rotulo: "Anúncio", dica: "Títulos, descrições e posts", contexto: "Modo redação de anúncio para corretor: título, descrição e chamada curta, tom sofisticado e sem emojis, sem inventar características que não foram informadas.", sugestoes: ["Título curto para cobertura com terraço", "Descrição para casa de 4 suítes em condomínio", "Legenda de Instagram para apartamento de alto padrão"] },
];
type Projeto = { id: string; nome: string; instrucoes: string; criadoEm: number };
type Memoria = { id: string; texto: string; autor?: string; criadaEm: number };

const CHAVE_MEMORIAS = "mfz-cerebro-memorias";
const chaveChats = (u?: string) => `mfz-cerebro-chats:${u || "anon"}`;
const chaveProjetos = (u?: string) => `mfz-cerebro-projetos:${u || "anon"}`;

const lerLocal = <T,>(k: string, padrao: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
};
const gravarLocal = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* navegação privada */
  }
};

const uid = () => Math.random().toString(36).slice(2, 10);
const saudacao = () => {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};
const tituloDe = (q: string) => (q.length > 48 ? `${q.slice(0, 46).trim()}…` : q);

const grupoData = (ts: number) => {
  const d = new Date(ts);
  const hoje = new Date();
  const dias = Math.floor((new Date(hoje.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (dias <= 0) return "Hoje";
  if (dias === 1) return "Ontem";
  if (dias < 7) return "Últimos 7 dias";
  if (dias < 30) return "Últimos 30 dias";
  return "Anteriores";
};

const Markdown = ({ texto }: { texto: string }) => (
  <div className="cerebro-md text-[15px] leading-relaxed">
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{texto}</ReactMarkdown>
  </div>
);

const Rotulo = ({ children }: { children: React.ReactNode }) => (
  <p className="px-2 pb-2 pt-5 font-display text-[9px] uppercase tracking-[0.3em] text-muted-foreground">{children}</p>
);

const SegundoCerebro = () => {
  const { profile, user } = useAuth();
  const { agencyId } = useAgencyId();
  const [fatos, setFatos] = useState<Fatos | null>(null);
  const [lendo, setLendo] = useState(true);
  const [chats, setChats] = useState<Chat[]>(() => lerLocal<Chat[]>(chaveChats(user?.id), []));
  const [projetos, setProjetos] = useState<Projeto[]>(() => lerLocal<Projeto[]>(chaveProjetos(user?.id), []));
  const [chatId, setChatId] = useState<string | null>(null);
  const [projetoAtivo, setProjetoAtivo] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [memorias, setMemorias] = useState<Memoria[]>([]);
  const [nota, setNota] = useState("");
  const [servidor, setServidor] = useState<"verificando" | "online" | "offline">(GABI_BASE ? "verificando" : "offline");
  const [contexto, setContexto] = useState<{ conversas?: number } | null>(null);
  const [painelMemoria, setPainelMemoria] = useState(false);
  const [busca, setBusca] = useState("");
  const [editandoProjeto, setEditandoProjeto] = useState<Projeto | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [modoNovo, setModoNovo] = useState<Modo>("operacao");
  const fim = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  const primeiroNome = (profile?.full_name || user?.email || "").split(/[\s@]/)[0];
  const chat = chats.find((c) => c.id === chatId) || null;
  const msgs = chat?.msgs || [];
  const projeto = projetos.find((p) => p.id === (chat?.projetoId ?? projetoAtivo)) || null;

  // Recarrega quando o usuário muda (cada pessoa tem o próprio histórico).
  useEffect(() => {
    setChats(lerLocal<Chat[]>(chaveChats(user?.id), []));
    setProjetos(lerLocal<Projeto[]>(chaveProjetos(user?.id), []));
  }, [user?.id]);
  useEffect(() => gravarLocal(chaveChats(user?.id), chats.slice(0, 120)), [chats, user?.id]);
  useEffect(() => gravarLocal(chaveProjetos(user?.id), projetos), [projetos, user?.id]);

  const atualizar = useCallback(async () => {
    setLendo(true);
    try {
      setFatos(await coletarFatos(agencyId));
    } finally {
      setLendo(false);
    }
  }, [agencyId]);
  useEffect(() => {
    atualizar();
  }, [atualizar]);

  // Memórias da equipe (servidor, com cópia local de reserva)
  useEffect(() => {
    let vivo = true;
    if (!GABI_BASE) {
      setMemorias(lerLocal<Memoria[]>(CHAVE_MEMORIAS, []));
      return;
    }
    chamarPainel<{ memorias: Memoria[]; conversas: number }>("/painel/cerebro/memorias", { timeoutMs: 12000 })
      .then((r) => {
        if (!vivo) return;
        setServidor("online");
        setMemorias(r.memorias || []);
        setContexto({ conversas: r.conversas });
      })
      .catch(() => {
        if (!vivo) return;
        setServidor("offline");
        setMemorias(lerLocal<Memoria[]>(CHAVE_MEMORIAS, []));
      });
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    fim.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length, pensando]);

  const gravarMsgs = (id: string, f: (m: Msg[]) => Msg[]) =>
    setChats((cs) => cs.map((c) => (c.id === id ? { ...c, msgs: f(c.msgs), atualizadoEm: Date.now() } : c)));

  const perguntar = async (pergunta: string, reaproveitarId?: string) => {
    const q = pergunta.trim();
    if (!q || pensando) return;
    setTexto("");
    let id = reaproveitarId || chatId;
    const minha: Msg = { id: uid(), papel: "voce", texto: q, em: Date.now() };
    if (!id) {
      id = uid();
      const novo: Chat = { id, titulo: tituloDe(q), projetoId: projetoAtivo, msgs: [minha], criadoEm: Date.now(), atualizadoEm: Date.now(), modo: modoNovo };
      setChats((cs) => [novo, ...cs]);
      setChatId(id);
    } else if (!reaproveitarId) {
      gravarMsgs(id, (m) => [...m, minha]);
    }
    setPensando(true);
    const f = fatos ?? (await coletarFatos(agencyId).catch(() => null));
    if (f && !fatos) setFatos(f);
    const modo = MODOS.find((x) => x.id === (chats.find((c) => c.id === id)?.modo ?? modoNovo)) ?? MODOS[0];
    const rascunho = f && modo.id === "operacao" ? responderLocal(q, f) : null;
    const anteriores = (chats.find((c) => c.id === id)?.msgs || []).filter((m) => m.id !== minha.id);
    const instrucao: { papel: string; texto: string }[] = projeto?.instrucoes?.trim()
      ? [{ papel: "voce", texto: `[Contexto do projeto "${projeto.nome}"] ${projeto.instrucoes.trim()}` }]
      : [];
    if (modo.contexto) instrucao.push({ papel: "voce", texto: `[${modo.rotulo}] ${modo.contexto}` });

    let resposta: Msg | null = null;
    if (servidor !== "offline" && f) {
      try {
        const r = await chamarPainel<{ resposta: string }>("/painel/cerebro", {
          method: "POST",
          timeoutMs: 45000,
          body: JSON.stringify({
            pergunta: q,
            rascunho,
            fatos: fatosParaServidor(f),
            historico: [...instrucao, ...[...anteriores, minha].slice(-10).map((m) => ({ papel: m.papel, texto: m.texto }))],
          }),
        });
        if (r.resposta) resposta = { id: uid(), papel: "cerebro", texto: r.resposta, fonte: "ia", em: Date.now() };
        setServidor("online");
      } catch {
        setServidor("offline");
      }
    }
    if (!resposta) {
      resposta = {
        id: uid(),
        papel: "cerebro",
        fonte: "dados",
        em: Date.now(),
        texto:
          rascunho ||
          (f
            ? "Ainda não sei responder isso só com os números do painel. Com o servidor da Gabi ligado eu cruzo também as conversas do WhatsApp e as anotações da equipe.\n\nPergunte, por exemplo: *" +
              PERGUNTAS_SUGERIDAS.slice(0, 3).join("*, *") +
              "*."
            : "Não consegui ler os dados do painel agora. Confira a conexão e tente de novo."),
      };
    }
    gravarMsgs(id, (m) => [...m, resposta!]);
    setPensando(false);
    campo.current?.focus();
  };

  const refazer = () => {
    if (!chat || pensando) return;
    const ultimaPergunta = [...chat.msgs].reverse().find((m) => m.papel === "voce");
    if (!ultimaPergunta) return;
    gravarMsgs(chat.id, (m) => (m[m.length - 1]?.papel === "cerebro" ? m.slice(0, -1) : m));
    perguntar(ultimaPergunta.texto, chat.id);
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    perguntar(texto);
  };

  const novaConversa = (projetoId: string | null = null) => {
    setChatId(null);
    setProjetoAtivo(projetoId);
    setMenuAberto(false);
    setTimeout(() => campo.current?.focus(), 50);
  };

  const apagarChat = (id: string) => {
    setChats((cs) => cs.filter((c) => c.id !== id));
    if (chatId === id) setChatId(null);
  };
  const fixarChat = (id: string) => setChats((cs) => cs.map((c) => (c.id === id ? { ...c, fixado: !c.fixado } : c)));
  const moverChat = (id: string, projetoId: string | null) => setChats((cs) => cs.map((c) => (c.id === id ? { ...c, projetoId } : c)));

  const salvarProjeto = (p: Projeto) => {
    setProjetos((ps) => (ps.some((x) => x.id === p.id) ? ps.map((x) => (x.id === p.id ? p : x)) : [p, ...ps]));
    setEditandoProjeto(null);
  };
  const apagarProjeto = (id: string) => {
    setProjetos((ps) => ps.filter((p) => p.id !== id));
    setChats((cs) => cs.map((c) => (c.projetoId === id ? { ...c, projetoId: null } : c)));
    if (projetoAtivo === id) setProjetoAtivo(null);
    setEditandoProjeto(null);
  };

  const exportar = () => {
    if (!chat) return;
    const md = [`# ${chat.titulo}`, projeto ? `Projeto: ${projeto.nome}` : "", "", ...chat.msgs.map((m) => `**${m.papel === "voce" ? primeiroNome || "Você" : "2º Cérebro"}**\n\n${m.texto}\n`)].join("\n");
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `2o-cerebro-${chat.titulo.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copiar = async (m: Msg) => {
    try {
      await navigator.clipboard.writeText(m.texto);
      setCopiado(m.id);
      setTimeout(() => setCopiado(null), 1500);
    } catch {
      /* sem permissão */
    }
  };

  const guardarNota = async () => {
    const t = nota.trim();
    if (!t) return;
    setNota("");
    const nova: Memoria = { id: uid(), texto: t, autor: primeiroNome, criadaEm: Date.now() };
    if (servidor === "online") {
      try {
        const r = await chamarPainel<{ memoria: Memoria }>("/painel/cerebro/memorias", { method: "POST", body: JSON.stringify({ texto: t }) });
        setMemorias((m) => [r.memoria || nova, ...m]);
        return;
      } catch {
        /* cai para o local */
      }
    }
    setMemorias((m) => {
      const lista = [nova, ...m];
      gravarLocal(CHAVE_MEMORIAS, lista);
      return lista;
    });
  };

  const guardarResposta = (m: Msg) => {
    setNota(m.texto.slice(0, 600));
    setPainelMemoria(true);
  };

  const apagarNota = async (id: string) => {
    setMemorias((m) => {
      const lista = m.filter((x) => x.id !== id);
      gravarLocal(CHAVE_MEMORIAS, lista);
      return lista;
    });
    if (servidor === "online") chamarPainel(`/painel/cerebro/memorias?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
  };

  const fontes = useMemo(
    () => [
      { nome: "Carteira", valor: fatos ? `${fatos.carteira.publicados.toLocaleString("pt-BR")} imóveis` : "·" },
      { nome: "Leads", valor: fatos ? `${fatos.leads.trimestre.toLocaleString("pt-BR")} em 90 dias` : "·" },
      { nome: "Agenda", valor: fatos ? `${fatos.visitas.semanaTotal} visitas na semana` : "·" },
      { nome: "WhatsApp · Gabi", valor: servidor === "online" ? `${(contexto?.conversas ?? 0).toLocaleString("pt-BR")} conversas` : "servidor desligado" },
      { nome: "Anotações", valor: `${memorias.length}` },
    ],
    [fatos, servidor, contexto, memorias.length],
  );

  // Histórico filtrado e agrupado
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return chats
      .filter((c) => (projetoAtivo && !chatId ? c.projetoId === projetoAtivo : true))
      .filter((c) => !t || c.titulo.toLowerCase().includes(t) || c.msgs.some((m) => m.texto.toLowerCase().includes(t)))
      .sort((a, b) => Number(!!b.fixado) - Number(!!a.fixado) || b.atualizadoEm - a.atualizadoEm);
  }, [chats, busca, projetoAtivo, chatId]);
  const grupos = useMemo(() => {
    const g: { nome: string; itens: Chat[] }[] = [];
    for (const c of lista) {
      const nome = c.fixado ? "Fixadas" : grupoData(c.atualizadoEm);
      const achou = g.find((x) => x.nome === nome);
      if (achou) achou.itens.push(c);
      else g.push({ nome, itens: [c] });
    }
    return g;
  }, [lista]);

  const vazio = msgs.length === 0;
  const status =
    servidor === "online" ? "IA conectada" : servidor === "verificando" ? "Conectando" : "Respostas pelos dados do painel";

  const campoPergunta = (
    <form onSubmit={enviar} className="w-full">
      <div className="flex items-end gap-2 border border-border bg-background transition-colors focus-within:border-foreground">
        <textarea
          ref={campo}
          id="cerebro-pergunta"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              perguntar(texto);
            }
          }}
          rows={1}
          placeholder="Pergunte sobre captações, visitas, corretores, leads…"
          className="max-h-40 min-h-[54px] flex-1 resize-none bg-transparent px-4 py-4 text-[15px] placeholder:text-muted-foreground/70 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!texto.trim() || pensando}
          aria-label="Perguntar"
          className="m-2 flex h-10 w-10 shrink-0 items-center justify-center bg-foreground text-background transition-opacity disabled:opacity-20"
        >
          <IconeEnviar size={16} />
        </button>
      </div>
      <p className="mt-2 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className={`h-1.5 w-1.5 ${servidor === "online" ? "bg-emerald-600" : servidor === "verificando" ? "animate-pulse bg-muted-foreground" : "bg-muted-foreground/50"}`} />
          {status}
        </span>
        {projeto && <span className="truncate">Projeto · {projeto.nome}</span>}
      </p>
    </form>
  );

  const barraLateral = (
    <aside className="flex h-full min-h-0 flex-col bg-muted/30">
      <div className="space-y-2 p-3">
        <button
          onClick={() => novaConversa(projetoAtivo)}
          className="flex h-11 w-full items-center justify-between bg-foreground px-4 font-display text-[10px] uppercase tracking-[0.24em] text-background"
        >
          Nova conversa <span aria-hidden>+</span>
        </button>
        <label className="flex h-10 items-center gap-2 border border-border bg-background px-3 text-sm focus-within:border-foreground">
          <IconeBusca size={14} className="text-muted-foreground" />
          <input
            id="cerebro-busca"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar nas conversas"
            className="min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground/70 focus:outline-none"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <div className="flex items-center justify-between pr-2">
          <Rotulo>Projetos</Rotulo>
          <button
            onClick={() => setEditandoProjeto({ id: uid(), nome: "", instrucoes: "", criadoEm: Date.now() })}
            className="pt-3 font-display text-[9px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground"
          >
            + Novo
          </button>
        </div>
        {projetos.length === 0 ? (
          <p className="px-2 text-xs leading-snug text-muted-foreground">
            Agrupe conversas por assunto (lançamento, captação de um condomínio, reunião de diretoria) com instruções próprias.
          </p>
        ) : (
          <ul>
            {projetos.map((p) => {
              const n = chats.filter((c) => c.projetoId === p.id).length;
              const ativo = projetoAtivo === p.id && !chatId;
              return (
                <li key={p.id} className="group flex items-center">
                  <button
                    onClick={() => {
                      setProjetoAtivo(ativo ? null : p.id);
                      setChatId(null);
                    }}
                    className={`flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-sm ${ativo ? "bg-background" : "hover:bg-background/60"}`}
                  >
                    <span className="h-2 w-2 shrink-0 border border-foreground" />
                    <span className="truncate">{p.nome}</span>
                    <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">{n}</span>
                  </button>
                  <button onClick={() => setEditandoProjeto(p)} aria-label={`Editar ${p.nome}`} className="px-2 text-xs text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100">
                    ···
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {grupos.length === 0 ? (
          <>
            <Rotulo>Histórico</Rotulo>
            <p className="px-2 text-xs text-muted-foreground">{busca ? "Nada encontrado." : "As conversas ficam guardadas aqui."}</p>
          </>
        ) : (
          grupos.map((g) => (
            <div key={g.nome}>
              <Rotulo>{g.nome}</Rotulo>
              <ul>
                {g.itens.map((c) => (
                  <li key={c.id} className="group relative">
                    <button
                      onClick={() => {
                        setChatId(c.id);
                        setProjetoAtivo(c.projetoId);
                        setMenuAberto(false);
                      }}
                      className={`block w-full truncate px-2 py-2 pr-16 text-left text-sm ${chatId === c.id ? "bg-background" : "text-foreground/80 hover:bg-background/60"}`}
                      title={c.titulo}
                    >
                      {c.titulo}
                    </button>
                    <span className="absolute right-1 top-1/2 flex -translate-y-1/2 gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <button onClick={() => fixarChat(c.id)} className="px-1 text-[10px] text-muted-foreground hover:text-foreground" aria-label={c.fixado ? "Desafixar" : "Fixar"}>
                        {c.fixado ? "◆" : "◇"}
                      </button>
                      <button onClick={() => apagarChat(c.id)} className="px-1 text-muted-foreground hover:text-foreground" aria-label="Apagar conversa">
                        <IconeFechar size={12} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>

      <button
        onClick={() => setPainelMemoria(true)}
        className="flex items-center justify-between border-t border-border px-4 py-3.5 text-left hover:bg-background/60"
      >
        <span>
          <span className="block font-display text-[10px] uppercase tracking-[0.26em]">Memória da MAFUZ</span>
          <span className="block text-[11px] text-muted-foreground">{memorias.length} anotações · 5 fontes</span>
        </span>
        <IconeNota size={15} />
      </button>
    </aside>
  );

  return (
    <div className="relative grid min-h-[calc(100dvh-11rem)] overflow-hidden border border-border lg:grid-cols-[272px_minmax(0,1fr)]">
      {/* Lateral: fixa no computador, gaveta no celular */}
      <div className="hidden border-r border-border lg:block">{barraLateral}</div>
      <AnimatePresence>
        {menuAberto && (
          <motion.div initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.2 }} className="absolute inset-y-0 left-0 z-20 w-[86%] max-w-[300px] border-r border-border bg-background lg:hidden">
            {barraLateral}
          </motion.div>
        )}
      </AnimatePresence>

      <section className="flex min-h-0 flex-col bg-background">
        <header className="flex h-14 items-center justify-between gap-3 border-b border-border px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setMenuAberto((v) => !v)} className="font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground lg:hidden">
              Conversas
            </button>
            <span className="truncate font-display text-[11px] uppercase tracking-[0.26em]">
              {chat ? chat.titulo : projeto ? projeto.nome : "Mafuz GPT"}
            </span>
          </div>
          <div className="flex items-center gap-4">
            {chat && (
              <>
                {projetos.length > 0 && (
                  <select
                    id="cerebro-mover"
                    value={chat.projetoId || ""}
                    onChange={(e) => moverChat(chat.id, e.target.value || null)}
                    className="hidden h-8 border border-border bg-background px-2 text-xs md:block"
                    aria-label="Projeto da conversa"
                  >
                    <option value="">Sem projeto</option>
                    {projetos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                )}
                <button onClick={exportar} className="hidden font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground sm:block">
                  Exportar
                </button>
              </>
            )}
            <button onClick={() => setPainelMemoria(true)} className="font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground">
              Memória
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 md:px-8">
          {vazio ? (
            <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-14 text-center">
              <GabiEmblema tamanho={92} ativo={pensando} />
              <h2 className="mt-8 font-italico text-3xl italic leading-tight md:text-4xl">
                {saudacao()}
                {primeiroNome ? `, ${primeiroNome}` : ""}.
              </h2>
              <p className="mt-3 max-w-md text-sm text-muted-foreground">
                {projeto
                  ? projeto.instrucoes || `Conversas do projeto ${projeto.nome}.`
                  : "Pergunte o que quiser sobre a operação. Eu cruzo o Imoview, o site, as conversas da Gabi e o que a equipe me ensina."}
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-1" role="radiogroup" aria-label="Modo">
                {MODOS.map((x) => (
                  <button key={x.id} role="radio" aria-checked={modoNovo === x.id} title={x.dica} onClick={() => setModoNovo(x.id)}
                    className={`px-3 py-1.5 font-display text-[10px] uppercase tracking-[0.2em] transition-colors ${modoNovo === x.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
                    {x.rotulo}
                  </button>
                ))}
              </div>
              <div className="mt-3 w-full">{campoPergunta}</div>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {(MODOS.find((x) => x.id === modoNovo)?.sugestoes.length ? MODOS.find((x) => x.id === modoNovo)!.sugestoes : PERGUNTAS_SUGERIDAS).map((p) => (
                  <button key={p} onClick={() => perguntar(p)} className="border border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-foreground hover:text-foreground">
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-9 py-10">
              {msgs.map((m, i) =>
                m.papel === "voce" ? (
                  <div key={m.id} className="flex justify-end">
                    <p className="max-w-[80%] whitespace-pre-wrap bg-muted px-4 py-3 text-[15px]">{m.texto}</p>
                  </div>
                ) : (
                  <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-[24px_minmax(0,1fr)] gap-4">
                    <MafuzMonogram className="mt-1.5 h-4 w-4" strokeWidth={4} />
                    <div className="min-w-0">
                      <Markdown texto={m.texto} />
                      <div className="mt-3 flex flex-wrap items-center gap-4 font-display text-[9px] uppercase tracking-[0.22em] text-muted-foreground">
                        <span>{m.fonte === "ia" ? "IA · painel, WhatsApp e anotações" : "Dados do painel"}</span>
                        <button onClick={() => copiar(m)} className="hover:text-foreground">
                          {copiado === m.id ? "Copiado" : "Copiar"}
                        </button>
                        <button onClick={() => guardarResposta(m)} className="hover:text-foreground">
                          Guardar na memória
                        </button>
                        {i === msgs.length - 1 && (
                          <button onClick={refazer} className="hover:text-foreground">
                            Refazer
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ),
              )}
              <AnimatePresence>
                {pensando && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid grid-cols-[24px_minmax(0,1fr)] gap-4">
                    <MafuzMonogram className="mt-1 h-4 w-4 animate-pulse" strokeWidth={4} />
                    <span className="text-sm text-muted-foreground">Cruzando os dados…</span>
                  </motion.div>
                )}
              </AnimatePresence>
              <div ref={fim} />
            </div>
          )}
        </div>

        {!vazio && <div className="mx-auto w-full max-w-3xl px-4 pb-4 md:px-0">{campoPergunta}</div>}
      </section>

      {/* Memória da equipe */}
      {painelMemoria && (
          <>
            <motion.button
              aria-label="Fechar memória"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              onClick={() => setPainelMemoria(false)}
              className="absolute inset-0 z-30 bg-foreground/10"
            />
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              transition={{ duration: 0.22 }}
              className="absolute inset-y-0 right-0 z-40 flex w-full max-w-[360px] flex-col border-l border-border bg-background"
            >
              <div className="flex h-14 items-center justify-between border-b border-border px-5">
                <span className="font-display text-[11px] uppercase tracking-[0.26em]">Memória da MAFUZ</span>
                <button onClick={() => setPainelMemoria(false)} aria-label="Fechar">
                  <IconeFechar size={15} />
                </button>
              </div>
              <div className="border-b border-border px-5 py-4">
                <p className="font-display text-[9px] uppercase tracking-[0.3em] text-muted-foreground">Alimentado por</p>
                <ul className="mt-2 divide-y divide-border">
                  {fontes.map((f) => (
                    <li key={f.nome} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                      <span>{f.nome}</span>
                      <span className="truncate text-right text-xs tabular-nums text-muted-foreground">{lendo && f.valor === "·" ? "lendo" : f.valor}</span>
                    </li>
                  ))}
                </ul>
                <button onClick={atualizar} className="mt-2 font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground">
                  {lendo ? "Atualizando" : "Atualizar dados"}
                </button>
              </div>
              <div className="border-b border-border px-5 py-4">
                <label htmlFor="cerebro-nota" className="font-display text-[9px] uppercase tracking-[0.3em] text-muted-foreground">
                  Ensinar ao cérebro
                </label>
                <textarea
                  id="cerebro-nota"
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  rows={3}
                  placeholder="Ex.: o proprietário da cobertura 1201 no Belvedere aceita permuta até R$ 2 mi."
                  className="mt-3 w-full resize-none border border-border bg-background px-3 py-2.5 text-sm placeholder:text-muted-foreground/70 focus:border-foreground focus:outline-none"
                />
                <button onClick={guardarNota} disabled={!nota.trim()} className="mt-2 h-10 w-full bg-foreground font-display text-[10px] uppercase tracking-[0.24em] text-background disabled:opacity-30">
                  Guardar na memória
                </button>
                <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                  {servidor === "online" ? "Toda a equipe passa a ter essa informação nas respostas." : "Guardada neste navegador até o servidor da Gabi estar ligado."}
                </p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <p className="font-display text-[9px] uppercase tracking-[0.3em] text-muted-foreground">Anotações · {memorias.length}</p>
                {memorias.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">Nada anotado ainda.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border">
                    {memorias.map((m) => (
                      <li key={m.id} className="group relative py-3 pr-6 text-sm">
                        <p className="leading-snug">{m.texto}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {m.autor ? `${m.autor} · ` : ""}
                          {new Date(m.criadaEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
                        </p>
                        <button onClick={() => apagarNota(m.id)} aria-label="Apagar anotação" className="absolute right-0 top-3 text-muted-foreground opacity-0 hover:text-foreground focus:opacity-100 group-hover:opacity-100">
                          <IconeFechar size={12} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.aside>
          </>
        )}

      {/* Projeto: criar / editar */}
      {editandoProjeto && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-50 flex items-center justify-center bg-foreground/20 p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editandoProjeto.nome.trim()) salvarProjeto({ ...editandoProjeto, nome: editandoProjeto.nome.trim() });
              }}
              className="w-full max-w-md border border-border bg-background p-6"
            >
              <p className="font-display text-[11px] uppercase tracking-[0.26em]">{projetos.some((p) => p.id === editandoProjeto.id) ? "Editar projeto" : "Novo projeto"}</p>
              <label htmlFor="projeto-nome" className="mt-5 block text-xs text-muted-foreground">
                Nome
              </label>
              <input
                id="projeto-nome"
                autoFocus
                value={editandoProjeto.nome}
                onChange={(e) => setEditandoProjeto({ ...editandoProjeto, nome: e.target.value })}
                placeholder="Ex.: Captação Alphaville"
                className="mt-1 h-11 w-full border border-border bg-background px-3 text-sm focus:border-foreground focus:outline-none"
              />
              <label htmlFor="projeto-instrucoes" className="mt-4 block text-xs text-muted-foreground">
                Instruções (acompanham todas as perguntas deste projeto)
              </label>
              <textarea
                id="projeto-instrucoes"
                value={editandoProjeto.instrucoes}
                onChange={(e) => setEditandoProjeto({ ...editandoProjeto, instrucoes: e.target.value })}
                rows={4}
                placeholder="Ex.: foque em casas acima de R$ 5 mi no Alphaville e compare sempre com o mês anterior."
                className="mt-1 w-full resize-none border border-border bg-background px-3 py-2.5 text-sm focus:border-foreground focus:outline-none"
              />
              <div className="mt-5 flex items-center justify-between gap-3">
                {projetos.some((p) => p.id === editandoProjeto.id) ? (
                  <button type="button" onClick={() => apagarProjeto(editandoProjeto.id)} className="text-xs text-muted-foreground hover:text-foreground">
                    Apagar projeto
                  </button>
                ) : (
                  <span />
                )}
                <span className="flex gap-2">
                  <button type="button" onClick={() => setEditandoProjeto(null)} className="h-10 border border-border px-4 font-display text-[10px] uppercase tracking-[0.2em]">
                    Cancelar
                  </button>
                  <button type="submit" disabled={!editandoProjeto.nome.trim()} className="h-10 bg-foreground px-4 font-display text-[10px] uppercase tracking-[0.2em] text-background disabled:opacity-30">
                    Salvar
                  </button>
                </span>
              </div>
            </form>
          </motion.div>
        )}
    </div>
  );
};

export default SegundoCerebro;
