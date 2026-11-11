import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bot, Loader2, Pause, Play, Search, Send, Sparkles, UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MafuzMonogram } from "@/components/BrandLogo";

/**
 * Conversas do WhatsApp da MAFUZ ao vivo, dentro do painel.
 *
 * Corretores e administração veem todas as conversas da Gabi, leem o histórico
 * e respondem daqui: a mensagem sai pelo número da MAFUZ e a Gabi fica em
 * silêncio por 60 minutos naquela conversa (ou até alguém devolver para ela).
 * Os dados vêm do servidor da Gabi, que confere o login e o papel de quem pede.
 */

type Resumo = {
  fone: string;
  nome: string;
  exibicao: string;
  ultima: { papel: string; texto: string; ts: number } | null;
  atualizadaEm: number;
  status: "gabi" | "corretor" | "pausada";
  pausadaAte: number;
  carteira: "venda" | "locacao";
  fonte: string | null;
  visitas: number;
  encaminhada: boolean;
};
type Mensagem = { papel: "cliente" | "agente" | "equipe"; texto: string; ts: number; autor: string | null };
type Detalhe = Resumo & { historico: Mensagem[]; busca: Record<string, unknown>; imoveis: { codigo: string; tipo: string; bairro: string; preco: string; url: string }[] };

const BASE = (() => {
  const u = (import.meta.env.VITE_GABI_API_URL as string | undefined) || (import.meta.env.VITE_GABI_CHAT_URL as string | undefined) || "";
  try {
    return u ? new URL(u).origin : "";
  } catch {
    return "";
  }
})();

const hora = (ts: number) => {
  const d = new Date(ts);
  const hoje = new Date();
  return d.toDateString() === hoje.toDateString()
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

const iniciais = (nome: string, fone: string) =>
  (nome || "").trim()
    ? nome
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0])
        .join("")
        .toUpperCase()
    : fone.slice(-2);

const Selo = ({ status }: { status: Resumo["status"] }) => (
  <span
    className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.14em] ${
      status === "gabi" ? "bg-foreground text-background" : status === "corretor" ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"
    }`}
  >
    {status === "gabi" ? "Gabi" : status === "corretor" ? "Corretor" : "Pausada"}
  </span>
);

const ConversasWhatsApp = () => {
  const [lista, setLista] = useState<Resumo[]>([]);
  const [ativa, setAtiva] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const ultimoTamanho = useRef(0);

  const chamar = useCallback(async (caminho: string, opcoes: RequestInit = {}) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sessão expirada. Entre de novo.");
    const r = await fetch(`${BASE}${caminho}`, {
      ...opcoes,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(opcoes.headers || {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || `Servidor respondeu ${r.status}`);
    return j;
  }, []);

  // Lista: atualiza a cada 5 s
  useEffect(() => {
    if (!BASE) {
      setErro("O endereço do servidor da Gabi não está configurado (VITE_GABI_CHAT_URL).");
      setCarregando(false);
      return;
    }
    let vivo = true;
    const carregar = async () => {
      try {
        const j = await chamar(`/painel/conversas?q=${encodeURIComponent(busca)}`);
        if (!vivo) return;
        setLista(j.conversas || []);
        setErro(null);
      } catch (e) {
        if (vivo) setErro((e as Error).message === "Failed to fetch" ? "Não foi possível falar com o servidor da Gabi. Confira se a versão 4.2 está publicada na Railway." : (e as Error).message);
      } finally {
        if (vivo) setCarregando(false);
      }
    };
    carregar();
    const t = setInterval(carregar, 5000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [busca, chamar]);

  // Conversa aberta: atualiza a cada 3 s
  useEffect(() => {
    if (!ativa) return;
    let vivo = true;
    const carregar = async () => {
      try {
        const j = (await chamar(`/painel/conversa?fone=${encodeURIComponent(ativa)}`)) as Detalhe;
        if (vivo) setDetalhe(j);
      } catch {
        /* a lista mostra o erro */
      }
    };
    carregar();
    const t = setInterval(carregar, 3000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [ativa, chamar]);

  useEffect(() => {
    const n = detalhe?.historico.length ?? 0;
    if (n !== ultimoTamanho.current) {
      ultimoTamanho.current = n;
      fim.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [detalhe]);

  // Rascunho da resposta feito pela IA com o contexto da conversa. Quem revisa e envia é o corretor.
  const [sugerindo, setSugerindo] = useState(false);
  const sugerir = async () => {
    if (!ativa || sugerindo) return;
    setSugerindo(true);
    try {
      const j = (await chamar("/painel/sugestao", { method: "POST", body: JSON.stringify({ fone: ativa, instrucao: texto.trim() || undefined }) })) as { sugestao: string };
      setTexto(j.sugestao);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSugerindo(false);
    }
  };

  const enviar = async () => {
    const t = texto.trim();
    if (!t || !ativa || enviando) return;
    setEnviando(true);
    try {
      await chamar("/painel/enviar", { method: "POST", body: JSON.stringify({ fone: ativa, texto: t }) });
      setTexto("");
      const j = (await chamar(`/painel/conversa?fone=${encodeURIComponent(ativa)}`)) as Detalhe;
      setDetalhe(j);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const alternarGabi = async () => {
    if (!detalhe) return;
    const acao = detalhe.status === "gabi" ? "pausar" : "retomar";
    try {
      const j = await chamar("/painel/gabi", { method: "POST", body: JSON.stringify({ fone: detalhe.fone, acao }) });
      setDetalhe((d) => (d ? { ...d, ...j.conversa } : d));
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const agrupado = useMemo(() => detalhe?.historico ?? [], [detalhe]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-light uppercase tracking-[0.08em]">Conversas</h2>
          <p className="mt-1 text-sm text-muted-foreground">WhatsApp da MAFUZ ao vivo. Ao responder daqui, a Gabi silencia por 60 minutos naquela conversa.</p>
        </div>
        {erro && <p className="max-w-md text-xs text-destructive">{erro}</p>}
      </div>

      <div className="grid h-[calc(100svh-260px)] min-h-[520px] overflow-hidden border border-border bg-card md:grid-cols-[340px_minmax(0,1fr)]">
        {/* Lista */}
        <aside className={`flex min-h-0 flex-col border-r border-border ${ativa ? "hidden md:flex" : "flex"}`}>
          <div className="border-b border-border p-3">
            <label className="flex h-10 items-center gap-2 bg-muted/60 px-3">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome ou telefone"
                className="w-full bg-transparent text-sm focus:outline-none"
                aria-label="Buscar conversa"
              />
            </label>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {carregando && (
              <li className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Carregando conversas
              </li>
            )}
            {!carregando && !lista.length && !erro && <li className="p-4 text-sm text-muted-foreground">Nenhuma conversa ainda.</li>}
            {lista.map((c) => (
              <li key={c.fone}>
                <button
                  onClick={() => {
                    setAtiva(c.fone);
                    setDetalhe(null);
                    ultimoTamanho.current = 0;
                  }}
                  className={`flex w-full items-start gap-3 border-b border-border px-3 py-3 text-left transition-colors hover:bg-muted/50 ${ativa === c.fone ? "bg-muted" : ""}`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-stone font-display text-xs">{iniciais(c.nome, c.fone)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{c.nome || c.exibicao}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{c.ultima ? hora(c.ultima.ts) : ""}</span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-muted-foreground">
                        {c.ultima?.papel === "agente" ? "Gabi: " : c.ultima?.papel === "equipe" ? "Equipe: " : ""}
                        {c.ultima?.texto}
                      </span>
                      <Selo status={c.status} />
                    </span>
                    {c.encaminhada && <span className="mt-1 inline-block text-[10px] uppercase tracking-[0.14em] text-amber-600">aguarda corretor</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Conversa */}
        <section className={`min-h-0 flex-col ${ativa ? "flex" : "hidden md:flex"}`}>
          {!ativa ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground">
              <MafuzMonogram className="h-10 w-10 opacity-30" strokeWidth={3} />
              Escolha uma conversa para ler e responder.
            </div>
          ) : (
            <>
              <header className="flex items-center gap-3 border-b border-border px-3 py-2.5">
                <button className="md:hidden" onClick={() => setAtiva(null)} aria-label="Voltar para a lista">
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone font-display text-xs">
                  {detalhe ? iniciais(detalhe.nome, detalhe.fone) : "··"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{detalhe?.nome || detalhe?.exibicao || "Carregando"}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {detalhe ? `${detalhe.exibicao} · ${detalhe.carteira === "locacao" ? "Locação" : "Venda"}${detalhe.fonte ? ` · veio por ${detalhe.fonte}` : ""}` : ""}
                  </div>
                </div>
                {detalhe && <Selo status={detalhe.status} />}
                {detalhe && (
                  <button
                    onClick={alternarGabi}
                    className="inline-flex h-9 items-center gap-1.5 border border-border px-3 text-[11px] uppercase tracking-[0.14em] hover:border-foreground/60"
                    title={detalhe.status === "gabi" ? "A Gabi para de responder esta conversa" : "A Gabi volta a responder"}
                  >
                    {detalhe.status === "gabi" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span className="hidden sm:inline">{detalhe.status === "gabi" ? "Pausar Gabi" : "Devolver à Gabi"}</span>
                  </button>
                )}
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto bg-[#efece6] px-3 py-4 dark:bg-[#141413] md:px-6">
                {!detalhe && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                  </div>
                )}
                <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
                  {agrupado.map((m, i) => {
                    const cliente = m.papel === "cliente";
                    return (
                      <div
                        key={`${m.ts}-${i}`}
                        className={`max-w-[80%] rounded-2xl px-3 py-2 text-[14px] leading-snug shadow-[0_1px_1px_rgba(0,0,0,0.06)] ${
                          cliente
                            ? "self-start rounded-tl-sm bg-white text-[#111110] dark:bg-[#262625] dark:text-[#f0efeb]"
                            : m.papel === "agente"
                              ? "self-end rounded-tr-sm bg-[#1f1f1d] text-[#f5f3ee]"
                              : "self-end rounded-tr-sm bg-emerald-700 text-white"
                        }`}
                      >
                        {!cliente && (
                          <span className="mb-0.5 flex items-center gap-1 text-[10px] uppercase tracking-[0.14em] opacity-70">
                            {m.papel === "agente" ? <Bot className="h-3 w-3" /> : <UserRound className="h-3 w-3" />}
                            {m.papel === "agente" ? "Gabi" : m.autor || "Equipe"}
                          </span>
                        )}
                        <span className="whitespace-pre-wrap break-words">{m.texto}</span>
                        <span className="mt-0.5 block text-right text-[10px] tabular-nums opacity-50">{hora(m.ts)}</span>
                      </div>
                    );
                  })}
                  <div ref={fim} />
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  enviar();
                }}
                className="flex items-end gap-2 border-t border-border p-3"
              >
                <textarea
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      enviar();
                    }
                  }}
                  rows={1}
                  placeholder="Escreva como corretor da MAFUZ (Enter envia, Shift + Enter quebra a linha)"
                  className="max-h-40 min-h-[44px] flex-1 resize-y border border-border bg-background px-3 py-2.5 text-sm focus:border-foreground focus:outline-none"
                  aria-label="Mensagem para o cliente"
                />
                <button
                  type="button"
                  onClick={sugerir}
                  disabled={sugerindo || enviando}
                  title="Sugerir resposta com a IA. Se já houver texto, ele vira a instrução (ex.: propor visita no sábado)."
                  className="flex h-11 shrink-0 items-center gap-2 border border-border px-3 font-display text-[10px] uppercase tracking-[0.18em] hover:border-foreground disabled:opacity-40"
                  aria-label="Sugerir resposta"
                >
                  {sugerindo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  <span className="hidden md:inline">Sugerir</span>
                </button>
                <button
                  type="submit"
                  disabled={!texto.trim() || enviando}
                  className="flex h-11 w-11 items-center justify-center bg-foreground text-background disabled:opacity-30"
                  aria-label="Enviar pelo WhatsApp"
                >
                  {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default ConversasWhatsApp;
