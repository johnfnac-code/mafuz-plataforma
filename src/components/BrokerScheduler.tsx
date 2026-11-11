// Fluxo de agendamento de visita — escolher corretor → slot de 1h30 → contato.
//
// Reaproveitado por três entradas:
//   * ScheduleVisitModal (opção "Calendário")  → seleção de corretor + slot
//   * PropertyBrokers / vitrine (clique no card) → corretor pré-selecionado
//   * ReferralBrokerSection (link personalizado) → corretor TRAVADO pelo token
//
// A gravação é atômica na RPC create_appointment (corretor resolvido no servidor,
// slot à prova de corrida). Depois registramos o lead no funil pelas RPCs já
// existentes (create_vitrine_lead / create_attributed_lead).
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, Search, Shield, Star, Calendar, Clock, Send, Check, ExternalLink, Loader2, Users,
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { trackConversion } from "@/lib/analytics";
import { supabase } from "@/integrations/supabase/client";
import { isUuid } from "@/lib/dbProperty";
import { createAttributedLead } from "@/lib/dbReferral";
import { createVitrineLead, fetchPropertyVitrine, type BrokerVitrineCard } from "@/lib/dbCredits";
import { BRAND_LEGAL_NAME, BRAND_NAME } from "@/lib/brand";
import { SPECIALTY_LABELS, initials } from "@/components/BrokerContactDialog";
import {
  SLOT_TIMES, slotEnd, isWorkday, localISODate, freeSlotsForDay,
  fetchBrokerBookedSlots, createAppointment, fetchAllBrokers, type BookedSlot,
} from "@/lib/agenda";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import { avisarLeadSite } from "@/lib/leadSite";

// Corretor escolhido — o mínimo para agendar (id + nome), com o card opcional.
interface Chosen {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  card?: BrokerVitrineCard;
}

export interface LockedBroker {
  userId: string;
  name: string;
  token: string | null;
  avatarUrl?: string | null;
}

interface ContentProps {
  propertyId?: string;
  propertyTitle?: string;
  preselectedBroker?: BrokerVitrineCard | null;
  lockedBroker?: LockedBroker | null;
  onBack?: () => void;
  onClose: () => void;
}

type Step = "select" | "slot" | "form" | "success";

const BOOKING_WINDOW_DAYS = 45;

const buildGoogleCalendarUrl = (date: string, time: string, propertyTitle?: string, brokerName?: string) => {
  const d = date.replace(/-/g, "");
  const [h, m] = time.split(":");
  const endMin = Number(m) + 90;
  const startTime = `${d}T${h}${m}00`;
  const endTime = `${d}T${String(Number(h) + Math.floor(endMin / 60)).padStart(2, "0")}${String(endMin % 60).padStart(2, "0")}00`;
  const title = encodeURIComponent(`Visita - ${propertyTitle || BRAND_LEGAL_NAME}`);
  const details = encodeURIComponent(
    `Visita agendada via ${BRAND_LEGAL_NAME}.${propertyTitle ? `\nImóvel: ${propertyTitle}` : ""}${brokerName ? `\nCorretor: ${brokerName}` : ""}`,
  );
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${startTime}/${endTime}&details=${details}`;
};

// -----------------------------------------------------------------------------
// Card de corretor clicável (lista de seleção)
// -----------------------------------------------------------------------------
const BrokerRow = ({ broker, onPick }: { broker: BrokerVitrineCard; onPick: () => void }) => {
  const specialty = broker.specialty ? SPECIALTY_LABELS[broker.specialty] ?? null : null;
  return (
    <button
      type="button"
      onClick={onPick}
      className="w-full flex items-center gap-3 p-3 rounded-xl border border-border/50 hover:border-primary/40 hover:bg-secondary/40 transition-all text-left"
    >
      <Avatar className="w-11 h-11 border border-primary/20 shrink-0">
        <AvatarImage src={broker.avatar_url || undefined} />
        <AvatarFallback className="bg-primary/10 text-primary text-sm">{initials(broker.full_name)}</AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground truncate flex items-center gap-1">
          {broker.full_name} <Shield className="w-3 h-3 text-primary shrink-0" />
        </p>
        <p className="text-xs text-muted-foreground truncate">
          CRECI {broker.creci}{broker.creci_uf ? `/${broker.creci_uf}` : ""}{specialty ? ` · ${specialty}` : ""}
        </p>
      </div>
      {broker.review_count > 0 && (
        <span className="flex items-center gap-1 text-xs text-foreground shrink-0">
          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
          {broker.avg_rating.toFixed(1)}
        </span>
      )}
    </button>
  );
};

// -----------------------------------------------------------------------------
// Conteúdo do agendador (sem Dialog — o pai fornece o container)
// -----------------------------------------------------------------------------
export const BrokerSchedulerContent = ({
  propertyId, propertyTitle, preselectedBroker, lockedBroker, onBack, onClose,
}: ContentProps) => {
  const { user, profile } = useAuth();

  const initialChosen: Chosen | null = lockedBroker
    ? { userId: lockedBroker.userId, name: lockedBroker.name, avatarUrl: lockedBroker.avatarUrl }
    : preselectedBroker
    ? { userId: preselectedBroker.user_id, name: preselectedBroker.full_name, card: preselectedBroker }
    : null;

  const [step, setStep] = useState<Step>(initialChosen ? "slot" : "select");
  const [chosen, setChosen] = useState<Chosen | null>(initialChosen);
  const canChangeBroker = !lockedBroker;

  // Seleção de corretor
  const [vitrineBrokers, setVitrineBrokers] = useState<BrokerVitrineCard[]>([]);
  const [allBrokers, setAllBrokers] = useState<BrokerVitrineCard[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState("");
  const [loadingBrokers, setLoadingBrokers] = useState(false);

  // Slots
  const [booked, setBooked] = useState<BookedSlot[]>([]);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");

  // Contato
  const [name, setName] = useState(profile?.full_name || "");
  const [email, setEmail] = useState(profile?.email || "");
  const [phone, setPhone] = useState(formatPhoneBR(profile?.phone || ""));
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setName((v) => v || profile.full_name || "");
    setEmail((v) => v || profile.email || "");
    setPhone((v) => v || formatPhoneBR(profile.phone || ""));
  }, [profile]);

  // Janela de agendamento: amanhã até +45 dias.
  const today = new Date();
  const minDate = new Date(today); minDate.setDate(today.getDate() + 1);
  const maxDate = new Date(today); maxDate.setDate(today.getDate() + BOOKING_WINDOW_DAYS);

  // Carrega os corretores da vitrine do imóvel (sugestão principal da seleção).
  useEffect(() => {
    if (chosen || !propertyId) return;
    let cancelled = false;
    (async () => {
      const { cards } = await fetchPropertyVitrine(propertyId);
      if (cancelled) return;
      setVitrineBrokers(cards.filter((c) => c.entity === "broker") as BrokerVitrineCard[]);
    })();
    return () => { cancelled = true; };
  }, [propertyId, chosen]);

  // "Ver todos os corretores" (com busca).
  useEffect(() => {
    if (!showAll) return;
    let cancelled = false;
    setLoadingBrokers(true);
    const t = setTimeout(async () => {
      const rows = await fetchAllBrokers(search);
      if (cancelled) return;
      setAllBrokers(rows);
      setLoadingBrokers(false);
    }, search ? 250 : 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [showAll, search]);

  // Busca os horários ocupados do corretor escolhido.
  const loadBooked = useCallback(async (brokerUserId: string) => {
    const rows = await fetchBrokerBookedSlots(brokerUserId, localISODate(today), localISODate(maxDate));
    setBooked(rows);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (chosen && step === "slot") loadBooked(chosen.userId);
  }, [chosen, step, loadBooked]);

  const pickBroker = (b: BrokerVitrineCard) => {
    setChosen({ userId: b.user_id, name: b.full_name, card: b });
    setDate(""); setTime("");
    setStep("slot");
  };

  const selectedDateObj = date ? new Date(`${date}T00:00:00`) : null;
  const freeSlots = selectedDateObj ? freeSlotsForDay(selectedDateObj, booked) : [];
  const dateIsWeekend = selectedDateObj ? !isWorkday(selectedDateObj) : false;

  const submit = async () => {
    if (!chosen) return;
    if (!date || !time) { toast({ title: "Escolha data e horário", variant: "destructive" }); return; }
    if (!name.trim() || !phone.trim()) { toast({ title: "Preencha nome e telefone", variant: "destructive" }); return; }

    setSubmitting(true);
    try {
      const res = await createAppointment({
        brokerUserId: lockedBroker ? null : chosen.userId,
        referralToken: lockedBroker?.token ?? null,
        propertyId: propertyId && isUuid(propertyId) ? propertyId : null,
        date, time,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      if (!res.ok) {
        // Slot tomado no meio do caminho → recarrega a grade e volta para a escolha.
        if (res.error?.includes("reservado")) {
          await loadBooked(chosen.userId);
          setTime("");
          setStep("slot");
        }
        toast({ title: "Não foi possível agendar", description: res.error, variant: "destructive" });
        return;
      }

      // Lead no funil — pelo token (link) ou pelo corretor escolhido (vitrine).
      const leadNotes = `Visita agendada — ${date} ${time}.${propertyTitle ? ` Imóvel: ${propertyTitle}.` : ""}${notes.trim() ? ` Obs: ${notes.trim()}` : ""}`;
      if (lockedBroker) {
        await createAttributedLead({
          name: name.trim(), phone: phone.trim(), email: email.trim() || undefined,
          propertyId: propertyId && isUuid(propertyId) ? propertyId : undefined,
          referralToken: lockedBroker.token, notes: leadNotes, source: "referral_link",
        });
      } else if (propertyId && isUuid(propertyId)) {
        await createVitrineLead({
          propertyId, brokerUserId: chosen.userId,
          name: name.trim(), email: email.trim() || `nao-informado@${BRAND_NAME.toLowerCase()}.com`,
          phone: phone.trim(), notes: leadNotes,
        });
      }

      trackConversion({
        event_type: "visit_scheduled",
        property_id: propertyId,
        metadata: { property_title: propertyTitle, date, time, broker_id: chosen.userId, origin: "broker_scheduler" },
      });

      void avisarLeadSite({ nome: name.trim(), telefone: phone, email, origem: "visita marcada na agenda do corretor", imovel: propertyTitle || undefined, data: `${date} às ${time}`, mensagem: `Corretor: ${chosen.name}` });

      setStep("success");
      toast({
        title: "Horário reservado!",
        description: `${chosen.name.split(" ")[0]} foi notificado(a) e vai confirmar a visita.`,
      });
    } catch {
      toast({ title: "Erro ao agendar", description: "Tente novamente.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const inputBase = "w-full input-luxury rounded-lg px-4 py-3 text-sm";

  return (
    <div className="p-6">
      <AnimatePresence mode="wait">
        {/* ---------------- SELEÇÃO DE CORRETOR ---------------- */}
        {step === "select" && (
          <motion.div key="select" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
            {onBack && (
              <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
                <ArrowLeft className="w-4 h-4" /> Voltar
              </button>
            )}
            <div>
              <h3 className="font-display text-lg text-foreground flex items-center gap-2">
                <Users className="w-5 h-5 text-primary" /> Escolha um corretor
              </h3>
              <p className="text-xs text-muted-foreground mt-1">Ele conduz sua visita e fica como seu contato.</p>
            </div>

            {!showAll ? (
              <>
                {vitrineBrokers.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Recomendados para este imóvel</p>
                    {vitrineBrokers.map((b) => <BrokerRow key={b.user_id} broker={b} onPick={() => pickBroker(b)} />)}
                  </div>
                )}
                <Button variant="outline" className="w-full rounded-none gap-2 text-sm" onClick={() => setShowAll(true)}>
                  <Search className="w-4 h-4" /> Ver todos os corretores
                </Button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  {/* Sem autoFocus: no mobile o teclado abriria na hora e empurraria o dialog */}
                  <input
                    value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Nome, CRECI, especialidade ou região"
                    className="w-full input-luxury rounded-lg pl-9 pr-4 py-3 text-sm"
                  />
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {loadingBrokers ? (
                    <div className="py-8 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto text-muted-foreground" /></div>
                  ) : allBrokers.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">Nenhum corretor encontrado.</p>
                  ) : (
                    allBrokers.map((b) => <BrokerRow key={b.user_id} broker={b} onPick={() => pickBroker(b)} />)
                  )}
                </div>
                {vitrineBrokers.length > 0 && (
                  <button onClick={() => { setShowAll(false); setSearch(""); }} className="text-xs text-primary hover:underline">
                    ← Ver recomendados do imóvel
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}

        {/* ---------------- SLOTS ---------------- */}
        {step === "slot" && chosen && (
          <motion.div key="slot" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
            {(canChangeBroker || onBack) && (
              <button
                onClick={() => (canChangeBroker ? (setChosen(null), setStep("select")) : onBack?.())}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="w-4 h-4" /> {canChangeBroker ? "Trocar corretor" : "Voltar"}
              </button>
            )}

            <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary/40 border border-border/40">
              <Avatar className="w-10 h-10 border border-primary/20">
                <AvatarImage src={chosen.avatarUrl || chosen.card?.avatar_url || undefined} />
                <AvatarFallback className="bg-primary/10 text-primary text-sm">{initials(chosen.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{chosen.name}</p>
                <p className="text-xs text-muted-foreground">Visitas de 1h30 · Seg a Sex</p>
              </div>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Data *</label>
              <input
                type="date" value={date} min={localISODate(minDate)} max={localISODate(maxDate)}
                onChange={(e) => { setDate(e.target.value); setTime(""); }}
                className={inputBase}
              />
            </div>

            {date && (
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">Horário *</label>
                {dateIsWeekend ? (
                  <p className="text-sm text-muted-foreground py-3">Atendimento de segunda a sexta. Escolha um dia útil.</p>
                ) : freeSlots.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-3">Sem horários livres nesse dia. Tente outra data.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {SLOT_TIMES.map((t) => {
                      const free = freeSlots.includes(t);
                      return (
                        <button
                          key={t} type="button" disabled={!free} onClick={() => setTime(t)}
                          className={`py-2.5 rounded-lg text-xs font-medium transition-all ${
                            time === t ? "bg-primary text-primary-foreground"
                            : free ? "border border-border/50 text-foreground hover:border-primary/40"
                            : "border border-border/30 text-muted-foreground/40 line-through cursor-not-allowed"
                          }`}
                        >
                          {t}<span className="block text-[9px] opacity-60">até {slotEnd(t)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <Button disabled={!date || !time} onClick={() => setStep("form")} className="w-full btn-premium rounded-none gap-2">
              Continuar <Clock className="w-4 h-4" />
            </Button>
          </motion.div>
        )}

        {/* ---------------- CONTATO ---------------- */}
        {step === "form" && chosen && (
          <motion.div key="form" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
            <button onClick={() => setStep("slot")} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="w-4 h-4" /> Voltar
            </button>

            <div className="p-3 rounded-xl bg-primary/5 border border-primary/20">
              <p className="text-sm text-foreground flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" />
                {selectedDateObj && format(selectedDateObj, "EEEE, d 'de' MMMM", { locale: ptBR })} · {time} às {slotEnd(time)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">com {chosen.name}{propertyTitle ? ` · ${propertyTitle}` : ""}</p>
            </div>

            {!user && (
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">Nome *</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className={inputBase} placeholder="Seu nome" />
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">Telefone *</label>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={PHONE_MAX_LENGTH}
                  value={phone}
                  onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                  className={inputBase}
                  placeholder={PHONE_PLACEHOLDER}
                />
                {phone && !isValidPhoneBR(phone) && (
                  <p className="text-[11px] text-amber-700 mt-1 italic">{PHONE_ERROR_MESSAGE}</p>
                )}
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">E-mail</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputBase} />
              </div>
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Observações</label>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${inputBase} resize-none`} placeholder="Preferências ou observações" />
            </div>

            <Button onClick={submit} disabled={submitting} className="w-full btn-premium rounded-none gap-2">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {submitting ? "Agendando..." : "Confirmar visita"}
            </Button>
          </motion.div>
        )}

        {/* ---------------- SUCESSO ---------------- */}
        {step === "success" && chosen && (
          <motion.div key="success" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="py-6 text-center">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
              <Check className="w-8 h-8 text-primary" />
            </div>
            <h3 className="font-display text-xl font-semibold text-foreground mb-2">Horário reservado!</h3>
            <p className="text-sm text-muted-foreground mb-1">
              {selectedDateObj && format(selectedDateObj, "d 'de' MMMM", { locale: ptBR })} às {time} com {chosen.name.split(" ")[0]}.
            </p>
            {/* O horário já fica bloqueado para outros compradores; falta o
                corretor confirmar com verificação de identidade. */}
            <p className="text-xs text-muted-foreground mb-6">
              O horário está reservado no seu nome. {chosen.name.split(" ")[0]} vai confirmar a visita
              após a verificação de identidade, e você recebe os detalhes.
            </p>

            <a
              href={buildGoogleCalendarUrl(date, time, propertyTitle, chosen.name)}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-none border border-primary/30 text-sm text-primary hover:bg-primary/5 transition-colors mb-4"
            >
              <ExternalLink className="w-4 h-4" /> Adicionar ao Google Calendar
            </a>
            <div>
              <Button onClick={onClose} variant="outline" className="rounded-full">Fechar</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// -----------------------------------------------------------------------------
// Wrapper com Dialog — para vitrine / link personalizado
// -----------------------------------------------------------------------------
const BrokerSchedulerDialog = ({
  isOpen, onClose, ...content
}: ContentProps & { isOpen: boolean }) => (
  <Dialog open={isOpen} onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="max-w-md bg-card border-border p-0 overflow-hidden max-h-[92vh] overflow-y-auto">
      <DialogTitle className="sr-only">Agendar visita</DialogTitle>
      <DialogDescription className="sr-only">Escolha o corretor, o dia e o horário da sua visita.</DialogDescription>
      <BrokerSchedulerContent {...content} onClose={onClose} />
    </DialogContent>
  </Dialog>
);

export default BrokerSchedulerDialog;
