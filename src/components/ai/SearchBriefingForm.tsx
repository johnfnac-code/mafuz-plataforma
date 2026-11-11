// Formulário de briefing renderizado dentro do chat da IA.
//
// Aberto pela tag [BRIEFING:{...}] que a market-ai emite quando o usuário aceita
// a busca personalizada. Entra já preenchido com tudo que a conversa entregou —
// o usuário só confirma e completa o que faltou, em vez de responder a mesma
// coisa em prosa por cinco turnos.
import { useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Check, Loader2, Search, Send, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createAttributedLead } from "@/lib/dbReferral";
import { enqueuePropertySearch } from "@/lib/dbPropertySearch";
import { useReferral } from "@/contexts/ReferralContext";
import { trackConversion } from "@/lib/analytics";
import { toast } from "@/hooks/use-toast";
import { BRAND_CONTACT } from "@/lib/brand";
import {
  AMENITY_OPTIONS,
  PROPERTY_TYPES,
  buildBriefingNotes,
  buildBriefingSummary,
  type SearchBriefing,
} from "@/lib/searchBriefing";

interface Props {
  /** Briefing já mesclado (heurística da conversa + tag do modelo). */
  briefing: SearchBriefing;
}

const currencyDisplay = (value: number | null) =>
  value === null ? "" : value.toLocaleString("pt-BR");

const parseCurrency = (raw: string): number | null => {
  const digits = raw.replace(/\D/g, "");
  return digits ? Number(digits) : null;
};

const fieldClass =
  "w-full bg-background/60 border border-border/40 rounded-lg px-3 py-2.5 text-sm text-foreground " +
  "placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary/50 transition-colors";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import { avisarLeadSite } from "@/lib/leadSite";
import { lerUtm } from "@/lib/utm";

const labelClass =
  "text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1";

/** Marca os campos que chegaram prontos da conversa. */
const PrefillMark = () => (
  <span title="Preenchido a partir da conversa">
    <Sparkles className="w-2.5 h-2.5 text-primary/70" />
  </span>
);

export default function SearchBriefingForm({ briefing }: Props) {
  const uid = useId();
  const { token } = useReferral();

  // Lazy init: o pai recalcula o briefing a cada delta do streaming, mas o que o
  // usuário digitar não pode ser sobrescrito por isso.
  const [form, setForm] = useState<SearchBriefing>(() => briefing);
  const [contact, setContact] = useState({ name: "", phone: "", email: "" });
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Snapshot do que veio pronto, congelado na montagem.
  const prefilled = useMemo(() => {
    const keys = new Set<keyof SearchBriefing>();
    (Object.keys(briefing) as (keyof SearchBriefing)[]).forEach((key) => {
      const value = briefing[key];
      if (key === "transaction" || key === "notes") return;
      if (Array.isArray(value) ? value.length > 0 : value !== null && value !== "") keys.add(key);
    });
    return keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = <K extends keyof SearchBriefing>(key: K, value: SearchBriefing[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const toggleAmenity = (amenity: string) =>
    setForm((f) => ({
      ...f,
      amenities: f.amenities.includes(amenity)
        ? f.amenities.filter((a) => a !== amenity)
        : [...f.amenities, amenity],
    }));

  // Diferenciais fora do vocabulário padrão (o modelo pode inventar um rótulo)
  // continuam visíveis e desmarcáveis.
  const amenityChips = useMemo(
    () => Array.from(new Set([...AMENITY_OPTIONS, ...form.amenities])),
    [form.amenities],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contact.name.trim() || !isValidPhoneBR(contact.phone)) {
      toast({ title: "Preencha nome e telefone", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const notes = buildBriefingNotes(form);

      // RPC SECURITY DEFINER: insert direto em agency_leads não passa na RLS
      // para visitante deslogado — falharia calado.
      const lead = await createAttributedLead({
        name: contact.name.trim(),
        phone: contact.phone.trim(),
        email: contact.email.trim() || undefined,
        referralToken: token,
        notes,
        interest: form.transaction,
        source: "ws_ia_briefing",
      });
      if (!lead.ok) throw new Error(lead.error);

      // Enfileira a busca ativa. O worker (pg_cron a cada 10min) consome daqui e
      // roda a cascata de fontes; o resultado vai para curadoria, não para o
      // cliente. Falha aqui não invalida o lead — ele já está no CRM.
      const queued = await enqueuePropertySearch({
        name: contact.name.trim(),
        phone: contact.phone.trim(),
        email: contact.email.trim() || undefined,
        briefing: form,
        leadId: lead.leadId,
      });
      if (!queued.ok && import.meta.env.DEV) {
        console.error("enqueue da busca falhou:", queued.error);
      }

      void avisarLeadSite({ nome: contact.name.trim(), telefone: contact.phone.trim(), email: contact.email.trim(), origem: "briefing da Gabi IA", mensagem: notes });
      await supabase.from("leads").insert({
        ...lerUtm(),
        name: contact.name.trim(),
        email: contact.email.trim() || `nao-informado@${BRAND_CONTACT.emailDomain}`,
        phone: contact.phone.trim(),
        city: form.city || "Brasil",
        contact_type: "property_request",
        notes,
        status: "new",
        origin: "ws_ia_briefing",
        origin_section: "market_intelligence_chat",
      });

      trackConversion({
        event_type: "lead_created",
        metadata: {
          source: "ws_ia_briefing",
          property_type: form.propertyType || null,
          transaction: form.transaction,
          neighborhood: form.neighborhood || null,
          summary: buildBriefingSummary(form),
        },
      });

      setSubmitted(true);
      toast({ title: "Briefing enviado", description: "Nossa curadoria retorna em até 24h." });
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      toast({ title: "Não foi possível enviar", description: "Tente novamente.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-primary/25 bg-secondary/5 p-5"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <Check className="w-4 h-4 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Briefing recebido</p>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              Nossa curadoria já está buscando — inclusive fora da plataforma. Retorno em até{" "}
              <strong className="text-foreground">24 horas</strong> no telefone informado.
            </p>
            <p className="text-[11px] text-muted-foreground/70 mt-2.5">{buildBriefingSummary(form)}</p>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.form
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      onSubmit={handleSubmit}
      className="rounded-2xl border border-border/30 bg-secondary/5 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
          <Search className="w-4 h-4 text-primary" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">Briefing da busca personalizada</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {prefilled.size > 0
              ? "Já preenchi o que entendi da conversa. Confirme ou ajuste."
              : "Quanto mais preciso, melhor a curadoria."}
          </p>
        </div>
      </div>

      {/* Tipo e operação */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className={labelClass} htmlFor={`${uid}-type`}>
            Tipo de imóvel {prefilled.has("propertyType") && <PrefillMark />}
          </label>
          <select
            id={`${uid}-type`}
            value={form.propertyType}
            onChange={(e) => set("propertyType", e.target.value)}
            className={fieldClass}
          >
            <option value="">Indiferente</option>
            {PROPERTY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`${uid}-transaction`}>Operação</label>
          <select
            id={`${uid}-transaction`}
            value={form.transaction}
            onChange={(e) => set("transaction", e.target.value as SearchBriefing["transaction"])}
            className={fieldClass}
          >
            <option value="buy">Comprar</option>
            <option value="rent">Alugar</option>
          </select>
        </div>
      </div>

      {/* Localização */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className={labelClass} htmlFor={`${uid}-hood`}>
            Bairro {prefilled.has("neighborhood") && <PrefillMark />}
          </label>
          <input
            id={`${uid}-hood`}
            value={form.neighborhood}
            onChange={(e) => set("neighborhood", e.target.value)}
            placeholder="Ex: Belvedere"
            className={fieldClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor={`${uid}-city`}>
            Cidade {prefilled.has("city") && <PrefillMark />}
          </label>
          <input
            id={`${uid}-city`}
            value={form.city}
            onChange={(e) => set("city", e.target.value)}
            placeholder="Ex: Belo Horizonte"
            className={fieldClass}
          />
        </div>
      </div>

      {/* Faixa de valor */}
      <div>
        <label className={labelClass}>
          Valor desejado {(prefilled.has("priceMin") || prefilled.has("priceMax")) && <PrefillMark />}
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground/60">R$</span>
            <input
              value={currencyDisplay(form.priceMin)}
              onChange={(e) => set("priceMin", parseCurrency(e.target.value))}
              inputMode="numeric"
              placeholder="Mínimo"
              aria-label="Valor mínimo"
              className={`${fieldClass} pl-9`}
            />
          </div>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground/60">R$</span>
            <input
              value={currencyDisplay(form.priceMax)}
              onChange={(e) => set("priceMax", parseCurrency(e.target.value))}
              inputMode="numeric"
              placeholder="Máximo"
              aria-label="Valor máximo"
              className={`${fieldClass} pl-9`}
            />
          </div>
        </div>
      </div>

      {/* Specs */}
      <div className="grid grid-cols-3 gap-2.5">
        <div>
          <label className={labelClass} htmlFor={`${uid}-bed`}>
            Quartos {prefilled.has("bedrooms") && <PrefillMark />}
          </label>
          <input
            id={`${uid}-bed`}
            value={form.bedrooms ?? ""}
            onChange={(e) => set("bedrooms", parseCurrency(e.target.value))}
            inputMode="numeric"
            placeholder="—"
            className={fieldClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor={`${uid}-bath`}>
            Banheiros {prefilled.has("bathrooms") && <PrefillMark />}
          </label>
          <input
            id={`${uid}-bath`}
            value={form.bathrooms ?? ""}
            onChange={(e) => set("bathrooms", parseCurrency(e.target.value))}
            inputMode="numeric"
            placeholder="—"
            className={fieldClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor={`${uid}-area`}>
            Área mín. (m²) {prefilled.has("areaMin") && <PrefillMark />}
          </label>
          <input
            id={`${uid}-area`}
            value={form.areaMin ?? ""}
            onChange={(e) => set("areaMin", parseCurrency(e.target.value))}
            inputMode="numeric"
            placeholder="—"
            className={fieldClass}
          />
        </div>
      </div>

      {/* Diferenciais */}
      <div>
        <label className={labelClass}>
          Diferenciais {prefilled.has("amenities") && <PrefillMark />}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {amenityChips.map((amenity) => {
            const active = form.amenities.includes(amenity);
            return (
              <button
                key={amenity}
                type="button"
                onClick={() => toggleAmenity(amenity)}
                aria-pressed={active}
                className={`px-2.5 py-1.5 rounded-none text-[11px] border transition-colors ${
                  active
                    ? "bg-primary/15 border-primary/40 text-foreground"
                    : "bg-transparent border-border/30 text-muted-foreground hover:border-border/60"
                }`}
              >
                {amenity}
              </button>
            );
          })}
        </div>
      </div>

      {/* Observações */}
      <div>
        <label className={labelClass} htmlFor={`${uid}-notes`}>Observações</label>
        <textarea
          id={`${uid}-notes`}
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
          rows={2}
          placeholder="Algo mais que a curadoria precisa saber?"
          className={`${fieldClass} resize-none`}
        />
      </div>

      {/* Contato */}
      <div className="pt-3 border-t border-border/20 space-y-2.5">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Para retornarmos com as opções
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <input
            value={contact.name}
            onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
            placeholder="Seu nome *"
            aria-label="Seu nome"
            required
            className={fieldClass}
          />
          <input
            type="tel"
            value={contact.phone}
            onChange={(e) => setContact((c) => ({ ...c, phone: formatPhoneBR(e.target.value) }))}
            placeholder={`${PHONE_PLACEHOLDER} *`}
            aria-label="Seu telefone"
            inputMode="tel"
            autoComplete="tel"
            maxLength={PHONE_MAX_LENGTH}
            required
            className={fieldClass}
          />
        </div>
        <input
          value={contact.email}
          onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
          placeholder="E-mail (opcional)"
          aria-label="Seu e-mail"
          type="email"
          className={fieldClass}
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-foreground text-background text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {loading ? "Enviando..." : "Enviar briefing para a curadoria"}
      </button>
    </motion.form>
  );
}
