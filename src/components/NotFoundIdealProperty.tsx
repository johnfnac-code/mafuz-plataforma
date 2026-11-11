import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Search, MapPin, Bed, Bath, Maximize, DollarSign, Send, CheckCircle, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import { CONTACT } from "@/lib/contact";
import { avisarLeadSite } from "@/lib/leadSite";
import { linkGabi, msgBusca } from "@/lib/mensagensGabi";
import { lerUtm } from "@/lib/utm";


interface NotFoundIdealPropertyProps {
  onClose?: () => void;
  context?: "ia" | "map";
}

const NotFoundIdealProperty = ({ onClose, context = "ia" }: NotFoundIdealPropertyProps) => {
  const { toast } = useToast();
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    neighborhood: "",
    bedrooms: "",
    area: "",
    budget: "",
    details: "",
  });

  const handleSubmit = async () => {
    if (!form.name || !isValidPhoneBR(form.phone)) {
      toast({ title: "Preencha seu nome e telefone", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      void avisarLeadSite({ nome: form.name, telefone: form.phone, email: form.email, origem: "imóvel não encontrado", mensagem: `Bairro: ${form.neighborhood || "N/I"} · Quartos: ${form.bedrooms || "N/I"} · Orçamento: ${form.budget || "N/I"} · ${form.details || ""}` });
      await supabase.from("leads").insert({
        ...lerUtm(),
        name: form.name,
        email: form.email || "nao-informado@mafuz.com.br",
        phone: form.phone,
        city: "Belo Horizonte",
        contact_type: "property_request",
        notes: `[Imóvel não encontrado - ${context}] Bairro: ${form.neighborhood || "N/I"} | Quartos: ${form.bedrooms || "N/I"} | Área: ${form.area || "N/I"} | Orçamento: ${form.budget || "N/I"} | Detalhes: ${form.details || "N/I"}`,
        status: "new",
      });
      setSubmitted(true);
      toast({ title: "Solicitação enviada!", description: "Encontraremos seu imóvel em até 24 horas." });
    } catch {
      toast({ title: "Erro ao enviar", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-12 px-6">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", delay: 0.1 }}>
          <CheckCircle className="w-16 h-16 text-emerald-500 mx-auto mb-6" />
        </motion.div>
        <h3 className="font-display text-2xl text-foreground mb-3">Solicitação Recebida!</h3>
        <p className="text-muted-foreground mb-2">Nossa equipe de especialistas já está buscando o imóvel ideal para você.</p>
        
        <div className="my-6 p-4 rounded-2xl bg-primary/5 border border-primary/15 max-w-md mx-auto">
          <div className="flex items-center justify-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-none bg-primary/10 flex items-center justify-center">
              <span className="text-lg">⏱️</span>
            </div>
            <div className="text-left">
              <span className="text-sm font-semibold text-primary block">Garantia 24 Horas</span>
              <span className="text-xs text-muted-foreground">Retornaremos com opções exclusivas</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Sua requisição foi enviada para nossa rede de corretores especializados. 
            Eles buscarão imóveis compatíveis com seu perfil e entrarão em contato em até 24 horas.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <a
            href={linkGabi(msgBusca(`${form.neighborhood ? `imóvel em ${form.neighborhood}` : "um imóvel"}${form.bedrooms ? `, ${form.bedrooms} quartos` : ""}${form.budget ? `, até ${form.budget}` : ""}. Acabei de enviar a busca personalizada pelo site.`, form.name))}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-none bg-[#25D366]/10 border border-[#25D366]/30 text-[#25D366] hover:bg-[#25D366]/20 transition-all text-sm font-medium"
          >
            <MessageCircle className="w-4 h-4" /> Falar com Especialista agora
          </a>
          {onClose && (
            <Button variant="outline" onClick={onClose} className="rounded-full">Fechar</Button>
          )}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="py-8 px-6 max-w-2xl mx-auto">
      <div className="text-center mb-8">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-none bg-primary/5 border border-primary/15 mb-4">
          <Search className="w-3 h-3 text-primary" />
          <span className="text-xs text-primary font-medium">Busca Personalizada</span>
        </div>
        <h3 className="font-display text-2xl md:text-3xl text-foreground mb-2">Nós encontramos seu imóvel ideal em até 24h</h3>
        <p className="text-sm text-muted-foreground">Deixe seu nome, telefone e e-mail — nossa curadoria entra em contato com opções exclusivas para você.</p>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 block">Nome *</label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Seu nome" className="h-12 rounded-xl" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 block">Telefone *</label>
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PHONE_MAX_LENGTH}
              value={form.phone}
              onChange={e => setForm(f => ({ ...f, phone: formatPhoneBR(e.target.value) }))}
              placeholder={PHONE_PLACEHOLDER}
              className="h-12 rounded-xl"
            />
            {form.phone && !isValidPhoneBR(form.phone) && (
              <p className="text-[10px] text-amber-700 mt-1 italic">{PHONE_ERROR_MESSAGE}</p>
            )}
          </div>
        </div>

        <div>
          <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 block">E-mail</label>
          <Input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="seu@email.com" className="h-12 rounded-xl" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1"><MapPin className="w-3 h-3" /> Bairro</label>
            <Input value={form.neighborhood} onChange={e => setForm(f => ({ ...f, neighborhood: e.target.value }))} placeholder="Ex: Belvedere" className="h-10 rounded-xl text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1"><Bed className="w-3 h-3" /> Quartos</label>
            <Input value={form.bedrooms} onChange={e => setForm(f => ({ ...f, bedrooms: e.target.value }))} placeholder="3+" className="h-10 rounded-xl text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1"><Maximize className="w-3 h-3" /> Área (m²)</label>
            <Input value={form.area} onChange={e => setForm(f => ({ ...f, area: e.target.value }))} placeholder="200+" className="h-10 rounded-xl text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1"><DollarSign className="w-3 h-3" /> Orçamento</label>
            <Input value={form.budget} onChange={e => setForm(f => ({ ...f, budget: e.target.value }))} placeholder="Até 5M" className="h-10 rounded-xl text-sm" />
          </div>
        </div>

        <div>
          <label className="text-xs text-muted-foreground uppercase tracking-wider mb-1 block">Detalhes adicionais</label>
          <Textarea value={form.details} onChange={e => setForm(f => ({ ...f, details: e.target.value }))} placeholder="Descreva características importantes: vista, piscina, condomínio fechado, etc." className="rounded-xl min-h-[80px]" />
        </div>

        <Button onClick={handleSubmit} disabled={loading} className="w-full h-12 rounded-xl btn-premium gap-2">
          <Send className="w-4 h-4" />
          {loading ? "Enviando..." : "Encontrar Meu Imóvel Ideal"}
        </Button>
      </div>
    </motion.div>
  );
};

export default NotFoundIdealProperty;
