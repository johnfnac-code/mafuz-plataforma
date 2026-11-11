import { motion } from "framer-motion";
import { Award, Building2, Users, TrendingUp, Linkedin, Mail, Instagram } from "lucide-react";
import { cn } from "@/lib/utils";
import { BRAND_LOGO, BRAND_NAME } from "@/lib/brand";

interface TestimonialProfile {
  name: string;
  title: string;
  description: string;
  imageUrl: string;
  socials?: { icon: typeof Linkedin; url: string; label: string }[];
}

interface TestimonialCarouselProps {
  profiles: TestimonialProfile[];
  className?: string;
}

/**
 * Card de profile / depoimento — luxo sereno, foto à esquerda, conteúdo à direita.
 * Adaptado do componente original (sem next/image, sem dependência de tema dark forçado).
 */
export function TestimonialCarousel({ profiles, className }: TestimonialCarouselProps) {
  // Versão minimalista: renderiza apenas o primeiro profile (uso 1-slide).
  const profile = profiles[0];
  if (!profile) return null;

  return (
    <div className={cn("relative w-full max-w-5xl mx-auto", className)}>
      {/* DESKTOP — layout horizontal */}
      <div className="hidden md:grid grid-cols-12 gap-10 items-center">
        {/* Foto */}
        <motion.div
          initial={{ opacity: 0, x: -30 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="col-span-5 flex justify-center"
        >
          <div className="relative w-64 lg:w-72">
            <div className="absolute -inset-4 bg-gradient-to-br from-[hsl(40,5%,60%)]/15 via-transparent to-primary/10 rounded-[2.5rem] blur-2xl" />
            <div className="relative aspect-[4/5] rounded-[2.5rem] overflow-hidden border border-[hsl(40,5%,60%)]/30 shadow-[0_30px_70px_-20px_rgba(0,0,0,0.5)] bg-gradient-to-br from-secondary/40 to-card">
              <img
                src={profile.imageUrl}
                alt={profile.name}
                className="w-full h-full object-cover"
                loading="lazy"
                draggable={false}
              />
            </div>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.4, duration: 0.5 }}
              className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-none bg-card/95 backdrop-blur-md border border-[hsl(40,5%,60%)]/40 shadow-xl whitespace-nowrap"
            >
              <div className="flex items-center gap-1.5">
                <Award className="w-3 h-3 text-[hsl(40,5%,55%)]" />
                <span className="text-[9px] uppercase tracking-[0.25em] text-foreground font-medium">
                  Fundador
                </span>
              </div>
            </motion.div>
          </div>
        </motion.div>

        {/* Conteúdo */}
        <motion.div
          initial={{ opacity: 0, x: 30 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, delay: 0.15 }}
          className="col-span-7 space-y-5"
        >
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-[hsl(40,5%,55%)] mb-2">
              {profile.name}
            </p>
            <h3 className="font-display text-2xl lg:text-3xl font-semibold text-foreground">
              {profile.title}
            </h3>
            <div className="w-12 h-px bg-[hsl(40,5%,60%)]/50 mt-3" />
          </div>

          <blockquote className="relative pl-5 border-l-2 border-[hsl(40,5%,60%)]/50 text-base lg:text-lg text-muted-foreground leading-relaxed font-light italic">
            {profile.description}
          </blockquote>

          {profile.socials && profile.socials.length > 0 && (
            <div className="flex items-center gap-3 pt-2">
              {profile.socials.map(({ icon: Icon, url, label }) => (
                <a
                  key={label}
                  href={url}
                  target={url.startsWith("http") ? "_blank" : undefined}
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="w-9 h-9 rounded-full border border-border/40 hover:border-[hsl(40,5%,60%)]/60 hover:bg-[hsl(40,5%,60%)]/5 flex items-center justify-center transition-all"
                >
                  <Icon className="w-4 h-4 text-muted-foreground" />
                </a>
              ))}
            </div>
          )}
        </motion.div>
      </div>

      {/* MOBILE — vertical */}
      <div className="md:hidden flex flex-col items-center text-center gap-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="relative w-48"
        >
          <div className="absolute -inset-3 bg-gradient-to-br from-[hsl(40,5%,60%)]/15 via-transparent to-primary/10 rounded-[2rem] blur-2xl" />
          <div className="relative aspect-[4/5] rounded-[2rem] overflow-hidden border border-[hsl(40,5%,60%)]/30 shadow-xl">
            <img src={profile.imageUrl} alt={profile.name} className="w-full h-full object-cover" loading="lazy" />
          </div>
          <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-none bg-card/95 backdrop-blur-md border border-[hsl(40,5%,60%)]/40 shadow-xl whitespace-nowrap">
            <div className="flex items-center gap-1.5">
              <Award className="w-3 h-3 text-[hsl(40,5%,55%)]" />
              <span className="text-[9px] uppercase tracking-[0.25em] text-foreground font-medium">Fundador</span>
            </div>
          </div>
        </motion.div>

        <div className="space-y-3 px-4">
          <p className="text-[10px] uppercase tracking-[0.3em] text-[hsl(40,5%,55%)]">{profile.name}</p>
          <h3 className="font-display text-xl font-semibold text-foreground">{profile.title}</h3>
          <div className="w-10 h-px bg-[hsl(40,5%,60%)]/50 mx-auto" />
          <blockquote className="text-sm text-muted-foreground leading-relaxed font-light italic">
            {profile.description}
          </blockquote>
          {profile.socials && (
            <div className="flex items-center gap-3 justify-center pt-2">
              {profile.socials.map(({ icon: Icon, url, label }) => (
                <a key={label} href={url} aria-label={label} className="w-9 h-9 rounded-full border border-border/40 flex items-center justify-center">
                  <Icon className="w-4 h-4 text-muted-foreground" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Helper exportado para o uso na seção do fundador
export const founderProfile: TestimonialProfile = {
  name: BRAND_NAME,
  title: "Imobiliária de Luxo",
  description:
    `Vender um imóvel de luxo é entregar um pedaço de história. Há mais de uma década construímos a ${BRAND_NAME} como uma resposta ao mercado de alto padrão de Belo Horizonte e região — com olhar apurado para arquitetura, localização e oportunidade. Nosso compromisso é com a alma de cada negócio.`,
  imageUrl: BRAND_LOGO,
  socials: [
    { icon: Linkedin, url: "https://www.linkedin.com", label: "LinkedIn" },
    { icon: Instagram, url: "https://www.instagram.com", label: "Instagram" },
    { icon: Mail, url: "mailto:contato@mafuz.com.br", label: "E-mail" },
  ],
};

// Stats do fundador para uso opcional na seção
export const founderStats = [
  { icon: Building2, value: "+1.200", label: "Imóveis curados" },
  { icon: Users, value: "+800", label: "Famílias atendidas" },
  { icon: TrendingUp, value: "R$ 2,8 BI", label: "VGV transacionado" },
  { icon: Award, value: "15 anos", label: "De excelência" },
];
