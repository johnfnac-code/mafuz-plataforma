import { useSearchParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useState } from "react";
import { Check, ArrowLeft, Sparkles, MessageCircle } from "lucide-react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";

import PremiumDivider from "@/components/PremiumDivider";
import { getPropertyById } from "@/data/properties";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import { CONTACT } from "@/lib/contact";
import { isUuid } from "@/lib/dbProperty";
import { createAttributedLead } from "@/lib/dbReferral";
import { useReferral } from "@/contexts/ReferralContext";
import { avisarLeadSite } from "@/lib/leadSite";
import { linkGabi, msgGeral, msgImovel, msgVisita } from "@/lib/mensagensGabi";
import { lerUtm } from "@/lib/utm";

const getWhatsAppUrl = (propertyTitle?: string, isVisit?: boolean) =>
  isVisit
    ? linkGabi(msgVisita(propertyTitle ? { titulo: propertyTitle } : null))
    : propertyTitle
      ? linkGabi(msgImovel({ titulo: propertyTitle }))
      : linkGabi(msgGeral());

const contactSchema = z.object({
  name: z.string().trim().min(2, "Nome deve ter pelo menos 2 caracteres").max(100, "Nome muito longo"),
  phone: z.string().trim().refine(isValidPhoneBR, PHONE_ERROR_MESSAGE),
  email: z.string().trim().email("Email inválido").max(255, "Email muito longo"),
  city: z.string().trim().min(2, "Cidade deve ter pelo menos 2 caracteres").max(100, "Cidade muito longa"),
});

const ContactPage = () => {
  const [searchParams] = useSearchParams();
  // Corretor do link personalizado — a atribuição vem da sessão, não da URL desta página.
  const { token } = useReferral();
  const propertyId = searchParams.get("imovel");
  const contactType = searchParams.get("tipo");
  const property = propertyId ? getPropertyById(propertyId) : null;

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    city: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const result = contactSchema.safeParse(formData);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach((err) => {
        if (err.path[0]) {
          fieldErrors[err.path[0] as string] = err.message;
        }
      });
      setErrors(fieldErrors);
      return;
    }

    setIsLoading(true);

    try {
      // Lead no painel, atribuído ao corretor do link personalizado (se o visitante
      // chegou por um). A atribuição sobrevive ao pulo /imovel → /contato porque vive
      // na sessão, não na URL desta página.
      await createAttributedLead({
        name: formData.name,
        phone: formData.phone,
        email: formData.email,
        propertyId: propertyId && isUuid(propertyId) ? propertyId : undefined,
        referralToken: token,
        source: token ? "referral_link" : `site_${contactType || "general"}`,
      });

      const { error } = await supabase.from("leads").insert({
        ...lerUtm(),
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        city: formData.city,
        property_id: propertyId || null,
        contact_type: contactType || "general",
      });

      if (error) throw error;

      void avisarLeadSite({ nome: formData.name, telefone: formData.phone, email: formData.email, origem: isVisitRequest ? "pedido de visita (contato)" : "página de contato", imovel: property?.title || undefined });

      setIsSubmitted(true);
      
      // Redirect to WhatsApp after successful submission
      const whatsappUrl = getWhatsAppUrl(property?.title, isVisitRequest);
      setTimeout(() => {
        window.open(whatsappUrl, "_blank");
      }, 1500);
    } catch (error) {
      if (import.meta.env.DEV) console.error("Error submitting lead:", error);
      setErrors({ submit: "Erro ao enviar. Por favor, tente novamente." });
    } finally {
      setIsLoading(false);
    }
  };

  const getTitle = () => {
    if (contactType === "visita") return "Agendar Visita";
    if (contactType === "informacao") return "Solicitar Informações";
    return "Entre em Contato";
  };

  const isVisitRequest = contactType === "visita";

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-background">
        
        <Navbar />
        <div className="min-h-screen flex items-center justify-center px-6 relative z-10">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
            className="max-w-md w-full text-center"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", delay: 0.2 }}
              className="w-24 h-24 rounded-none bg-gradient-to-br from-primary/30 to-primary/10 flex items-center justify-center mx-auto mb-8 relative"
            >
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
                className="absolute inset-0 rounded-none border border-primary/30"
                style={{ borderStyle: "dashed" }}
              />
              <Check className="w-12 h-12 text-primary" />
            </motion.div>
            
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              <h1 className="font-serif text-4xl text-foreground mb-4">
                Mensagem Enviada!
              </h1>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                Obrigado pelo seu interesse{property ? ` no ${property.title}` : ""}. 
                Você será redirecionado para o WhatsApp para falar com um especialista.
              </p>
              
              {/* WhatsApp Button - Always visible now */}
              <motion.a
                href={getWhatsAppUrl(property?.title, isVisitRequest)}
                target="_blank"
                rel="noopener noreferrer"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                className="inline-flex items-center gap-3 px-6 py-4 mb-6 bg-[#25D366]/10 border border-[#25D366]/30 rounded-xl text-[#25D366] hover:bg-[#25D366]/20 transition-all duration-300 w-full justify-center"
              >
                <MessageCircle className="w-5 h-5" />
                <span className="font-medium">Falar com Especialista via WhatsApp</span>
              </motion.a>
              
              <Link to="/" className="btn-premium rounded-lg inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                Explorar Mais Imoveis
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      
      <Navbar />

      {/* items-start no mobile: com o teclado aberto, items-center empurrava o form para fora da tela */}
      <section className="min-h-screen pt-32 pb-16 relative z-10 flex items-start md:items-center justify-center">
        <div className="container px-6 lg:px-12">
          <div className="max-w-lg mx-auto">
              {/* Left - Form */}
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6 }}
              >
                <Link
                  to={property ? `/imovel/${property.id}` : "/"}
                  className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-8 group"
                >
                  <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                  <span className="text-sm">Voltar</span>
                </Link>

                <motion.span
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="text-xs font-medium uppercase tracking-[0.3em] text-primary mb-4 block"
                >
                  {contactType === "visita" ? "Agende sua visita" : "Fale conosco"}
                </motion.span>
                
                <motion.h1
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="font-serif text-4xl lg:text-5xl font-bold text-foreground"
                >
                  {getTitle()}
                </motion.h1>
                <PremiumDivider size="md" className="!justify-start mt-3 mb-4" />
                
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.4 }}
                  className="text-muted-foreground mb-10"
                >
                  Preencha o formulário abaixo e um de nossos consultores entrará em contato 
                  para oferecer um atendimento personalizado.
                </motion.p>

                <motion.form
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5 }}
                  onSubmit={handleSubmit}
                  className="space-y-6"
                >
                  {/* Name */}
                  <div className="group">
                    <label htmlFor="name" className="block text-sm text-foreground mb-2">
                      Nome Completo *
                    </label>
                    <input
                      type="text"
                      id="name"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      className={`w-full input-luxury rounded-lg px-5 py-4 transition-all duration-300 focus:shadow-[0_0_20px_hsla(43,74%,47%,0.15)] ${
                        errors.name ? "border-destructive" : ""
                      }`}
                      placeholder="Seu nome"
                    />
                    {errors.name && (
                      <motion.p
                        initial={{ opacity: 0, y: -5 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-sm text-destructive mt-1"
                      >
                        {errors.name}
                      </motion.p>
                    )}
                  </div>

                  {/* Phone */}
                  <div>
                    <label htmlFor="phone" className="block text-sm text-foreground mb-2">
                      Telefone *
                    </label>
                    <input
                      type="tel"
                      id="phone"
                      name="phone"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={PHONE_MAX_LENGTH}
                      value={formData.phone}
                      onChange={(e) =>
                        handleChange({
                          ...e,
                          target: { ...e.target, name: "phone", value: formatPhoneBR(e.target.value) },
                        } as React.ChangeEvent<HTMLInputElement>)
                      }
                      className={`w-full input-luxury rounded-lg px-5 py-4 transition-all duration-300 focus:shadow-[0_0_20px_hsla(43,74%,47%,0.15)] ${
                        errors.phone ? "border-destructive" : ""
                      }`}
                      placeholder={PHONE_PLACEHOLDER}
                    />
                    {errors.phone && (
                      <motion.p
                        initial={{ opacity: 0, y: -5 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-sm text-destructive mt-1"
                      >
                        {errors.phone}
                      </motion.p>
                    )}
                  </div>

                  {/* Email */}
                  <div>
                    <label htmlFor="email" className="block text-sm text-foreground mb-2">
                      E-mail *
                    </label>
                    <input
                      type="email"
                      id="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      className={`w-full input-luxury rounded-lg px-5 py-4 transition-all duration-300 focus:shadow-[0_0_20px_hsla(43,74%,47%,0.15)] ${
                        errors.email ? "border-destructive" : ""
                      }`}
                      placeholder="seu@email.com"
                    />
                    {errors.email && (
                      <motion.p
                        initial={{ opacity: 0, y: -5 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-sm text-destructive mt-1"
                      >
                        {errors.email}
                      </motion.p>
                    )}
                  </div>

                  {/* City */}
                  <div>
                    <label htmlFor="city" className="block text-sm text-foreground mb-2">
                      Cidade *
                    </label>
                    <input
                      type="text"
                      id="city"
                      name="city"
                      value={formData.city}
                      onChange={handleChange}
                      className={`w-full input-luxury rounded-lg px-5 py-4 transition-all duration-300 focus:shadow-[0_0_20px_hsla(43,74%,47%,0.15)] ${
                        errors.city ? "border-destructive" : ""
                      }`}
                      placeholder="Sua cidade"
                    />
                    {errors.city && (
                      <motion.p
                        initial={{ opacity: 0, y: -5 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-sm text-destructive mt-1"
                      >
                        {errors.city}
                      </motion.p>
                    )}
                  </div>

                  {errors.submit && (
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-sm text-destructive text-center"
                    >
                      {errors.submit}
                    </motion.p>
                  )}

                  {/* Submit */}
                  <motion.button
                    type="submit"
                    disabled={isLoading}
                    className="btn-premium w-full rounded-lg disabled:opacity-50 relative overflow-hidden"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {isLoading ? (
                      <span className="flex items-center justify-center gap-2">
                        <motion.span
                          animate={{ rotate: 360 }}
                          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                          className="w-5 h-5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full"
                        />
                        Enviando...
                      </span>
                    ) : (
                      "Enviar Solicitação"
                    )}
                  </motion.button>

                  <p className="text-xs text-muted-foreground text-center">
                    Ao enviar, você concorda com nossa política de privacidade.
                  </p>
                </motion.form>
              </motion.div>
          </div>
        </div>
      </section>
      
      <SiteFooter />
    </div>
  );
};

export default ContactPage;
