import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Lock, Eye, EyeOff, ArrowRight, CheckCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

import BrandLogo from "@/components/BrandLogo";
import PasswordRequirements from "@/components/PasswordRequirements";
import {
  isStrongPassword,
  PASSWORD_ERROR_MESSAGE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/passwordPolicy";

const ResetPasswordPage = () => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    // Listen for PASSWORD_RECOVERY event
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setIsRecovery(true);
      }
    });

    // Check URL hash for recovery type
    const hash = window.location.hash;
    if (hash.includes("type=recovery")) {
      setIsRecovery(true);
    }

    return () => subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStrongPassword(password)) {
      toast({ title: "Senha fraca", description: PASSWORD_ERROR_MESSAGE, variant: "destructive" });
      return;
    }
    if (password !== confirmPassword) {
      toast({ title: "Erro", description: "As senhas não coincidem.", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setSuccess(true);
      setTimeout(() => navigate("/painel"), 2000);
    } catch (err: any) {
      toast({ title: "Erro", description: err.message || "Não foi possível atualizar a senha.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (!isRecovery && !success) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md text-center">
          <h1 className="font-display text-2xl font-semibold text-foreground mb-4">Link inválido</h1>
          <p className="text-muted-foreground mb-6">Este link de redefinição expirou ou é inválido.</p>
          <Button onClick={() => navigate("/login")} className="btn-premium rounded-xl">Voltar ao login</Button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <div className="text-center mb-10">
          <a href="/" className="inline-flex items-center gap-3 mb-4">
            <BrandLogo layout="stacked" className="h-[64px] w-28" />
          </a>
        </div>

        {success ? (
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="text-center">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h2 className="font-display text-xl font-semibold text-foreground mb-2">Senha atualizada!</h2>
            <p className="text-muted-foreground">Redirecionando para o painel...</p>
          </motion.div>
        ) : (
          <>
            <h1 className="font-display text-2xl font-semibold text-foreground text-center mb-2">Nova senha</h1>
            <p className="text-muted-foreground text-sm text-center mb-8">Defina sua nova senha abaixo.</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Nova senha</Label>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    maxLength={PASSWORD_MAX_LENGTH}
                    autoComplete="new-password"
                    className="h-12 rounded-xl pl-10 pr-10"
                    placeholder={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres`}
                  />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordRequirements password={password} />
              </div>

              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Confirmar senha</Label>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    maxLength={PASSWORD_MAX_LENGTH}
                    autoComplete="new-password"
                    className="h-12 rounded-xl pl-10"
                    placeholder="Repita a senha"
                  />
                </div>
                {confirmPassword && confirmPassword !== password && (
                  <p className="text-destructive text-xs mt-1">As senhas não coincidem.</p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full h-12 rounded-xl btn-premium"
                disabled={loading || !isStrongPassword(password) || password !== confirmPassword}
              >
                {loading ? "Atualizando..." : "Definir nova senha"}
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </form>
          </>
        )}
      </motion.div>
    </div>
  );
};

export default ResetPasswordPage;
