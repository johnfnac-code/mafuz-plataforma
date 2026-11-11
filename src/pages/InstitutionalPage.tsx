import SiteFooter from "@/components/SiteFooter";
import { useParams, Link, Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import Navbar from "@/components/Navbar";
import BrandLogo from "@/components/BrandLogo";
import { CONTACT } from "@/lib/contact";
import { INSTITUTIONAL_DOCS, type InstitutionalDocId } from "@/data/institutional";

const InstitutionalPage = () => {
  const { tipo } = useParams<{ tipo: string }>();

  if (!tipo || !(tipo in INSTITUTIONAL_DOCS)) {
    return <Navigate to="/" replace />;
  }

  const data = INSTITUTIONAL_DOCS[tipo as InstitutionalDocId];
  const Icon = data.icon;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="container max-w-3xl px-6 lg:px-12 pt-32 pb-20">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-primary transition-colors mb-10"
        >
          <ArrowLeft className="w-3 h-3" /> Voltar ao início
        </Link>

        <motion.header
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-14"
        >
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full border border-border/60 bg-card/40 backdrop-blur-sm mb-6">
            <Icon className="w-5 h-5 text-primary" />
          </div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold text-foreground tracking-tight">
            {data.title}
          </h1>
          <p className="mt-4 text-sm text-muted-foreground tracking-wide">{data.subtitle}</p>
          <div className="flex items-center justify-center gap-3 mt-6">
            <div className="h-px w-16 bg-gradient-to-r from-transparent via-muted-foreground/30 to-muted-foreground/50" />
            <div className="w-1 h-1 rotate-45 bg-primary/60" />
            <div className="h-px w-16 bg-gradient-to-l from-transparent via-muted-foreground/30 to-muted-foreground/50" />
          </div>
        </motion.header>

        <motion.article
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="space-y-10"
        >
          {data.sections.map((s, i) => (
            <section key={i} className="space-y-3">
              <h2 className="font-display text-xl md:text-2xl font-medium text-foreground">{s.h}</h2>
              <p className="text-[15px] leading-relaxed text-muted-foreground/95 font-light">{s.p}</p>
            </section>
          ))}
        </motion.article>


      </main>
      <SiteFooter />
    </div>
  );
};

export default InstitutionalPage;
