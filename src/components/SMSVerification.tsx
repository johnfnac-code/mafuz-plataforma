import { useState } from "react";
import { motion } from "framer-motion";
import { Phone, ArrowRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";

interface SMSVerificationProps {
  phone: string;
  onVerified: () => void;
  onBack: () => void;
}

const SMSVerification = ({ phone, onVerified, onBack }: SMSVerificationProps) => {
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phoneInput, setPhoneInput] = useState(formatPhoneBR(phone));
  const [otp, setOtp] = useState("");
  const [serverOtp, setServerOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const { toast } = useToast();

  const sendOtp = async () => {
    if (!isValidPhoneBR(phoneInput)) {
      toast({ title: "Telefone inválido", description: PHONE_ERROR_MESSAGE, variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      // Format to E.164
      const formatted = phoneInput.startsWith("+") ? phoneInput : `+55${phoneInput.replace(/\D/g, "")}`;
      const { data, error } = await supabase.functions.invoke("send-sms-otp", {
        body: { phone: formatted, action: "verify" },
      });
      if (error) throw error;
      if (data?.otp) {
        setServerOtp(data.otp);
        setStep("code");
        toast({ title: "Código enviado", description: `SMS enviado para ${formatted}` });
        // Start cooldown
        setResendCooldown(60);
        const interval = setInterval(() => {
          setResendCooldown((prev) => {
            if (prev <= 1) { clearInterval(interval); return 0; }
            return prev - 1;
          });
        }, 1000);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao enviar SMS";
      toast({ title: "Erro", description: msg, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = () => {
    if (otp === serverOtp) {
      toast({ title: "Telefone verificado!", description: "Seu número foi confirmado com sucesso." });
      onVerified();
    } else {
      toast({ title: "Código incorreto", description: "Verifique e tente novamente.", variant: "destructive" });
      setOtp("");
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {step === "phone" && (
        <>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Telefone celular</Label>
            <div className="relative mt-1">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={PHONE_MAX_LENGTH}
                value={phoneInput}
                onChange={(e) => setPhoneInput(formatPhoneBR(e.target.value))}
                className="h-12 rounded-xl pl-10"
                placeholder={PHONE_PLACEHOLDER}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-2">Enviaremos um código SMS para verificar seu número.</p>
          </div>
          <Button onClick={sendOtp} disabled={loading} className="w-full h-12 rounded-xl btn-premium">
            {loading ? "Enviando..." : "Enviar código SMS"}
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
          <button onClick={onBack} className="w-full text-center text-xs text-muted-foreground hover:text-foreground transition-colors">
            Voltar para verificação por e-mail
          </button>
        </>
      )}

      {step === "code" && (
        <>
          <div className="text-center">
            <p className="text-sm text-muted-foreground mb-4">
              Digite o código de 6 dígitos enviado para <span className="text-foreground font-medium">{phoneInput}</span>
            </p>
            <div className="flex justify-center">
              <InputOTP maxLength={6} value={otp} onChange={setOtp}>
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                  <InputOTPSlot index={3} />
                  <InputOTPSlot index={4} />
                  <InputOTPSlot index={5} />
                </InputOTPGroup>
              </InputOTP>
            </div>
          </div>
          <Button onClick={verifyOtp} disabled={otp.length !== 6} className="w-full h-12 rounded-xl btn-premium">
            Verificar código
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
          <div className="flex items-center justify-center gap-2">
            <button
              onClick={sendOtp}
              disabled={resendCooldown > 0 || loading}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              {resendCooldown > 0 ? `Reenviar em ${resendCooldown}s` : "Reenviar código"}
            </button>
          </div>
          <button onClick={() => setStep("phone")} className="w-full text-center text-xs text-muted-foreground hover:text-foreground transition-colors">
            Alterar número
          </button>
        </>
      )}
    </motion.div>
  );
};

export default SMSVerification;
