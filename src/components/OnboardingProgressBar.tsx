import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Sparkles, Check } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import { trackConversion } from "@/lib/analytics";

interface Step {
  key: string;
  label: string;
  done: boolean;
  cta: string;
  action: () => void;
}

const DISMISS_KEY = "ws_onboarding_progress_dismissed";
const COMPLETE_KEY = "ws_onboarding_complete_celebrated";

/** Subtle golden confetti — pure DOM, no dependency. */
function fireConfetti() {
  const root = document.createElement("div");
  root.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden";
  document.body.appendChild(root);
  const colors = ["#d4b25c", "#e8c97a", "#f5e3b3", "#b8923a"];
  const N = 60;
  for (let i = 0; i < N; i++) {
    const p = document.createElement("span");
    const size = 4 + Math.random() * 6;
    const left = 50 + (Math.random() - 0.5) * 30;
    const dx = (Math.random() - 0.5) * 600;
    const dy = -300 - Math.random() * 220;
    const rot = Math.random() * 720;
    p.style.cssText = `
      position:absolute;left:${left}%;top:55%;width:${size}px;height:${size * 0.4}px;
      background:${colors[i % colors.length]};border-radius:1px;opacity:.95;
      transform:translate(0,0) rotate(0deg);
      transition:transform 1400ms cubic-bezier(.2,.7,.2,1),opacity 1400ms ease-out;
    `;
    root.appendChild(p);
    requestAnimationFrame(() => {
      p.style.transform = `translate(${dx}px,${dy}px) rotate(${rot}deg)`;
      p.style.opacity = "0";
    });
  }
  setTimeout(() => root.remove(), 1700);
}

export default function OnboardingProgressBar() {
  const { user, profile, roles } = useAuth();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState<boolean>(
    typeof window !== "undefined" && !!localStorage.getItem(DISMISS_KEY)
  );
  const [hasPropertyOrCRECI, setHasFlags] = useState({
    property: false,
    creci: false,
    specialty: false,
    photo: false,
  });
  const [celebrated, setCelebrated] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      const photo = !!profile && !!(profile as any).avatar_url;
      const [{ count: propCount }, { data: brokerProfile }] = await Promise.all([
        supabase
          .from("properties")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id),
        supabase
          .from("broker_profiles")
          .select("creci, specialty")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);
      if (!active) return;
      setHasFlags({
        property: (propCount || 0) > 0,
        creci: !!brokerProfile?.creci,
        specialty: !!brokerProfile?.specialty,
        photo,
      });
    })();
    return () => {
      active = false;
    };
  }, [user, profile]);

  const isBroker = roles.includes("broker" as any);
  const isSeller = roles.includes("seller_private" as any);
  const isAgency = roles.includes("agency" as any);

  const steps: Step[] = useMemo(() => {
    const s: Step[] = [];
    s.push({
      key: "photo",
      label: "Foto de perfil",
      done: hasPropertyOrCRECI.photo,
      cta: "Adicionar",
      action: () => navigate("/painel?tab=settings"),
    });
    if (isBroker) {
      s.push({
        key: "creci",
        label: "CRECI",
        done: hasPropertyOrCRECI.creci,
        cta: "Informar",
        action: () => navigate("/acesso-corretor"),
      });
      s.push({
        key: "specialty",
        label: "Especialidade",
        done: hasPropertyOrCRECI.specialty,
        cta: "Definir",
        action: () => navigate("/acesso-corretor"),
      });
    }
    if (isSeller || isAgency || isBroker) {
      s.push({
        key: "property",
        label: "Primeiro imóvel",
        done: hasPropertyOrCRECI.property,
        cta: "Cadastrar",
        action: () => navigate("/listar-imovel"),
      });
    }
    return s;
  }, [hasPropertyOrCRECI, isBroker, isSeller, isAgency, navigate]);

  const total = steps.length;
  const doneCount = steps.filter((s) => s.done).length;
  const remaining = total - doneCount;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  // Celebrate on first completion
  useEffect(() => {
    if (!user || total === 0) return;
    if (remaining === 0 && !celebrated && !localStorage.getItem(COMPLETE_KEY)) {
      setCelebrated(true);
      localStorage.setItem(COMPLETE_KEY, "1");
      fireConfetti();
      trackConversion({ event_type: "onboarding_completed" });
    }
  }, [remaining, total, celebrated, user]);

  if (!user || dismissed || total === 0) return null;

  // After 100% done, show a discreet "MFI seal unlocked" pill briefly, then nothing.
  if (remaining === 0) {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          transition={{ duration: 0.5 }}
          className="fixed top-[64px] inset-x-0 z-[40] flex justify-center pointer-events-none"
        >
          <div className="mt-3 pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-none border border-[hsl(40,5%,52%)]/40 bg-[hsl(40,5%,95%)]/90 backdrop-blur shadow-md">
            <Sparkles className="w-3.5 h-3.5 text-[hsl(40,5%,42%)]" />
            <span className="text-[11px] tracking-wide text-[hsl(20,14%,16%)] font-medium">
              Cadastro completo
            </span>
            <button
              onClick={() => setDismissed(true)}
              className="ml-1 text-[hsl(20,14%,40%)] hover:text-[hsl(20,14%,10%)]"
              aria-label="Fechar"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <motion.div
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="fixed top-[64px] inset-x-0 z-[40]"
      role="region"
      aria-label="Progresso do perfil"
    >
      {/* Premium golden bar */}
      <div className="relative h-[3px] bg-[hsl(40,5%,90%)]/70 backdrop-blur">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.7, ease: "easeOut" }}
          className="absolute inset-y-0 left-0"
          style={{
            background:
              "linear-gradient(90deg, hsl(40 5% 55%), hsl(40 5% 65%), hsl(40 5% 55%))",
            boxShadow: "0 0 10px hsl(40 5% 55% / 0.5)",
          }}
        />
      </div>
      {/* Premium context strip — taller, more legible */}
      <div className="bg-card/95 backdrop-blur-xl border-b border-border/40 supports-[backdrop-filter]:bg-card/75 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.18)]">
        <div className="max-w-7xl mx-auto px-5 h-12 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-[12px] tracking-wide text-foreground hidden sm:inline">
              Complete seu perfil
            </span>
            <span className="text-[11px] tabular-nums text-muted-foreground font-medium px-2 py-0.5 rounded-none border border-border/50 bg-secondary/30">
              {doneCount}/{total}
            </span>
            <div className="hidden md:flex items-center gap-1.5 ml-1">
              {steps.map((s) => (
                <button
                  key={s.key}
                  onClick={s.action}
                  className={`group inline-flex items-center gap-1 px-2 py-0.5 rounded-none text-[10px] transition-all ${
                    s.done
                      ? "bg-[hsl(40,5%,92%)] text-[hsl(20,14%,20%)] border border-[hsl(40,5%,75%)]/60"
                      : "bg-secondary/60 text-muted-foreground hover:text-foreground border border-border/50 hover:border-[hsl(40,5%,60%)]/60"
                  }`}
                  title={s.done ? `${s.label} concluído` : `${s.cta} ${s.label}`}
                >
                  {s.done ? <Check className="w-2.5 h-2.5" /> : null}
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {(() => {
              const next = steps.find((s) => !s.done);
              if (!next) return null;
              return (
                <button
                  onClick={next.action}
                  className="text-[11px] px-2.5 py-1 rounded-none bg-foreground text-background hover:opacity-90 transition-opacity"
                >
                  {next.cta}: {next.label}
                </button>
              );
            })()}
            <button
              onClick={() => {
                localStorage.setItem(DISMISS_KEY, "1");
                setDismissed(true);
              }}
              className="p-1 rounded-md hover:bg-secondary/60 text-muted-foreground hover:text-foreground"
              aria-label="Dispensar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}