import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Home, Sparkles } from "lucide-react";

interface FirstAccessGateProps {
  onComplete: (profile: string, interest: string, propertyType?: string) => void;
}

interface StepOption {
  value: string;
  label: string;
  icon: string;
  desc: string;
}

interface OnboardingStep {
  id: "profile" | "interest" | "propertyType";
  question: string;
  subtitle: string;
  options: StepOption[];
}

const steps: OnboardingStep[] = [
  {
    id: "profile",
    question: "Você é:",
    subtitle: "Conte-nos quem é você para personalizarmos sua experiência",
    options: [
      { value: "buyer", label: "Comprador interessado", icon: "🔎", desc: "Buscando o imóvel certo" },
      { value: "owner", label: "Proprietário", icon: "🏡", desc: "Quero anunciar meu imóvel" },
      { value: "tenant", label: "Locatário", icon: "🔑", desc: "Buscando para alugar" },
      { value: "broker", label: "Corretor", icon: "💼", desc: "Profissional do setor" },
    ],
  },
  {
    id: "interest",
    question: "O que melhor define seu momento?",
    subtitle: "Vamos ajustar a curadoria",
    options: [
      { value: "comprar", label: "Quero comprar", icon: "💎", desc: "Investir em patrimônio" },
      { value: "alugar", label: "Quero alugar", icon: "📅", desc: "Flexibilidade e praticidade" },
      { value: "vender", label: "Quero vender", icon: "📈", desc: "Anunciar com curadoria" },
      { value: "explorar", label: "Só explorando", icon: "🗺️", desc: "Conhecendo o mercado" },
    ],
  },
  {
    id: "propertyType",
    question: "Você está em busca de:",
    subtitle: "Qual tipo combina mais com você?",
    options: [
      { value: "casa_condominio", label: "Casa em Condomínio", icon: "🏘️", desc: "Privacidade e segurança" },
      { value: "apartamento", label: "Apartamento", icon: "🏢", desc: "Praticidade urbana" },
      { value: "comercial", label: "Comercial", icon: "🏬", desc: "Sala, loja, escritório" },
      { value: "lancamento", label: "Lançamento", icon: "✨", desc: "Empreendimentos novos" },
    ],
  },
];

const FirstAccessGate = ({ onComplete }: FirstAccessGateProps) => {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const current = steps[step];
  const isLast = step === steps.length - 1;

  const handleSelect = (value: string) => {
    const next = { ...answers, [current.id]: value };
    setAnswers(next);

    if (isLast) {
      localStorage.setItem("ws-first-access", "done");
      localStorage.setItem("ws-user-profile", next.profile || "");
      localStorage.setItem("ws-user-interest", next.interest || "");
      localStorage.setItem("ws-user-property-type", next.propertyType || "");
      setTimeout(() => onComplete(next.profile, next.interest, next.propertyType), 350);
    } else {
      // Brokers: still ask all 3 — they may want to know inventory by type
      setTimeout(() => setStep((s) => s + 1), 280);
    }
  };

  const skip = () => {
    localStorage.setItem("ws-first-access", "done");
    onComplete("", "", "");
  };

  return (
    <div className="fixed inset-0 z-[60] bg-background/98 backdrop-blur-2xl overflow-y-auto">
      <div className="min-h-screen flex flex-col items-center justify-center px-6 py-12">
        {/* Top bar */}
        <div className="fixed top-0 left-0 right-0 z-10 flex items-center justify-between px-6 py-4 bg-background/80 backdrop-blur-xl border-b border-border/20">
          <button
            onClick={skip}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Ir para o site</span>
          </button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {step + 1} / {steps.length}
          </span>
          <button
            onClick={skip}
            className="p-3 -m-2 text-muted-foreground hover:text-foreground transition-colors text-sm"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Progress */}
        <div className="w-full max-w-md mb-10 mt-16">
          <div className="h-1 bg-muted/30 rounded-full overflow-hidden">
            <motion.div
              className="h-full rounded-full"
              style={{
                background: "linear-gradient(90deg, hsl(var(--primary)), hsl(var(--primary) / 0.6))",
              }}
              animate={{ width: `${((step + 1) / steps.length) * 100}%` }}
              transition={{ duration: 0.4, ease: "easeOut" }}
            />
          </div>
        </div>

        {/* Question */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -40 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="w-full max-w-xl text-center"
          >
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-none bg-primary/5 border border-primary/15 mb-6"
            >
              <Sparkles className="w-3 h-3 text-primary" />
              <span className="text-xs text-primary font-medium tracking-wide">
                Bem-vindo · Etapa {step + 1}
              </span>
            </motion.div>

            <h2 className="font-display text-3xl md:text-4xl text-foreground mb-3">
              {current.question}
            </h2>
            <p className="text-muted-foreground text-sm mb-10">{current.subtitle}</p>

            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
              {current.options.map((opt, idx) => (
                <motion.button
                  key={opt.value}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 + idx * 0.05 }}
                  whileHover={{ scale: 1.03, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => handleSelect(opt.value)}
                  className={`p-5 rounded-2xl border-2 transition-all text-left group ${
                    answers[current.id] === opt.value
                      ? "border-primary bg-primary/5 shadow-[0_0_20px_hsla(var(--primary)/0.15)]"
                      : "border-border/20 hover:border-primary/30 bg-card/20 hover:bg-card/40"
                  }`}
                >
                  <span className="text-2xl block mb-2">{opt.icon}</span>
                  <span className="font-medium text-foreground block">{opt.label}</span>
                  <span className="text-xs text-muted-foreground mt-1 block">{opt.desc}</span>
                </motion.button>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Back */}
        {step > 0 && (
          <button
            onClick={() => setStep((s) => s - 1)}
            className="mt-8 flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Voltar
          </button>
        )}

        {/* Login link */}
        <div className="text-center mt-8">
          <button
            onClick={() => {
              localStorage.setItem("ws-first-access", "done");
              window.location.href = "/login";
            }}
            className="text-sm text-muted-foreground hover:text-primary transition-colors underline underline-offset-4"
          >
            Já tenho uma conta
          </button>
        </div>
      </div>
    </div>
  );
};

export default FirstAccessGate;
