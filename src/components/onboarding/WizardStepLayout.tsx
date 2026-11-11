import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

interface WizardStepLayoutProps {
  currentStep: number;
  totalSteps: number;
  stepLabels: string[];
  title: string;
  subtitle?: string;
  onBack: () => void;
  onNext: () => void;
  onSubmit?: () => void;
  isLastStep?: boolean;
  loading?: boolean;
  /** Trava o avanço enquanto o passo tem pendência (ex.: verificação em curso). */
  nextDisabled?: boolean;
  children: React.ReactNode;
}

const WizardStepLayout = ({
  currentStep, totalSteps, stepLabels, title, subtitle,
  onBack, onNext, onSubmit, isLastStep, loading, nextDisabled, children,
}: WizardStepLayoutProps) => {
  const progress = ((currentStep + 1) / totalSteps) * 100;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        {/* Progresso */}
        <div className="mb-8">
          {/* Indicadores numerados. Sem emoji de badge: eram 🎯🏠✅ nos três
              primeiros passos e número cru nos demais — inconsistente na mesma
              linha e fora do tom da marca. O check de concluído fica, porque é
              estado, não enfeite. */}
          <div className="flex items-center justify-between mb-4">
            {stepLabels.map((label, i) => {
              const isCompleted = i < currentStep;
              const isCurrent = i === currentStep;
              return (
                <div key={i} className="flex flex-col items-center flex-1">
                  <motion.div
                    animate={isCurrent ? { scale: [1, 1.1, 1] } : {}}
                    transition={{ repeat: isCurrent ? Infinity : 0, duration: 2 }}
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold mb-1.5 transition-all ${
                      isCompleted
                        ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20"
                        : isCurrent
                        ? "bg-primary/20 text-primary border-2 border-primary"
                        : "bg-secondary/50 text-muted-foreground"
                    }`}
                  >
                    {isCompleted ? (
                      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}>
                        <Check className="w-5 h-5" />
                      </motion.div>
                    ) : (
                      <span>{i + 1}</span>
                    )}
                  </motion.div>
                  <span className={`text-[10px] uppercase tracking-wider text-center line-clamp-1 ${isCurrent ? "text-foreground font-semibold" : "text-muted-foreground"}`}>
                    {label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Animated progress bar */}
          <div className="h-1.5 bg-secondary/50 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-primary to-primary/70 rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.5, ease: "easeOut" }}
            />
          </div>

          {/* Só a contagem. A estrelinha com "Bom progresso!" saiu junto com os
              emojis — mesma camada de gamificação, mesmo ruído. */}
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10px] text-muted-foreground">
              {Math.round(progress)}% completo
            </span>
            <span className="text-[10px] text-muted-foreground tabular-nums">
              Passo {currentStep + 1} de {totalSteps}
            </span>
          </div>
        </div>

        {/* Header */}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
          <h2 className="font-display text-2xl font-semibold text-foreground">{title}</h2>
          {subtitle && <p className="text-muted-foreground text-sm mt-1">{subtitle}</p>}
        </motion.div>

        {/* Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.3 }}
          >
            {children}
          </motion.div>
        </AnimatePresence>

        {/* Navigation — sticky para steps longos no mobile (margens negativas compensam o p-4 do container) */}
        <div className="sticky bottom-0 mt-8 -mx-4 px-4 sm:mx-0 sm:px-0 py-3 bg-background/95 backdrop-blur safe-bottom flex items-center justify-between">
          <Button variant="ghost" onClick={onBack} className="rounded-xl">
            <ArrowLeft className="w-4 h-4 mr-2" /> Voltar
          </Button>
          <Button
            onClick={isLastStep ? onSubmit : onNext}
            className="rounded-xl btn-premium"
            disabled={loading || nextDisabled}
          >
            {loading ? "Salvando..." : isLastStep ? "🎉 Finalizar" : "Continuar"}
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default WizardStepLayout;
