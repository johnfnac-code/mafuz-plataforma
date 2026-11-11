import { useState } from "react";
import { motion } from "framer-motion";
import { Calendar, Clock, User, Mail, Phone, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { CONTACT } from "@/lib/contact";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import { linkGabi, msgVisita } from "@/lib/mensagensGabi";

interface AppointmentBookingProps {
  propertyId: string;
  sellerId: string;
  propertyTitle: string;
}

const AppointmentBooking = ({ propertyId, sellerId, propertyTitle }: AppointmentBookingProps) => {
  const { user, profile } = useAuth();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [name, setName] = useState(profile?.full_name || "");
  const [email, setEmail] = useState(profile?.email || "");
  const [phone, setPhone] = useState(formatPhoneBR(profile?.phone || ""));
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !time) {
      toast({ title: "Preencha data e horário", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const buyerId = user?.id || crypto.randomUUID();

      const { error } = await supabase.from("appointments").insert({
        property_id: propertyId,
        buyer_id: buyerId,
        seller_id: sellerId,
        scheduled_date: date,
        scheduled_time: time,
        buyer_name: name,
        buyer_email: email,
        buyer_phone: phone,
        notes: notes || null,
        status: "pending",
      });

      if (error) throw error;

      setSuccess(true);
      toast({ title: "Visita agendada com sucesso!", description: "Você receberá a confirmação em breve." });

      // Also open WhatsApp with confirmation
      window.open(linkGabi(msgVisita({ titulo: propertyTitle }, { nome: name, data: date, hora: time })), "_blank");
    } catch (error) {
      console.error(error);
      toast({ title: "Erro ao agendar", description: "Tente novamente.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-6">
        <div className="w-12 h-12 rounded-none bg-primary/10 flex items-center justify-center mx-auto mb-3">
          <Calendar className="w-6 h-6 text-primary" />
        </div>
        <p className="font-display text-lg text-foreground mb-1">Visita Agendada!</p>
        <p className="text-sm text-muted-foreground">Dia {date} às {time}</p>
      </motion.div>
    );
  }

  // Generate available times
  const times = ["09:00", "10:00", "11:00", "14:00", "15:00", "16:00", "17:00"];

  // Min date = tomorrow
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const minDate = tomorrow.toISOString().split("T")[0];

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h3 className="font-display text-lg text-foreground flex items-center gap-2">
        <Calendar className="w-5 h-5 text-primary" />
        Agendar Visita
      </h3>

      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">Data *</label>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          min={minDate}
          className="w-full input-luxury rounded-lg px-4 py-3 text-sm"
          required
        />
      </div>

      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">Horário *</label>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {times.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTime(t)}
              className={`py-3 rounded-lg text-xs font-medium transition-all ${
                time === t
                  ? "bg-primary text-primary-foreground"
                  : "border border-border/50 text-muted-foreground hover:border-primary/30 hover:text-foreground"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {!user && (
        <>
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Nome *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full input-luxury rounded-lg px-4 py-3 text-sm"
              placeholder="Seu nome"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full input-luxury rounded-lg px-4 py-3 text-sm"
                placeholder="email@exemplo.com"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Telefone</label>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={PHONE_MAX_LENGTH}
                value={phone}
                onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                className="w-full input-luxury rounded-lg px-4 py-3 text-sm"
                placeholder={PHONE_PLACEHOLDER}
              />
              {phone && !isValidPhoneBR(phone) && (
                <p className="text-[11px] text-amber-700 mt-1 italic">{PHONE_ERROR_MESSAGE}</p>
              )}
            </div>
          </div>
        </>
      )}

      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">Observações</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full input-luxury rounded-lg px-4 py-3 text-sm resize-none"
          placeholder="Alguma preferência ou observação?"
        />
      </div>

      <Button type="submit" disabled={loading || !date || !time} className="w-full btn-premium rounded-none gap-2">
        <Send className="w-4 h-4" />
        {loading ? "Agendando..." : "Confirmar Agendamento"}
      </Button>
    </form>
  );
};

export default AppointmentBooking;
