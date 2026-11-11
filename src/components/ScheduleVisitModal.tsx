import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Calendar, MessageCircle, PhoneCall, ArrowLeft, Send, Check, Search, Home, Compass, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useReferral } from "@/contexts/ReferralContext";
import { toast } from "@/hooks/use-toast";
import { trackConversion } from "@/lib/analytics";
import { supabase } from "@/integrations/supabase/client";
import { isUuid, fetchPublishedProperties } from "@/lib/dbProperty";
import { createAttributedLead } from "@/lib/dbReferral";
import { BRAND_LEGAL_NAME } from "@/lib/brand";
import { CONTACT } from "@/lib/contact";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import AgendaMafuz from "@/components/AgendaMafuz";
import {
  PICKER_LIMIT, PICKER_MIN_QUERY, filterPickerProperties, initialScheduleStep,
  optionsSubtitle, pickerSubtitle, stepForIntent,
  type PickerProperty, type ScheduleStep, type VisitIntent,
} from "@/lib/scheduleVisit";
import { avisarLeadSite } from "@/lib/leadSite";
import { linkGabi, msgVisita } from "@/lib/mensagensGabi";
import { lerUtm } from "@/lib/utm";

/* As telas vivem em `@/lib/scheduleVisit` — é lá que mora a regra de qual delas
   abre, e ter o tipo em dois lugares deixaria as duas versões divergirem. */
type Step = ScheduleStep;

interface ScheduleVisitModalProps {
  isOpen: boolean;
  onClose: () => void;
  propertyId?: string;
  propertyTitle?: string;
  sellerId?: string;
}

const ScheduleVisitModal = ({ isOpen, onClose, propertyId, propertyTitle }: ScheduleVisitModalProps) => {
  const { user, profile } = useAuth();
  // Corretor do link personalizado, se o visitante chegou por um. Vale pela sessão.
  const { token, brokerUserId, broker } = useReferral();
  /* Na ficha do imóvel abre nas formas de contato; na navbar, na pergunta.
     Ver `initialScheduleStep`. */
  const [step, setStep] = useState<Step>(() => initialScheduleStep(propertyId));
  const [intent, setIntent] = useState<VisitIntent | null>(null);
  /* Imóvel escolhido na busca. Some quando o modal fecha — não é preferência
     guardada, é resposta de um agendamento. */
  const [escolhido, setEscolhido] = useState<PickerProperty | null>(null);
  const [busca, setBusca] = useState("");
  const [candidatos, setCandidatos] = useState<PickerProperty[]>([]);
  const [buscando, setBuscando] = useState(false);

  const [name, setName] = useState(profile?.full_name || "");
  const [email, setEmail] = useState(profile?.email || "");
  const [phone, setPhone] = useState(formatPhoneBR(profile?.phone || ""));
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  /* O imóvel do agendamento: o da página, ou o que a pessoa apontou na busca.
     Todo o resto do modal (WhatsApp, ligação, calendário) passa a ler daqui —
     era esse valor que faltava quando o modal abria pela navbar. */
  const imovelId = propertyId ?? escolhido?.id;
  const imovelTitulo = propertyTitle ?? escolhido?.title;

  const reset = () => {
    setStep(initialScheduleStep(propertyId));
    setIntent(null);
    setEscolhido(null);
    setBusca("");
    setCandidatos([]);
    setNotes("");
    setLoading(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };


  const getWhatsAppUrl = () =>
    linkGabi(msgVisita(imovelTitulo ? { titulo: imovelTitulo, bairro: escolhido?.neighborhood, cidade: escolhido?.city, url: imovelId && typeof window !== "undefined" ? `${window.location.origin}/imovel/${imovelId}` : null } : null, { nome: name || profile?.full_name, obs: notes }));

  const handleCallbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !isValidPhoneBR(phone)) {
      toast({ title: "Preencha nome e telefone", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      // Lead no painel, atribuído ao corretor do link (resolvido no servidor pelo token).
      await createAttributedLead({
        name,
        phone,
        email: email || undefined,
        propertyId: imovelId && isUuid(imovelId) ? imovelId : undefined,
        referralToken: token,
        notes: `Solicitou ligação.${notes ? ` Obs: ${notes}` : ""}`,
        source: token ? "referral_link" : "site_callback",
      });

      void avisarLeadSite({ nome: name, telefone: phone, email, origem: "agendar visita", imovel: imovelTitulo || undefined, mensagem: notes || undefined });
      const { error } = await supabase.from("leads").insert({
        ...lerUtm(),
        name,
        email: email || `nao-informado@${CONTACT.emailDomain}`,
        phone,
        city: "Brasil",
        contact_type: "callback_request",
        property_id: imovelId || null,
        notes: `Solicitou ligação.${imovelTitulo ? ` Imóvel: ${imovelTitulo}.` : ""}${notes ? ` Obs: ${notes}` : ""}`,
        origin: "schedule_visit_modal",
        origin_section: imovelTitulo ? "property_detail" : "marketplace",
      });

      if (error) throw error;

      trackConversion({
        event_type: "lead_created",
        property_id: imovelId,
        metadata: { contact_type: "callback_request", origin: "schedule_visit_modal", property_title: imovelTitulo },
      });

      setStep("success");
      toast({ title: "Solicitação recebida!", description: "Entraremos em contato em breve." });
    } catch (error) {
      console.error(error);
      toast({ title: "Erro ao enviar", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  /* Busca no servidor com meio segundo de espera: cada tecla numa consulta
     `ilike` sobre imóveis publicados é uma ida ao banco, e quem digita "Vila da
     Serra" dispara treze. O filtro fino (sem acento, por relevância) é local —
     o `ilike` do Postgres não ignora acento, e "sao bento" não acharia "São
     Bento". */
  useEffect(() => {
    if (step !== "pick") return;
    const termo = busca.trim();
    if (termo.length > 0 && termo.length < PICKER_MIN_QUERY) return;

    let cancelado = false;
    setBuscando(true);
    const timer = setTimeout(async () => {
      const { items } = await fetchPublishedProperties({
        from: 0,
        to: PICKER_LIMIT * 3 - 1,
        filters: termo ? { search: termo } : {},
      });
      if (cancelado) return;
      setCandidatos(
        items.map((it) => ({
          id: it.id,
          title: it.title,
          /* `Property` não tem `neighborhood`: o bairro vive na frente de
             `location` ("Vila da Serra, Nova Lima"), como no resto do site. */
          neighborhood: (it.location || "").split(",")[0]?.trim() || null,
          city: it.city ?? null,
          price: typeof it.priceValue === "number" ? it.priceValue : null,
          image: it.image ?? null,
        })),
      );
      setBuscando(false);
    }, 500);

    return () => { cancelado = true; clearTimeout(timer); };
  }, [step, busca]);

  const sugestoes = useMemo(
    () => filterPickerProperties(candidatos, busca),
    [candidatos, busca],
  );

  /** Os dois caminhos do item 108, na ordem em que aparecem. */
  const intentOptions: {
    intent: VisitIntent;
    icon: typeof Home;
    title: string;
    desc: string;
    accent: string;
  }[] = [
    {
      intent: "chosen",
      icon: Home,
      title: "Já escolhi um imóvel",
      desc: "Busque o imóvel e escolha o dia e o horário da visita",
      accent: "bg-primary/10 text-primary",
    },
    {
      intent: "undecided",
      icon: Compass,
      title: "Ainda não escolhi",
      desc: "A MAFUZ ajuda você a encontrar o imóvel certo",
      accent: "bg-accent/20 text-foreground",
    },
  ];

  const options: { id: Step | "whatsapp"; icon: typeof Calendar; title: string; desc: string; accent: string }[] = [
    {
      id: "calendar",
      icon: Calendar,
      title: imovelId ? "Escolher dia e horário" : "Marcar uma conversa com a MAFUZ",
      /* Sem imóvel escolhido, "agendar visita" não descreve o que vai acontecer:
         a conversa é sobre encontrar o imóvel, não sobre a hora de visitar um. */
      desc: imovelId
        ? "A MAFUZ confirma a visita pelo WhatsApp"
        : "Escolha um horário para conversar sobre o que você procura",
      accent: "bg-primary/10 text-primary",
    },
    {
      id: "whatsapp",
      icon: MessageCircle,
      title: "Falar via WhatsApp",
      desc: "Mensagem direta com informações pré-formatadas",
      accent: "bg-[#25D366]/10 text-[#25D366]",
    },
    {
      id: "callback",
      icon: PhoneCall,
      title: "Quero Receber uma Ligação",
      desc: "Deixe seu telefone e retornamos em até 30 minutos",
      accent: "bg-accent/20 text-foreground",
    },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-md bg-card border-border p-0 overflow-hidden max-h-[92vh] overflow-y-auto">
        <AnimatePresence mode="wait">
          {/* INTENT SCREEN — item 108. Só aparece quando o modal abre sem imóvel
              no contexto (o botão da navbar). Na ficha do imóvel a resposta já
              existe, e perguntar de novo seria atrito puro. */}
          {step === "intent" && (
            <motion.div
              key="intent"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, x: -20 }}
              className="p-6 space-y-5"
            >
              <div className="text-center">
                <h2 className="font-display text-xl font-semibold text-foreground">Agende sua Visita</h2>
                <p className="text-sm text-muted-foreground mt-1">Você já tem um imóvel em mente?</p>
              </div>

              <div className="space-y-3">
                {intentOptions.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <motion.button
                      key={opt.intent}
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.99 }}
                      onClick={() => {
                        setIntent(opt.intent);
                        setStep(stepForIntent(opt.intent));
                      }}
                      className="w-full flex items-center gap-4 p-4 rounded-xl border border-border/50 hover:border-primary/30 transition-all text-left group"
                    >
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${opt.accent}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">{opt.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* PICK SCREEN — a busca de quem já escolheu o imóvel. */}
          {step === "pick" && (
            <motion.div
              key="pick"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="p-6"
            >
              <button
                onClick={() => setStep("intent")}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" /> Voltar
              </button>

              <h3 className="font-display text-lg text-foreground">Qual imóvel?</h3>
              <p className="text-sm text-muted-foreground mt-0.5 mb-4">
                Busque por nome, bairro ou cidade.
              </p>

              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  aria-label="Buscar imóvel"
                  placeholder="Ex.: Vila da Serra, cobertura, Belvedere"
                  className="w-full input-luxury rounded-lg pl-10 pr-4 py-3 text-sm"
                />
              </div>

              <div className="mt-3 space-y-2 max-h-[46vh] overflow-y-auto">
                {buscando && sugestoes.length === 0 && (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" /> Buscando imóveis...
                  </div>
                )}

                {!buscando && sugestoes.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border/60 p-5 text-center space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {busca.trim()
                        ? "Nenhum imóvel encontrado com esse termo."
                        : "Nenhum imóvel disponível para escolher agora."}
                    </p>
                    {/* Saída sem beco sem fim: quem não acha o imóvel na busca não
                        pode ficar preso nesta tela — o corretor resolve o que a
                        busca não resolveu. */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={() => { setIntent("undecided"); setStep("options"); }}
                    >
                      Falar com a MAFUZ
                    </Button>
                  </div>
                )}

                {sugestoes.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { setEscolhido(p); setStep("options"); }}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-border/50 hover:border-primary/40 transition-all text-left"
                  >
                    {p.image ? (
                      <img
                        src={p.image}
                        alt=""
                        loading="lazy"
                        className="w-14 h-14 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-secondary/40 flex items-center justify-center shrink-0">
                        <Home className="w-5 h-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{p.title}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 shrink-0" /> {pickerSubtitle(p)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {/* OPTIONS SCREEN */}
          {step === "options" && (
            <motion.div
              key="options"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, x: -20 }}
              className="p-6 space-y-5"
            >
              {/* Voltar só quando a tela veio da pergunta: na ficha do imóvel não
                  existe passo anterior, e o botão levaria a lugar nenhum. */}
              {intent && (
                <button
                  onClick={() => setStep(intent === "chosen" ? "pick" : "intent")}
                  className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> Voltar
                </button>
              )}

              <div className="text-center">
                <h2 className="font-display text-xl font-semibold text-foreground">Agende sua Visita</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  {optionsSubtitle(imovelTitulo, intent)}
                </p>
              </div>

              <div className="space-y-3">
                {options.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <motion.button
                      key={opt.id}
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.99 }}
                      onClick={() => {
                        if (opt.id === "whatsapp") {
                          window.open(getWhatsAppUrl(), "_blank");
                        } else {
                          setStep(opt.id);
                        }
                      }}
                      className="w-full flex items-center gap-4 p-4 rounded-xl border border-border/50 hover:border-primary/30 transition-all text-left group"
                    >
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${opt.accent}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">{opt.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* CALENDAR SCREEN — dia, horário e contato; a MAFUZ confirma */}
          {step === "calendar" && (
            <motion.div key="calendar" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <AgendaMafuz
                propertyId={imovelId}
                propertyTitle={imovelTitulo}
                referralToken={token}
                onBack={() => setStep("options")}
                onClose={handleClose}
              />
            </motion.div>
          )}

          {/* CALLBACK SCREEN */}
          {step === "callback" && (
            <motion.div
              key="callback"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="p-6"
            >
              <button onClick={() => setStep("options")} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
                <ArrowLeft className="w-4 h-4" /> Voltar
              </button>

              <form onSubmit={handleCallbackSubmit} className="space-y-4">
                <h3 className="font-display text-lg text-foreground flex items-center gap-2">
                  <PhoneCall className="w-5 h-5 text-primary" />
                  Receber Ligação
                </h3>
                <p className="text-sm text-muted-foreground">Preencha seus dados e retornaremos em até 30 minutos em horário comercial.</p>

                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">Nome *</label>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full input-luxury rounded-lg px-4 py-3 text-sm" placeholder="Seu nome" required />
                </div>

                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">Telefone *</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={PHONE_MAX_LENGTH}
                    value={phone}
                    onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                    className="w-full input-luxury rounded-lg px-4 py-3 text-sm"
                    placeholder={PHONE_PLACEHOLDER}
                    required
                  />
                  {phone && !isValidPhoneBR(phone) && (
                    <p className="text-[11px] text-amber-700 mt-1 italic">{PHONE_ERROR_MESSAGE}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">E-mail (opcional)</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full input-luxury rounded-lg px-4 py-3 text-sm" />
                </div>

                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">Observações</label>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="w-full input-luxury rounded-lg px-4 py-3 text-sm resize-none" placeholder="Melhor horário para contato?" />
                </div>

                <Button type="submit" disabled={loading || !name || !isValidPhoneBR(phone)} className="w-full btn-premium rounded-none gap-2">
                  {loading ? <Send className="w-4 h-4" /> : <PhoneCall className="w-4 h-4" />}
                  {loading ? "Enviando..." : "Solicitar Ligação"}
                </Button>
              </form>
            </motion.div>
          )}

          {/* SUCCESS SCREEN (callback) */}
          {step === "success" && (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="p-8 text-center"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", delay: 0.1 }}
                className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4"
              >
                <Check className="w-8 h-8 text-primary" />
              </motion.div>
              <h3 className="font-display text-xl font-semibold text-foreground mb-2">Tudo certo!</h3>
              <p className="text-sm text-muted-foreground mb-6">
                Sua solicitação foi recebida. Entraremos em contato em breve.
              </p>
              <Button onClick={handleClose} variant="outline" className="rounded-full">
                Fechar
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
};

export default ScheduleVisitModal;
