import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUp, Loader2, ExternalLink, Volume2, VolumeX, Mic, MicOff, AudioLines, Send } from "lucide-react";
import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import Navbar from "@/components/Navbar";
import GabiEmblema from "@/components/GabiEmblema";
import { properties, type Property } from "@/data/properties";
import { getRankedRecommendations, stripPropertyIds } from "@/lib/aiPropertyRecommendations";
import { fetchDbProperty, isUuid } from "@/lib/dbProperty";
import ResultadosGabi, { type ImovelGabi } from "@/components/ai/ResultadosGabi";
import RefinosGabi, { type RefinoGabi } from "@/components/ai/RefinosGabi";
import { stripBriefingTag } from "@/lib/searchBriefing";
import { BRAND_NAME, BRAND_AI_NAME } from "@/lib/brand";
import { ajustarAlturaDoCampo, CAMPO_MAX_PX } from "@/lib/textareaAutosize";
import { linkGabi, msgBusca } from "@/lib/mensagensGabi";

interface Message {
  role: "user" | "assistant";
  content: string;
  /** Imóveis da busca da Gabi (os 5 mais compatíveis, com o % de combinação). */
  imoveis?: ImovelGabi[];
  /** Até 3 perguntas com respostas prontas para refinar a busca. */
  refinos?: RefinoGabi[];
  /** O que a Gabi entendeu do pedido, em etiquetas curtas. */
  entendido?: string[];
}

// A IA do site responde SÓ pelo mesmo cérebro da Gabi do WhatsApp (servidor do
// agente, VITE_GABI_CHAT_URL): conversa, sem formulário de briefing, e devolve os
// imóveis da carteira inteira ordenados pelo percentual de compatibilidade.
// A antiga função reserva (market-ai, compartilhada com outra marca) saiu: era ela
// que devolvia o briefing com campos a preencher. Se o servidor não responder, a
// página oferece continuar pelo WhatsApp com a pergunta já escrita.
// 1º a função do próprio site (OpenAI direto, não depende de outro servidor);
// 2º o servidor da Gabi na Railway, se estiver no ar.
const CHAT_URLS = ["/.netlify/functions/gabi-chat", import.meta.env.VITE_GABI_CHAT_URL as string | undefined].filter(Boolean) as string[];

/**
 * A função market-ai é compartilhada com outra marca no mesmo backend. Esta
 * mensagem de sistema, enviada pelo site, fixa o contexto MAFUZ em toda conversa
 * sem alterar o servidor.
 */
const MAFUZ_CONTEXT = {
  role: "system",
  content:
    "Contexto obrigatório: você é a Gabi IA, assistente da Mafuz Imóveis de Luxo (CRECI MG 7035), imobiliária de alto padrão com unidades no Vila da Serra, no Alphaville Lagoa dos Ingleses (Nova Lima) e em Lagoa Santa. Fale sempre em nome da Mafuz e nunca cite outra marca ou plataforma. Links de imóveis são do site mafuzimoveisdeluxo.com. Para visitas e negociação, indique o WhatsApp da Gabi, (31) 3157-8732. Nunca use travessões. Não invente números de mercado: sem fonte, diga que um corretor da Mafuz traz o estudo completo.",
};

const suggestions = [
  "Quanto vale meu imóvel hoje?",
  "Casas no Alphaville Lagoa dos Ingleses",
  "Comparar Vila da Serra e Belvedere",
  "Apartamentos de 4 suítes em Lourdes",
];

interface DisplayProperty {
  title: string;
  image: string;
  price: string;
  location: string;
  area: number;
  bedrooms: number;
  href: string;
}

const staticPropertyMap: Record<string, DisplayProperty> = {};
properties.forEach(p => {
  staticPropertyMap[p.id] = {
    title: p.title,
    image: p.image,
    price: p.price,
    location: p.location,
    area: p.area,
    bedrooms: p.bedrooms,
    href: `/imovel/${p.id}`,
  };
});

// Cache de imóveis buscados do Supabase (UUIDs emitidos pelo modelo).
// Compartilhado entre renders pra evitar refetch enquanto a página vive.
const dbPropertyCache: Map<string, DisplayProperty | null> = new Map();
const inflightFetches: Map<string, Promise<DisplayProperty | null>> = new Map();

const propertyToDisplay = (p: Property): DisplayProperty => ({
  title: p.title,
  image: p.image,
  price: p.price,
  location: p.location,
  area: p.area,
  bedrooms: p.bedrooms,
  href: `/imovel/${p.id}`,
});

// Tira do texto renderizado as duas tags de contrato ([ID:...] e [BRIEFING:{...}]) —
// elas viram UI, o usuário nunca as vê.
const cleanContent = (content: string) => stripBriefingTag(stripPropertyIds(content));

interface Props {
  /**
   * Modo embutido: sem navbar e ocupando a altura do container em vez da tela.
   *
   * É como a "Minha Conta" abre a Gabi IA (item 105). Antes o painel montava esta
   * MESMA página dentro de um `<iframe src="/mercado?internal=1">`, e o iframe
   * criava três diferenças que não eram de design:
   *
   *   1. microfone morto — `getUserMedia` exige delegação por Permissions Policy
   *      (`allow="microphone"`), e sem ela o botão de falar falha calado;
   *   2. link de imóvel abrindo DENTRO da caixinha — o `<Link>` do react-router
   *      navega no documento do iframe, então a ficha do imóvel aparecia num
   *      quadro de 420px preso no meio do painel;
   *   3. um segundo bundle da aplicação inteira carregado do zero, com sessão e
   *      cache próprios.
   *
   * Como componente, é literalmente o mesmo código no mesmo documento — que é o
   * que "idêntica à Gabi IA pública" quer dizer.
   */
  embedded?: boolean;
}

const MarketIntelligencePage = ({ embedded }: Props = {}) => {
  /* O `?internal=1` continua valendo: é o que faz a página funcionar embutida
     para quem já tem o link antigo, e o que permite abri-la assim direto. */
  const isEmbedded =
    embedded ??
    (typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("internal") === "1");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  // Tick incrementa quando dados do Supabase chegam → força re-render dos cards
  const [resolveTick, setResolveTick] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const synthRef = useRef<SpeechSynthesisUtterance | null>(null);
  const recognitionRef = useRef<any>(null);
  const lastSpokenRef = useRef<string>("");

  // Resolve um ID em DisplayProperty. Para UUIDs ainda não cacheados,
  // dispara fetch assíncrono e retorna placeholder enquanto carrega.
  const getDisplayProperty = useCallback((id: string): DisplayProperty => {
    const fromStatic = staticPropertyMap[id];
    if (fromStatic) return fromStatic;

    if (isUuid(id)) {
      const cached = dbPropertyCache.get(id);
      if (cached) return cached;
      // Dispara fetch (uma vez por ID)
      if (!inflightFetches.has(id)) {
        const pr = fetchDbProperty(id).then((p) => {
          const display = p ? propertyToDisplay(p) : null;
          dbPropertyCache.set(id, display);
          inflightFetches.delete(id);
          setResolveTick((t) => t + 1);
          return display;
        });
        inflightFetches.set(id, pr);
      }
      // Placeholder enquanto carrega
      return {
        title: "Carregando imóvel...",
        image: properties[0]?.image || "",
        price: "—",
        location: "",
        area: 0,
        bedrooms: 0,
        href: `/imovel/${id}`,
      };
    }

    // ID desconhecido (não-UUID, não-estático) — provavelmente kb- da base privada
    const code = id.replace(/^kb-/, "").toUpperCase();
    return {
      title: `Imóvel do estoque · Código ${code}`,
      image: properties[0]?.image || "",
      price: "Consulte",
      location: `Base ${BRAND_NAME}`,
      area: 0,
      bedrooms: 0,
      href: `/contato?imovel=${encodeURIComponent(id)}&tipo=informacao`,
    };
    // resolveTick na deps pra recomputar quando cache atualiza
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolveTick]);

  // Only auto-scroll when user sends a new message (not when assistant finishes streaming a long list)
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last?.role === "user") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  /* Item 101: o campo cresce com o texto. Depende de `input` porque tem que
     encolher também — a pessoa apaga a pergunta e o campo volta a uma linha —
     e porque `handleSend` limpa o valor, o que exige o mesmo recálculo. */
  useEffect(() => {
    ajustarAlturaDoCampo(inputRef.current);
  }, [input]);

  // Auto-send when ?describe=... arrives from "Descreva seu Imóvel" entry points
  useEffect(() => {
    // Funciona com rotas normais e com a pré-visualização (#/mercado?describe=...).
    const params = new URLSearchParams(window.location.search || window.location.hash.split("?")[1] || "");
    const describe = params.get("describe");
    const city = params.get("city");
    if (describe && messages.length === 0) {
      const prompt = city ? `${describe} (preferência: ${city})` : describe;
      // small delay to ensure UI mounted
      setTimeout(() => handleSend(prompt), 250);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* `window.speechSynthesis` NÃO existe em toda parte: falta na WebView do
     Instagram e do Facebook no Android — de onde vem parte do tráfego real —, em
     navegadores com síntese desativada e no jsdom. Sem esta guarda, o efeito de
     carregar as vozes lança no primeiro render e derruba a Gabi IA inteira por
     causa de um recurso opcional: a pessoa perde o chat para não ganhar a voz.

     Uma função, não um `?.` espalhado: o mesmo objeto é usado em cinco pontos e
     bastava esquecer um. */
  const sintese = (): SpeechSynthesis | null =>
    typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

  const speakText = useCallback((text: string) => {
    const synth = sintese();
    if (!synth) return;
    if (isSpeaking) {
      synth.cancel();
      setIsSpeaking(false);
      return;
    }

    const cleaned = cleanContent(text).replace(/[*#_`]/g, "").replace(/\n+/g, ". ");
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = "pt-BR";
    utterance.rate = 1.05;
    utterance.pitch = 1;

    const voices = synth.getVoices();
    const ptVoice = voices.find(v => v.lang.startsWith("pt-BR")) || voices.find(v => v.lang.startsWith("pt"));
    if (ptVoice) utterance.voice = ptVoice;

    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    synthRef.current = utterance;
    setIsSpeaking(true);
    synth.speak(utterance);
  }, [isSpeaking]);

  useEffect(() => {
    const synth = sintese();
    if (!synth) return;
    synth.getVoices();
    const handler = () => synth.getVoices();
    synth.addEventListener("voiceschanged", handler);
    return () => {
      synth.removeEventListener("voiceschanged", handler);
      synth.cancel();
    };
  }, []);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Seu navegador não suporta reconhecimento de voz.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "pt-BR";
    recognition.continuous = true;
    recognition.interimResults = true;

    let finalTranscript = "";

    recognition.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interim += event.results[i][0].transcript;
        }
      }
      setInput(finalTranscript + interim);
    };

    recognition.onerror = () => setIsRecording(false);
    recognition.onend = () => setIsRecording(false);

    recognitionRef.current = recognition;
    recognition.start();
    setIsRecording(true);
  }, [isRecording]);

  const streamChat = async (allMessages: Message[]) => {
    let resp: Response | null = null;
    for (const url of CHAT_URLS) {
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ messages: [MAFUZ_CONTEXT, ...allMessages] }),
        });
        if (r.ok && r.body) {
          resp = r;
          break;
        }
      } catch {
        /* tenta o próximo */
      }
    }
    if (!resp || !resp.body) throw new Error("Falha na conexão");

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let textBuffer = "";
    let assistantSoFar = "";
    let streamDone = false;

    while (!streamDone) {
      const { done, value } = await reader.read();
      if (done) break;
      textBuffer += decoder.decode(value, { stream: true });

      let newlineIndex: number;
      while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
        let line = textBuffer.slice(0, newlineIndex);
        textBuffer = textBuffer.slice(newlineIndex + 1);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        if (line.startsWith(":") || line.trim() === "") continue;
        if (!line.startsWith("data: ")) continue;
        const jsonStr = line.slice(6).trim();
        if (jsonStr === "[DONE]") { streamDone = true; break; }
        try {
          const parsed = JSON.parse(jsonStr);
          if (parsed.gabi && typeof parsed.gabi === "object") {
            const achados = Array.isArray(parsed.gabi.imoveis) ? (parsed.gabi.imoveis as ImovelGabi[]) : [];
            const refinos = Array.isArray(parsed.gabi.refinos) ? (parsed.gabi.refinos as RefinoGabi[]) : [];
            const entendido = Array.isArray(parsed.gabi.entendido) ? (parsed.gabi.entendido as string[]) : [];
            setMessages(prev => {
              const last = prev[prev.length - 1];
              return last?.role === "assistant" ? prev.map((m, i) => (i === prev.length - 1 ? { ...m, imoveis: achados, refinos, entendido } : m)) : prev;
            });
            continue;
          }
          const content = parsed.choices?.[0]?.delta?.content as string | undefined;
          if (content) {
            assistantSoFar += content;
            setMessages(prev => {
              const last = prev[prev.length - 1];
              if (last?.role === "assistant") {
                return prev.map((m, i) => (i === prev.length - 1 ? { ...m, content: assistantSoFar } : m));
              }
              return [...prev, { role: "assistant", content: assistantSoFar }];
            });
          }
        } catch {
          textBuffer = line + "\n" + textBuffer;
          break;
        }
      }
    }
  };

  const handleSend = async (text?: string) => {
    const msg = text || input.trim();
    if (!msg || isLoading) return;
    sintese()?.cancel();
    setIsSpeaking(false);
    const userMsg: Message = { role: "user", content: msg };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);
    try {
      await streamChat([...messages, userMsg]);
    } catch (e) {
      if (import.meta.env.DEV) console.error(e);
      setMessages(prev => [
        ...prev,
        {
          role: "assistant",
          content: `Estou com uma instabilidade aqui no site agora. Para não te deixar esperando, continuo pelo WhatsApp com a sua pergunta já escrita: [continuar no WhatsApp](${linkGabi(msgBusca(msg))})`,
        },
      ]);
    }
    setIsLoading(false);
  };


  // Auto-speak last assistant message when streaming finishes
  useEffect(() => {
    if (isLoading || !autoSpeak) return;
    const last = messages[messages.length - 1];
    if (last?.role === "assistant" && last.content && last.content !== lastSpokenRef.current) {
      lastSpokenRef.current = last.content;
      speakText(last.content);
    }
  }, [isLoading, messages, autoSpeak, speakText]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  // Send voice message when recording stops and there's input
  const handleVoiceSend = useCallback(() => {
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      // Small delay to let final transcript arrive
      setTimeout(() => {
        setInput(prev => {
          if (prev.trim()) {
            handleSend(prev.trim());
            return "";
          }
          return prev;
        });
      }, 300);
    }
  }, [isRecording]);

  const hasMessages = messages.length > 0;
  const orbIsActive = isLoading || isSpeaking;


  return (
    /* Embutida, a altura é do container do painel — `min-h-screen` faria a
       conversa passar do quadro e o campo de texto sair da vista. */
    <div className={`${isEmbedded ? "h-full min-h-0" : "min-h-screen"} bg-background flex flex-col`}>
      {!isEmbedded && <Navbar />}

      <div className={`flex-1 flex flex-col ${isEmbedded ? "pt-2" : "pt-20"}`}>
        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
            {!hasMessages ? (
              <div className="flex flex-col items-center justify-center min-h-[50vh] sm:min-h-[60vh]">
                {/* Emblema da Gabi */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.8, ease: "easeOut" }}
                  className="mb-2"
                >
                  <GabiEmblema tamanho={128} ativo={orbIsActive} falando={isSpeaking} />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="text-center mb-8"
                >
                  <h2 className="font-display text-2xl text-foreground mb-1">
                    {BRAND_AI_NAME}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Assistente da Mafuz · Nova Lima, BH e Lagoa Santa
                  </p>
                </motion.div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-sm w-full px-2 sm:px-0">
                  {suggestions.map((s, i) => (
                    <motion.button
                      key={i}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.4 + i * 0.04 }}
                      onClick={() => handleSend(s)}
                      className="px-3.5 py-2.5 rounded-xl border border-border/30 text-xs text-muted-foreground hover:text-foreground hover:border-border/60 transition-all text-center"
                    >
                      {s}
                    </motion.button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Emblema menor durante a conversa */}
                <div className="flex justify-center mb-4">
                  <GabiEmblema tamanho={72} ativo={orbIsActive} falando={isSpeaking} />
                </div>

                {messages.map((msg, i) => {
                  const userPrev = i > 0 && messages[i - 1]?.role === "user" ? messages[i - 1].content : "";
                  // Resultado principal: imóveis da busca da Gabi (msg.imoveis). As tags [ID:...]
                  // só aparecem na função reserva (market-ai), quando o servidor da Gabi não responde.
                  const ranked = msg.role === "assistant" && !msg.imoveis?.length
                    ? getRankedRecommendations({ assistantContent: msg.content, userContent: userPrev, limit: 10 })
                    : [];
                  const offMarket: { id: string; title: string }[] = [];
                  const showRanking = ranked.length >= 1;
                  const noMatches = false;
                  const closest = null as { id: string } | null;
                  return (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      {msg.role === "user" ? (
                        <div className="flex justify-end">
                          <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-foreground text-background px-4 py-2.5 text-sm">
                            {msg.content}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="text-sm leading-relaxed text-foreground prose prose-sm max-w-none prose-p:my-1.5 prose-headings:my-2 prose-li:my-0.5 prose-strong:text-foreground prose-a:text-primary">
                            <ReactMarkdown components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4" /> }}>{cleanContent(msg.content)}</ReactMarkdown>
                          </div>

                          <button
                            onClick={() => speakText(msg.content)}
                            className="inline-flex items-center gap-1.5 py-2 px-1 -mx-1 text-[10px] text-muted-foreground/60 hover:text-muted-foreground transition-colors"
                          >
                            {isSpeaking ? (
                              <>
                                <VolumeX className="w-3 h-3" />
                                <span>Parar áudio</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3" />
                                <span>Ouvir resposta</span>
                              </>
                            )}
                          </button>

                          {/* Briefing: substitui o antigo card "24h" por um formulário
                              que já chega preenchido com o que a conversa entregou. */}
                          {/* Imóveis que a Gabi encontrou (top 10 por compatibilidade). */}
                          {msg.imoveis && msg.imoveis.length > 0 && <ResultadosGabi imoveis={msg.imoveis} entendido={msg.entendido} />}

                          {/* Refino: só na resposta mais recente (as antigas já foram respondidas). */}
                          {i === messages.length - 1 && msg.refinos && msg.refinos.length > 0 && (
                            <RefinosGabi refinos={msg.refinos} onEscolher={(m) => handleSend(m)} desabilitado={isLoading} />
                          )}

                          {/* Sem match: oferece a alternativa mais próxima do catálogo */}
                          {closest && (() => {
                            const p = getDisplayProperty(closest.id);
                            return (
                              <Link
                                to={p.href}
                                className="block rounded-xl border border-border/30 bg-secondary/5 p-4 hover:border-primary/30 transition-all group"
                              >
                                <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Mais próximo</div>
                                <div className="flex gap-3">
                                  <div className="w-16 h-14 rounded-lg overflow-hidden shrink-0">
                                    <img src={p.image} alt={p.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">{p.title}</div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">{p.location}</div>
                                    <div className="text-sm font-semibold text-primary mt-1">{p.price}</div>
                                  </div>
                                </div>
                              </Link>
                            );
                          })()}

                          {/* Ranking: 3+ matches → show all with match % */}
                          {showRanking && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                                  {ranked.length} imóveis compatíveis
                                </span>
                                <span className="text-[10px] text-muted-foreground/70">Ordenado por compatibilidade</span>
                              </div>
                              {ranked.map((r, idx) => {
                                const p = getDisplayProperty(r.id);
                                const tone = r.matchPercent >= 85 ? "text-emerald-500" : r.matchPercent >= 70 ? "text-primary" : "text-muted-foreground";
                                // Selo minimalista #1/#2/#3 (ouro/prata/bronze) — apenas para top 3
                                const rankSeal =
                                  idx === 0 ? { color: "text-amber-700", bg: "bg-amber-100", ring: "ring-amber-400/50" }
                                  : idx === 1 ? { color: "text-slate-700", bg: "bg-slate-100", ring: "ring-slate-300/50" }
                                  : idx === 2 ? { color: "text-orange-800", bg: "bg-orange-100", ring: "ring-orange-300/50" }
                                  : null;
                                return (
                                  <Link
                                    key={r.id}
                                    to={p.href}
                                    className="relative flex items-center gap-3 p-3 rounded-xl border border-border/20 hover:border-primary/40 transition-all hover:shadow-sm group bg-secondary/5"
                                  >
                                    <div className="flex flex-col items-center justify-center w-12 shrink-0 gap-1">
                                      {rankSeal ? (
                                        <span className={`flex items-center justify-center h-6 w-6 rounded-full ring-1 ${rankSeal.ring} ${rankSeal.bg} ${rankSeal.color} text-[10px] font-bold tabular-nums`}>
                                          #{idx + 1}
                                        </span>
                                      ) : (
                                        <span className="flex items-center justify-center h-6 w-6 rounded-full border border-border/40 text-[10px] font-medium text-muted-foreground tabular-nums">
                                          {idx + 1}
                                        </span>
                                      )}
                                      <span className={`text-sm font-bold tabular-nums ${tone}`}>{r.matchPercent}%</span>
                                    </div>
                                    <div className="w-16 h-14 rounded-lg overflow-hidden shrink-0">
                                      <img src={p.image} alt={p.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <div className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">{p.title}</div>
                                      <div className="text-[11px] text-muted-foreground truncate">{p.location}</div>
                                      <div className="flex items-center gap-2 mt-0.5">
                                        <span className="text-xs font-semibold text-primary">{p.price}</span>
                                        {p.area > 0 && <span className="text-[10px] text-muted-foreground">{p.area}m² · {p.bedrooms}q</span>}
                                      </div>
                                    </div>
                                    <ExternalLink className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary shrink-0" />
                                  </Link>
                                );
                              })}
                            </div>
                          )}

                          {/* Off-market: condomínios sem ficha pública. Sem %match, ordem alfabética. */}
                          {offMarket.length > 0 && (
                            <div className="space-y-2 pt-2">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                                  Oportunidades off-market
                                </span>
                                <span className="text-[10px] text-muted-foreground/70">Peça portfólio completo</span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {offMarket.map((om) => {
                                  const p = getDisplayProperty(om.id);
                                  return (
                                    <Link
                                      key={om.id}
                                      to={p.href}
                                      className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-border/30 hover:border-primary/30 transition-all bg-secondary/5 group"
                                    >
                                      <div className="w-10 h-10 rounded-md bg-muted/30 flex items-center justify-center shrink-0 text-muted-foreground/60 text-base">
                                        ?
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <div className="text-xs font-medium text-foreground truncate group-hover:text-primary transition-colors">{om.title}</div>
                                        <div className="text-[10px] text-muted-foreground mt-0.5">Sob consulta · base privada</div>
                                      </div>
                                      <ExternalLink className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                                    </Link>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* 1-2 matches: render simple cards (existing behavior) */}
                          {!showRanking && !noMatches && ranked.length > 0 && (
                            <div className="space-y-3">
                              {ranked.map((r) => {
                                const p = getDisplayProperty(r.id);
                                return (
                                  <Link
                                    key={r.id}
                                    to={p.href}
                                    className="flex items-center gap-4 p-3 rounded-xl border border-border/20 hover:border-primary/30 transition-all hover:shadow-md group bg-secondary/5"
                                  >
                                    <div className="w-24 h-20 rounded-lg overflow-hidden shrink-0">
                                      <img
                                        src={p.image}
                                        alt={p.title}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                      />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <div className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">
                                        {p.title}
                                      </div>
                                      <div className="text-xs text-muted-foreground mt-0.5">{p.location}</div>
                                      <div className="flex items-center gap-3 mt-1">
                                        <span className="text-sm font-semibold text-primary">{p.price}</span>
                                        <span className="text-[10px] text-muted-foreground">{p.area}m² · {p.bedrooms} quartos</span>
                                      </div>
                                    </div>
                                    <div className="shrink-0">
                                      <div className="w-8 h-8 rounded-none bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                                        <ExternalLink className="w-3.5 h-3.5 text-primary" />
                                      </div>
                                    </div>
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
                {isLoading && messages[messages.length - 1]?.role !== "assistant" && (
                  <div className="flex gap-1.5 text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="text-xs">Pensando...</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </div>

        {/* Input — pinned bottom */}
        <div className="border-t border-border/10 bg-background">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 py-3 sm:py-4">
            {/* Voice recording indicator */}
            <AnimatePresence>
              {isRecording && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-3 flex items-center justify-center gap-3"
                >
                  <div className="flex items-center gap-2 px-4 py-2 rounded-none bg-destructive/10 border border-destructive/20">
                    <span className="w-2 h-2 rounded-none bg-destructive animate-pulse" />
                    <span className="text-xs text-destructive font-medium">Gravando...</span>
                    <button
                      onClick={handleVoiceSend}
                      className="ml-2 p-1 rounded-none bg-foreground text-background hover:bg-foreground/90 transition-colors"
                      title="Enviar mensagem de voz"
                    >
                      <Send className="w-3 h-3" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* `items-end`, não `items-center`: com o campo crescendo, centralizar faz
                o microfone e o enviar subirem junto com o texto — os dois botões
                que a pessoa procura no mesmo lugar toda vez. */}
            <div className="relative flex items-end gap-2 rounded-2xl border border-border/30 bg-secondary/10 px-4 py-3 focus-within:border-border/60 transition-colors">
              <button
                onClick={isRecording ? handleVoiceSend : toggleRecording}
                className={`p-2.5 rounded-lg transition-all shrink-0 ${
                  isRecording
                    ? "bg-destructive text-destructive-foreground animate-pulse"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title={isRecording ? "Enviar mensagem de voz" : "Falar com a IA"}
              >
                {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={isRecording ? "Ouvindo..." : "Pergunte sobre bairros, preços, investimentos..."}
                rows={1}
                /* Sem `max-h` de CSS: a altura é escrita por `ajustarAlturaDoCampo`,
                   e um teto em dois lugares vira dois tetos diferentes no dia em
                   que alguém mudar um só. `overflow-hidden` é o estado inicial —
                   o lib liga a rolagem quando passa de CAMPO_MAX_PX. */
                style={{ maxHeight: CAMPO_MAX_PX }}
                className="flex-1 resize-none overflow-hidden bg-transparent text-sm leading-6 text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
              />
              <button
                onClick={() => setAutoSpeak(prev => !prev)}
                className={`p-2.5 rounded-lg transition-all shrink-0 ${
                  autoSpeak
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title={autoSpeak ? "Desativar resposta em voz" : "Ativar resposta em voz"}
              >
                <AudioLines className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleSend()}
                disabled={!input.trim() || isLoading}
                className="p-2.5 rounded-lg bg-foreground text-background disabled:opacity-20 transition-opacity shrink-0"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground/40 text-center mt-2">
               {BRAND_AI_NAME} · {autoSpeak ? "Respostas em voz ativadas" : "Mercado imobiliário nacional"}
            </p>
          </div>
        </div>
      </div>

    </div>
  );
};

export default MarketIntelligencePage;
