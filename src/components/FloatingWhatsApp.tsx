import { motion } from "framer-motion";
import { MessageCircle } from "lucide-react";
import { CONTACT } from "@/lib/contact";
import { linkGabi, msgGeral } from "@/lib/mensagensGabi";

const href = linkGabi(msgGeral());

/** Atalho fixo para a Gabi no WhatsApp. */
const FloatingWhatsApp = () => (
  <motion.a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className="group fixed bottom-5 right-5 z-40 flex h-12 items-center gap-2 bg-ink pl-3.5 pr-3.5 text-paper shadow-[0_12px_32px_-12px_rgba(17,17,16,0.55)] md:bottom-8 md:right-8 md:pr-5"
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: 1.2, duration: 0.5 }}
    aria-label="Falar com a Gabi no WhatsApp"
  >
    <span className="relative flex h-5 w-5 items-center justify-center">
      <MessageCircle className="h-5 w-5" />
      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#25D366] ring-2 ring-ink" />
    </span>
    <span className="hidden font-display text-[11px] uppercase tracking-[0.22em] md:inline">Gabi · WhatsApp</span>
  </motion.a>
);

export default FloatingWhatsApp;
