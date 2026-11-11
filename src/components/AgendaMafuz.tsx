import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { MafuzMonogram } from "@/components/BrandLogo";
import { isUuid } from "@/lib/dbProperty";
import { createAttributedLead } from "@/lib/dbReferral";
import { avisarLeadSite } from "@/lib/leadSite";
import { linkGabi, msgVisita } from "@/lib/mensagensGabi";
import { lerUtm } from "@/lib/utm";
import { CONTACT } from "@/lib/contact";
import { toast } from "@/hooks/use-toast";
import { formatPhoneBR, isValidPhoneBR, PHONE_ERROR_MESSAGE, PHONE_MAX_LENGTH, PHONE_PLACEHOLDER } from "@/lib/phone";

/**
 * Agendamento de visita com a MAFUZ. Sem vitrine de corretores: o cliente
 * escolhe o dia e o horário, e a MAFUZ (Gabi + corretor da carteira) confirma
 * pelo WhatsApp. O pedido entra nos leads do painel e avisa a equipe na hora.
 */
type Props = {
  propertyId?: string;
  propertyTitle?: string;
  referralToken?: string | null;
  onBack?: () => void;
  onClose: () => void;
};

// Janelas de visita da MAFUZ: seg a sex 9h às 18h; sábado 9h às 13h.
const HORAS_SEMANA = ["09:00", "10:00", "11:00", "13:30", "14:30", "15:30", "16:30"];
const HORAS_SABADO = ["09:00", "10:00", "11:00", "12:00"];

const iso = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

export const diasDeVisita = (agora = new Date(), quantidade = 10) => {
  const dias: { data: string; rotulo: string; semana: string; horas: string[] }[] = [];
  for (let i = 0; dias.length < quantidade && i < 21; i++) {
    const d = new Date(agora);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + i);
    const ds = d.getDay();
    if (ds === 0) continue;
    let horas = ds === 6 ? HORAS_SABADO : HORAS_SEMANA;
    if (i === 0) {
      // Hoje, só horários com pelo menos 2 h de antecedência.
      const limite = agora.getHours() * 60 + agora.getMinutes() + 120;
      horas = horas.filter((h) => {
        const [hh, mm] = h.split(":").map(Number);
        return hh * 60 + mm >= limite;
      });
      if (!horas.length) continue;
    }
    dias.push({
      data: iso(d),
      rotulo: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      semana: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
      horas,
    });
  }
  return dias;
};

const campo = "w-full border border-border bg-background px-4 py-3 text-sm focus:border-foreground focus:outline-none";

const AgendaMafuz = ({ propertyId, propertyTitle, referralToken, onBack, onClose }: Props) => {
  const { user, profile } = useAuth();
  const dias = useMemo(() => diasDeVisita(), []);
  const [etapa, setEtapa] = useState<"horario" | "contato" | "pronto">("horario");
  const [data, setData] = useState(dias[0]?.data ?? "");
  const [hora, setHora] = useState("");
  const [nome, setNome] = useState(profile?.full_name || "");
  const [fone, setFone] = useState(formatPhoneBR(profile?.phone || ""));
  const [email, setEmail] = useState(profile?.email || user?.email || "");
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const dia = dias.find((d) => d.data === data);
  const dataBR = data ? data.split("-").reverse().join("/") : "";
  const url = propertyId && typeof window !== "undefined" ? `${window.location.origin}/imovel/${propertyId}` : null;

  const whatsapp = linkGabi(msgVisita(propertyTitle ? { titulo: propertyTitle, url } : null, { nome, data: dataBR, hora, obs }));

  const confirmar = async () => {
    if (!nome.trim() || !isValidPhoneBR(fone)) {
      toast({ title: "Preencha nome e WhatsApp", variant: "destructive" });
      return;
    }
    setEnviando(true);
    const resumo = `Visita pedida para ${dataBR} às ${hora}.${propertyTitle ? ` Imóvel: ${propertyTitle}.` : ""}${obs ? ` Obs.: ${obs}` : ""}`;
    try {
      const { error } = await supabase.from("leads").insert({
        ...lerUtm(),
        name: nome.trim(),
        email: email.trim() || `nao-informado@${CONTACT.emailDomain}`,
        phone: fone,
        city: "Brasil",
        contact_type: "visit_request",
        property_id: propertyId && isUuid(propertyId) ? propertyId : null,
        notes: resumo,
        origin: "agendar_visita",
        origin_section: propertyTitle ? "property_detail" : "site",
      });
      if (error) throw error;
      if (referralToken) {
        void createAttributedLead({
          name: nome.trim(),
          phone: fone,
          email: email || undefined,
          propertyId: propertyId && isUuid(propertyId) ? propertyId : undefined,
          referralToken,
          notes: resumo,
          source: "referral_link",
        }).catch(() => {});
      }
      void avisarLeadSite({ nome: nome.trim(), telefone: fone, email, origem: "agendar visita", imovel: propertyTitle, mensagem: resumo });
      setEtapa("pronto");
    } catch {
      toast({ title: "Não conseguimos registrar agora", description: "Envie pelo WhatsApp que a MAFUZ confirma na hora.", variant: "destructive" });
    } finally {
      setEnviando(false);
    }
  };

  const calendario = (() => {
    if (!data || !hora) return "";
    const [a, m, d] = data.split("-");
    const [h, mi] = hora.split(":");
    const ini = `${a}${m}${d}T${h}${mi}00`;
    const fimH = String(Number(h) + 1).padStart(2, "0");
    const fim = `${a}${m}${d}T${fimH}${mi}00`;
    const titulo = encodeURIComponent(`Visita MAFUZ${propertyTitle ? ` · ${propertyTitle}` : ""}`);
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${titulo}&dates=${ini}/${fim}&ctz=America/Sao_Paulo&details=${encodeURIComponent(`Confirmação pelo WhatsApp ${CONTACT.whatsappDisplay}`)}`;
  })();

  return (
    <div className="p-6">
      <AnimatePresence mode="wait">
        {etapa === "horario" && (
          <motion.div key="horario" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -16 }} className="space-y-5">
            {onBack && (
              <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> Voltar
              </button>
            )}
            <div className="flex items-center gap-3 border-b border-border pb-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center bg-ink text-paper">
                <MafuzMonogram className="h-4 w-4" strokeWidth={6} />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm uppercase tracking-[0.14em]">Visita com a Mafuz</p>
                <p className="truncate text-xs text-muted-foreground">{propertyTitle || "Um corretor da casa acompanha você"}</p>
              </div>
            </div>

            <div>
              <p className="mb-2 font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Dia</p>
              <div className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1 scrollbar-hide">
                {dias.map((d) => (
                  <button
                    key={d.data}
                    type="button"
                    onClick={() => {
                      setData(d.data);
                      setHora("");
                    }}
                    aria-pressed={data === d.data}
                    className={`flex w-[68px] shrink-0 flex-col items-center border py-2.5 transition-colors ${data === d.data ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"}`}
                  >
                    <span className="font-display text-[9px] uppercase tracking-[0.2em] opacity-70">{d.semana}</span>
                    <span className="mt-1 text-sm tabular-nums">{d.rotulo}</span>
                  </button>
                ))}
              </div>
            </div>

            {dia && (
              <div>
                <p className="mb-2 font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Horário</p>
                <div className="grid grid-cols-4 gap-2">
                  {dia.horas.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHora(h)}
                      aria-pressed={hora === h}
                      className={`border py-2.5 text-sm tabular-nums transition-colors ${hora === h ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"}`}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              disabled={!data || !hora}
              onClick={() => setEtapa("contato")}
              className="h-12 w-full bg-foreground font-display text-[11px] uppercase tracking-[0.24em] text-background disabled:opacity-30"
            >
              Continuar
            </button>
            <p className="text-center text-[11px] text-muted-foreground">A MAFUZ confirma o horário pelo WhatsApp.</p>
          </motion.div>
        )}

        {etapa === "contato" && (
          <motion.div key="contato" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="space-y-4">
            <button onClick={() => setEtapa("horario")} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" /> Voltar
            </button>
            <p className="border border-border px-4 py-3 text-sm">
              {dia?.semana} {dataBR} às {hora}
              {propertyTitle ? <span className="block truncate text-xs text-muted-foreground">{propertyTitle}</span> : null}
            </p>
            <div>
              <label htmlFor="agenda-nome" className="mb-1.5 block text-xs text-muted-foreground">Nome *</label>
              <input id="agenda-nome" value={nome} onChange={(e) => setNome(e.target.value)} className={campo} placeholder="Seu nome" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="agenda-fone" className="mb-1.5 block text-xs text-muted-foreground">WhatsApp *</label>
                <input
                  id="agenda-fone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={PHONE_MAX_LENGTH}
                  value={fone}
                  onChange={(e) => setFone(formatPhoneBR(e.target.value))}
                  className={campo}
                  placeholder={PHONE_PLACEHOLDER}
                />
                {fone && !isValidPhoneBR(fone) && <p className="mt-1 text-[11px] text-amber-700">{PHONE_ERROR_MESSAGE}</p>}
              </div>
              <div>
                <label htmlFor="agenda-email" className="mb-1.5 block text-xs text-muted-foreground">E-mail</label>
                <input id="agenda-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
              </div>
            </div>
            <div>
              <label htmlFor="agenda-obs" className="mb-1.5 block text-xs text-muted-foreground">Observações</label>
              <textarea id="agenda-obs" value={obs} onChange={(e) => setObs(e.target.value)} rows={2} className={`${campo} resize-none`} placeholder="Ex.: vou com minha família" />
            </div>
            <button
              onClick={confirmar}
              disabled={enviando || !nome.trim() || !isValidPhoneBR(fone)}
              className="flex h-12 w-full items-center justify-center gap-2 bg-foreground font-display text-[11px] uppercase tracking-[0.24em] text-background disabled:opacity-30"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              {enviando ? "Enviando" : "Pedir visita"}
            </button>
          </motion.div>
        )}

        {etapa === "pronto" && (
          <motion.div key="pronto" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="py-4 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center border border-foreground">
              <Check className="h-6 w-6" />
            </span>
            <h3 className="mt-5 font-display text-xl uppercase tracking-[0.1em]">Pedido recebido</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {dataBR} às {hora}. A MAFUZ confirma com você pelo WhatsApp em instantes.
            </p>
            <div className="mt-6 space-y-2">
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="flex h-12 w-full items-center justify-center bg-foreground font-display text-[11px] uppercase tracking-[0.22em] text-background">
                Confirmar pelo WhatsApp
              </a>
              {calendario && (
                <a href={calendario} target="_blank" rel="noopener noreferrer" className="flex h-12 w-full items-center justify-center border border-border font-display text-[11px] uppercase tracking-[0.22em] hover:border-foreground">
                  Adicionar à minha agenda
                </a>
              )}
              <button onClick={onClose} className="h-10 w-full text-sm text-muted-foreground hover:text-foreground">
                Fechar
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AgendaMafuz;
