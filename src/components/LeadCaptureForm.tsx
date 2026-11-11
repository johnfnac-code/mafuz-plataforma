import { useState } from "react";
import { motion } from "framer-motion";
import { z } from "zod";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import { Send, CheckCircle2, User, Mail, Phone, MapPin, MessageSquare, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { trackConversion } from "@/lib/analytics";
import { BRAND_NAME } from "@/lib/brand";
import { isUuid } from "@/lib/dbProperty";
import { createAttributedLead } from "@/lib/dbReferral";
import { useReferral } from "@/contexts/ReferralContext";
import { CONTACT } from "@/lib/contact";
import { avisarLeadSite } from "@/lib/leadSite";
import { lerUtm } from "@/lib/utm";

const leadSchema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(100, "Máx 100 caracteres"),
  email: z.string().trim().email("E-mail inválido").max(255),
  phone: z.string().trim().refine(isValidPhoneBR, PHONE_ERROR_MESSAGE),
  city: z.string().trim().min(2, "Informe sua cidade").max(80),
  notes: z.string().trim().max(500, "Máx 500 caracteres").optional().or(z.literal("")),
});

interface LeadCaptureFormProps {
  propertyId?: string;
  propertyTitle?: string;
  propertyPrice?: string;
  propertyLocation?: string;
  propertyCode?: string;
  contactType?: "general" | "property" | "valuation" | "visit";
  title?: string;
  subtitle?: string;
  compact?: boolean;
  origin?: string;
  originSection?: string;
  defaultIntent?: string;
  defaultNotes?: string;
  onSuccess?: () => void;
}

const LeadCaptureForm = ({
  propertyId,
  propertyTitle,
  propertyPrice,
  propertyLocation,
  propertyCode,
  contactType = "general",
  title = `Fale com a ${BRAND_NAME}`,
  subtitle = "Resposta personalizada em até 5 minutos",
  compact = false,
  origin = "website",
  originSection,
  defaultIntent,
  defaultNotes = "",
  onSuccess,
}: LeadCaptureFormProps) => {
  // Corretor do link personalizado, se o visitante chegou por um. Vale pela sessão.
  const { token } = useReferral();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [intent, setIntent] = useState<string>(defaultIntent || (contactType === "valuation" ? "sell" : "buy"));
  const [notes, setNotes] = useState(defaultNotes);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const result = leadSchema.safeParse({ name, email, phone, city, notes });
    if (!result.success) {
      const errs: Record<string, string> = {};
      result.error.issues.forEach((iss) => {
        if (iss.path[0]) errs[String(iss.path[0])] = iss.message;
      });
      setErrors(errs);
      return;
    }

    setLoading(true);
    try {
      const propertyContextParts = [
        propertyTitle ? `Imóvel: ${propertyTitle}` : null,
        propertyCode ? `Código: ${propertyCode}` : null,
        propertyLocation ? `Local: ${propertyLocation}` : null,
        propertyPrice ? `Valor: ${propertyPrice}` : null,
      ].filter(Boolean);
      const propertyContext = propertyContextParts.join(" | ");

      const fullNotes = [
        propertyContext || null,
        notes,
      ].filter(Boolean).join(" — ");

      // Persistência primária no painel admin (agency_leads).
      //
      // Via RPC, não insert direto: agency_leads não tem policy de INSERT para
      // anon, então o insert do client falhava CALADO para todo visitante
      // deslogado — o lead nunca chegava ao painel. A RPC é SECURITY DEFINER e
      // ainda resolve, no servidor, o corretor do link personalizado (se houver),
      // de modo que o lead nasce atribuído a quem encaminhou.
      const leadRes = await createAttributedLead({
        name: result.data.name,
        phone: result.data.phone,
        email: result.data.email,
        propertyId: propertyId && isUuid(propertyId) ? propertyId : undefined,
        referralToken: token,
        notes: fullNotes || undefined,
        interest: intent,
        source: token
          ? "referral_link"
          : contactType === "property" ? "site_property" : `site_${contactType}`,
      });
      if (!leadRes.ok) console.warn("agency_leads rpc failed:", leadRes.error);

      // Persistência secundária (legado /leads) — não bloqueia se falhar
      void avisarLeadSite({ nome: result.data.name, telefone: result.data.phone, email: result.data.email, origem: origin || "formulário do site", imovel: propertyTitle || undefined, mensagem: fullNotes || undefined });
      const { error } = await supabase.from("leads").insert({
        ...lerUtm(),
        name: result.data.name,
        email: result.data.email,
        phone: result.data.phone,
        city: result.data.city,
        property_id: propertyId || null,
        contact_type: contactType,
        notes: fullNotes || null,
        status: "new",
        origin,
        origin_section: originSection || (propertyTitle ? "property_detail" : "homepage"),
      });
      if (error) console.warn("leads insert failed:", error.message);

      // Analytics conversion event
      trackConversion({
        event_type: "lead_created",
        property_id: propertyId,
        metadata: {
          contact_type: contactType,
          origin,
          origin_section: originSection,
          intent,
          property_title: propertyTitle,
        },
      });

      setSuccess(true);
      toast({
        title: "Mensagem enviada!",
        description: `Um especialista ${BRAND_NAME} entrará em contato em breve.`,
      });

      // WhatsApp follow-up — mensagem rica para a IA dar continuidade
      const msgLines = propertyTitle
        ? [
            `Olá ${BRAND_NAME}! Sou ${result.data.name} e tenho interesse neste imóvel:`,
            ``,
            `🏡 ${propertyTitle}`,
            propertyCode ? `🔖 Código: ${propertyCode}` : null,
            propertyLocation ? `📍 ${propertyLocation}` : null,
            propertyPrice ? `💰 ${propertyPrice}` : null,
            ``,
            `Gostaria de mais informações e de agendar uma visita.`,
            notes ? `Observação: ${notes}` : null,
          ].filter(Boolean)
        : [`Olá ${BRAND_NAME}, sou ${result.data.name} e gostaria de mais informações sobre os imóveis disponíveis.`];
      const msg = msgLines.join("\n");
      setTimeout(() => {
        window.open(`${CONTACT.whatsappLink}?text=${encodeURIComponent(msg)}`, "_blank");
      }, 800);

      onSuccess?.();
    } catch (err) {
      console.error(err);
      toast({
        title: "Não foi possível enviar",
        description: "Tente novamente ou fale conosco pelo WhatsApp.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="text-center py-8 px-4"
      >
        <div className="w-14 h-14 rounded-none bg-primary/10 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-7 h-7 text-primary" />
        </div>
        <h3 className="font-display text-xl text-foreground mb-2">Recebido com sucesso</h3>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          Sua mensagem chegou ao time {BRAND_NAME}. Em até <span className="text-foreground font-medium">5 minutos</span> um
          especialista entrará em contato.
        </p>
      </motion.div>
    );
  }

  const inputBase =
    "w-full bg-secondary/40 border border-border/40 rounded-lg px-3.5 py-3 text-base md:text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-all min-h-[44px]";

  return (
    <form onSubmit={handleSubmit} className={`space-y-3 ${compact ? "" : "max-w-md mx-auto"}`}>
      {!compact && (
        <div className="text-center mb-5">
          <h3 className="font-display text-lg sm:text-xl text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
        </div>
      )}

      <div className="relative">
        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60 pointer-events-none" />
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome completo"
          className={`${inputBase} pl-10`}
          autoComplete="name"
        />
        {errors.name && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.name}</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60 pointer-events-none" />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="E-mail"
            className={`${inputBase} pl-10`}
            autoComplete="email"
            inputMode="email"
          />
          {errors.email && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.email}</p>}
        </div>

        <div className="relative">
          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60 pointer-events-none" />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
            placeholder={PHONE_PLACEHOLDER}
            className={`${inputBase} pl-10`}
            autoComplete="tel"
            inputMode="tel"
            maxLength={PHONE_MAX_LENGTH}
          />
          {errors.phone && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.phone}</p>}
        </div>
      </div>

      <div className="relative">
        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60 pointer-events-none" />
        <input
          type="text"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Cidade"
          className={`${inputBase} pl-10`}
          autoComplete="address-level2"
        />
        {errors.city && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.city}</p>}
      </div>

      <div className="relative">
        <Target className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60 pointer-events-none z-10" />
        <select
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          className={`${inputBase} pl-10 appearance-none cursor-pointer`}
        >
          <option value="buy">Quero comprar</option>
          <option value="rent">Quero alugar</option>
          <option value="sell">Quero vender meu imóvel</option>
          <option value="rent_out">Quero alugar meu imóvel</option>
          <option value="valuation">Quero uma avaliação</option>
          <option value="invest">Quero investir</option>
        </select>
      </div>

      <div className="relative">
        <MessageSquare className="absolute left-3 top-3.5 w-4 h-4 text-muted-foreground/60 pointer-events-none" />
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={propertyTitle ? `Sobre ${propertyTitle}...` : "Como podemos ajudar?"}
          rows={3}
          maxLength={500}
          className={`${inputBase} pl-10 resize-none min-h-[88px]`}
        />
        {errors.notes && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.notes}</p>}
      </div>

      <Button
        type="submit"
        disabled={loading}
        className="w-full btn-premium rounded-none h-12 gap-2 text-sm"
      >
        <Send className="w-4 h-4" />
        {loading ? "Enviando..." : "Enviar mensagem"}
      </Button>

      <p className="text-[10px] text-center text-muted-foreground/70 leading-relaxed">
        Ao enviar, você concorda com nossa política de privacidade.
        Resposta personalizada em até <span className="text-foreground/80 font-medium">5 minutos</span>.
      </p>
    </form>
  );
};

export default LeadCaptureForm;
