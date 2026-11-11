// Diálogo de perfil do corretor + agendamento de visita.
//
// Compartilhado por dois caminhos de atribuição diferentes:
//   * vitrine (PropertyBrokers)     → lead pelo corretor do card
//   * link personalizado (Referral) → lead pelo token, resolvido no servidor
// Por isso o envio entra como prop `onSubmit` em vez de ficar acoplado a uma RPC.
//
// Logado com nome+telefone no perfil → agenda em 1 clique. Caso contrário → formulário.
import { useState, useEffect } from "react";
import { Star, MapPin, Shield, Award, Loader2, CalendarCheck, Check } from "lucide-react";
import { z } from "zod";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import type { BrokerVitrineCard } from "@/lib/dbCredits";
import { specialtyLabel } from "@/lib/brokerSpecialties";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";

// Reexport por compatibilidade: BrokerScheduler e outras telas importam daqui.
// A lista canônica (com as 8 especialidades, não só 4) mora em lib.
export { SPECIALTY_LABELS, specialtyLabel } from "@/lib/brokerSpecialties";

export const initials = (name: string) =>
  name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();

export const StarRating = ({ rating, size = "sm" }: { rating: number; size?: "sm" | "md" }) => {
  const sizeClass = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${sizeClass} ${star <= Math.round(rating) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`}
        />
      ))}
    </div>
  );
};

const leadSchema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(100),
  email: z.string().trim().email("E-mail inválido").max(255).optional().or(z.literal("")),
  phone: z.string().trim().refine(isValidPhoneBR, PHONE_ERROR_MESSAGE),
});

export interface LeadPayload { name: string; email: string; phone: string }

const BrokerContactDialog = ({
  broker, badge, onSubmit, onClose,
}: {
  broker: BrokerVitrineCard;
  badge?: { label: string; className: string } | null;
  onSubmit: (p: LeadPayload) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}) => {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const firstName = broker.full_name.split(" ")[0];

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [formRequested, setFormRequested] = useState(false);

  // O perfil chega de forma assíncrona — derivar no render (e não no estado inicial)
  // evita travar no formulário quando o AuthContext ainda não carregou.
  const oneClick = Boolean(user && profile?.full_name && profile?.phone);
  const showForm = formRequested || !oneClick;

  useEffect(() => {
    if (profile) {
      setName((v) => v || profile.full_name || "");
      setEmail((v) => v || profile.email || "");
      setPhone((v) => v || formatPhoneBR(profile.phone || ""));
    }
  }, [profile]);

  const send = async (payload: LeadPayload) => {
    setLoading(true);
    const res = await onSubmit(payload);
    setLoading(false);
    if (!res.ok) {
      toast({ title: "Não foi possível enviar", description: res.error, variant: "destructive" });
      return;
    }
    setSent(true);
    toast({ title: "Visita solicitada!", description: `${firstName} entrará em contato para combinar o horário.` });
  };

  const scheduleOneClick = () => {
    if (!profile) return;
    send({ name: profile.full_name, email: profile.email ?? "", phone: profile.phone });
  };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const parsed = leadSchema.safeParse({ name, email, phone });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((i) => { if (i.path[0]) errs[String(i.path[0])] = i.message; });
      setErrors(errs);
      return;
    }
    send({ name: parsed.data.name, email: parsed.data.email || "", phone: parsed.data.phone });
  };

  const brokerSpecialty = broker.specialty ? specialtyLabel(broker.specialty) : null;
  const areas = broker.areas_of_operation ?? [];
  const inputBase = "w-full bg-secondary/40 border border-border/40 rounded-lg px-3.5 py-3 text-base md:text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-all min-h-[44px]";

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader className="items-center text-center">
          <Avatar className="w-20 h-20 border-2 border-primary/25 mb-1">
            <AvatarImage src={broker.avatar_url || undefined} />
            <AvatarFallback className="bg-primary/10 text-primary font-display text-xl">{initials(broker.full_name)}</AvatarFallback>
          </Avatar>
          <DialogTitle className="font-display text-xl flex items-center justify-center gap-2">
            {broker.full_name}
            <Shield className="w-4 h-4 text-primary flex-shrink-0" />
          </DialogTitle>
          <DialogDescription className="sr-only">Perfil do corretor e agendamento de visita</DialogDescription>

          <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
            <span className="text-xs px-2 py-0.5 rounded-none bg-primary/5 border border-primary/15 text-primary font-medium">
              CRECI {broker.creci}{broker.creci_uf ? `/${broker.creci_uf}` : ""}
            </span>
            {badge && (
              <span className={`text-[10px] px-2 py-0.5 rounded-none border font-medium ${badge.className}`}>{badge.label}</span>
            )}
            {brokerSpecialty && <span className="text-xs text-muted-foreground">{brokerSpecialty}</span>}
          </div>

          {broker.review_count > 0 ? (
            <div className="flex items-center justify-center gap-1 pt-1">
              <StarRating rating={broker.avg_rating} />
              <span className="text-xs font-medium text-foreground ml-1">{broker.avg_rating.toFixed(1)}</span>
              <span className="text-xs text-muted-foreground">({broker.review_count})</span>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground flex items-center justify-center gap-1 pt-1">
              <Award className="w-3 h-3" /> Corretor verificado
            </span>
          )}
        </DialogHeader>

        {broker.bio && <p className="text-sm text-muted-foreground leading-relaxed text-center">{broker.bio}</p>}

        <div className="grid grid-cols-3 gap-3">
          <div className="text-center p-3 rounded-xl bg-secondary/30">
            <span className="block text-lg font-semibold text-foreground">{broker.years_experience ?? "—"}</span>
            <span className="text-xs text-muted-foreground">anos exp.</span>
          </div>
          <div className="text-center p-3 rounded-xl bg-secondary/30">
            <span className="block text-lg font-semibold text-foreground">{broker.total_visits}</span>
            <span className="text-xs text-muted-foreground">visitas</span>
          </div>
          <div className="text-center p-3 rounded-xl bg-secondary/30">
            <div className="flex items-center justify-center gap-1">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span className="text-lg font-semibold text-foreground">{broker.avg_rating.toFixed(1)}</span>
            </div>
            <span className="text-xs text-muted-foreground">{broker.review_count} avaliações</span>
          </div>
        </div>

        {areas.length > 0 && (
          <div>
            <span className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">Áreas de atuação</span>
            <div className="flex flex-wrap gap-1.5">
              {areas.map((area) => (
                <span key={area} className="text-xs px-2.5 py-1 rounded-none bg-secondary border border-border/50 text-foreground">
                  <MapPin className="w-3 h-3 inline mr-1" />{area}
                </span>
              ))}
            </div>
          </div>
        )}

        {sent ? (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-center">
            <div className="w-10 h-10 rounded-full bg-primary/15 flex items-center justify-center mx-auto mb-2">
              <Check className="w-5 h-5 text-primary" />
            </div>
            <p className="text-sm font-medium text-foreground">Visita solicitada!</p>
            <p className="text-xs text-muted-foreground mt-1">{firstName} recebeu seu contato e vai combinar o melhor horário com você.</p>
          </div>
        ) : showForm ? (
          <form onSubmit={submitForm} className="space-y-3">
            <div>
              <input className={inputBase} placeholder="Nome completo" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              {errors.name && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.name}</p>}
            </div>
            <div>
              <input className={inputBase} placeholder="E-mail (opcional)" value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" />
              {errors.email && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.email}</p>}
            </div>
            <div>
              <input className={inputBase} placeholder={PHONE_PLACEHOLDER} value={phone} onChange={(e) => setPhone(formatPhoneBR(e.target.value))} type="tel" inputMode="tel" autoComplete="tel" maxLength={PHONE_MAX_LENGTH} />
              {errors.phone && <p className="text-[11px] text-destructive mt-1 ml-1">{errors.phone}</p>}
            </div>
            <Button type="submit" disabled={loading} className="w-full btn-premium rounded-none h-12 gap-2 text-sm">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarCheck className="w-4 h-4" />}
              {loading ? "Enviando..." : "Quero agendar uma visita"}
            </Button>
            <p className="text-[10px] text-center text-muted-foreground/70">Resposta personalizada em até 5 minutos.</p>
          </form>
        ) : (
          <div className="space-y-2">
            <Button onClick={scheduleOneClick} disabled={loading} className="w-full btn-premium rounded-none h-12 gap-2 text-sm">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarCheck className="w-4 h-4" />}
              {loading ? "Enviando..." : "Quero agendar uma visita"}
            </Button>
            <p className="text-[11px] text-center text-muted-foreground">
              {firstName} receberá seus dados de contato.{" "}
              <button type="button" onClick={() => setFormRequested(true)} className="text-primary hover:underline">
                Usar outros dados
              </button>
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BrokerContactDialog;
