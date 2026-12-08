import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Mail, Lock, Eye, EyeOff, ArrowRight, ArrowLeft, Loader2, Phone, UserRound } from "lucide-react";
import FocusModeToggle from "@/components/FocusModeToggle";
import { mediaUrl } from "@/lib/media";
import heroPoster from "@/assets/hero-mafuz.jpg";
import { supabase } from "@/integrations/supabase/client";
import { registrarAceites } from "@/lib/consentimento";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { z } from "zod";
import BrandLogo from "@/components/BrandLogo";
import PasswordRequirements from "@/components/PasswordRequirements";
import EntrarWhatsApp from "@/components/EntrarWhatsApp";
import { areaDisponivel } from "@/lib/areaCliente";
import {
  mapAuthError,
  oauthRedirectTo,
  rememberPostLoginDest,
  safeInternalPath,
} from "@/lib/authRedirect";
import {
  isStrongPassword,
  PASSWORD_ERROR_MESSAGE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/passwordPolicy";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";

// Apple Sign In: desligado até provisionamento do Apple Developer Program
// (Services ID + Key + Team ID + .p8). Religar quando configurado no Supabase.
const APPLE_AUTH_ENABLED = false;

const FONTES_VIDEO = [
  import.meta.env.VITE_ROUTER === "hash" ? undefined : "/hero-mafuz.mp4",
  mediaUrl("videos/tour3d-mock.mp4"),
].filter(Boolean) as string[];

const loginSchema = z.object({
  email: z.string().trim().email("E-mail inválido").max(255),
  // O login não aplica a política nova de propósito: contas criadas antes dela
  // têm senha curta e ficariam trancadas fora. A exigência entra no cadastro e
  // na redefinição.
  password: z.string().min(1, "Informe sua senha").max(PASSWORD_MAX_LENGTH),
});

const signupSchema = z.object({
  email: z.string().trim().email("E-mail inválido").max(255),
  password: z
    .string()
    .max(PASSWORD_MAX_LENGTH, `Máximo de ${PASSWORD_MAX_LENGTH} caracteres`)
    .refine(isStrongPassword, PASSWORD_ERROR_MESSAGE),
  full_name: z.string().trim().min(2, "Nome obrigatório").max(100),
  phone: z.string().trim().refine(isValidPhoneBR, PHONE_ERROR_MESSAGE),
});

const rpcSemTipo = (fn: string) =>
  Promise.resolve((supabase as unknown as { rpc: (f: string) => PromiseLike<{ data: unknown; error: unknown }> }).rpc(fn)).catch(() => ({ data: null, error: null }));

const AuthPage = () => {
  const [searchParamsInit] = useSearchParams();
  const [mode, setMode] = useState<"login" | "signup">(searchParamsInit.get("modo") === "signup" ? "signup" : "login");
  // Quem está entrando: cliente (código no WhatsApp) ou equipe (administração ou corretor, com e-mail e senha).
  // O login abre na Equipe: é o caminho de quem usa o painel todos os dias.
  // Cliente só quando pedido (?perfil=cliente) ou quando veio salvar um imóvel.
  const [perfil, setPerfil] = useState<"cliente" | "equipe">(
    searchParamsInit.get("perfil") === "cliente" || searchParamsInit.get("salvar") ? "cliente" : "equipe",
  );
  const [email, setEmail] = useState((searchParamsInit.get("email") || "").trim().toLowerCase());
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [aceite, setAceite] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();

  // Post-login destination: ?redirect=/anunciar (same-origin path only) or dashboard.
  const postLoginDest = safeInternalPath(searchParams.get("redirect")) || "/painel";

  // If already logged in, jump straight to the destination
  useEffect(() => {
    if (!authLoading && user) navigate(postLoginDest, { replace: true });
  }, [authLoading, user, navigate, postLoginDest]);

  /**
   * O provedor volta SEMPRE em /auth/callback — URL fixa, uma única entrada a
   * liberar na allowlist do Supabase. O destino (`?redirect=/anunciar`, por
   * exemplo) fica no sessionStorage porque, embutido no redirect, cada variação
   * precisaria estar liberada no painel; a que não estivesse fazia o GoTrue
   * devolver o usuário no Site URL, deslogado e sem aviso.
   */
  const signInWithProvider = async (
    provider: "google" | "apple",
    label: string,
    queryParams?: Record<string, string>,
  ) => {
    setLoading(true);
    rememberPostLoginDest(postLoginDest);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: oauthRedirectTo(), queryParams },
    });
    if (error) {
      rememberPostLoginDest(null);
      toast({
        title: `Erro ao entrar com ${label}`,
        description: mapAuthError(String((error as { message?: string })?.message || error)),
        variant: "destructive",
      });
      setLoading(false);
    }
  };

  // `prompt=select_account`: sem isto o Google reusa silenciosamente a última
  // conta da máquina — ruim em computador compartilhado, e atrapalha justamente
  // quem está testando o fluxo com mais de uma conta.
  const handleGoogleSignIn = () =>
    signInWithProvider("google", "Google", { prompt: "select_account" });

  const handleAppleSignIn = () => signInWithProvider("apple", "Apple");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setLoading(true);

    try {
      if (mode === "signup") {
        if (!aceite) {
          setErrors({ aceite: "Para criar a conta, aceite os Termos de Uso e a Política de Privacidade." });
          setLoading(false);
          return;
        }
        const parsed = signupSchema.parse({ email, password, full_name: fullName, phone });
        const { data, error } = await supabase.auth.signUp({
          email: parsed.email,
          password: parsed.password,
        });
        if (error) throw error;
        if (data.user && !data.session) {
          throw new Error("O cadastro não iniciou uma sessão. Desative a confirmação de e-mail no Supabase para permitir acesso imediato.");
        } else if (data.user && data.session) {
          // Auto-confirmed, create profile
          await supabase.from("profiles").insert({
            user_id: data.user.id,
            full_name: parsed.full_name,
            phone: parsed.phone,
            email: parsed.email,
            city: "Belo Horizonte",
            lgpd_consent: true,
            lgpd_consent_at: new Date().toISOString(),
          });
          // Prova do aceite (versão + hash do texto). Se falhar, o aviso de aceite
          // aparece no primeiro acesso ao painel; o cadastro não se perde.
          await registrarAceites("cadastro").catch(() => undefined);
          const { data: papel } = await rpcSemTipo("mafuz_reivindicar_pre_cadastro");
          if (searchParams.get("redirect")) navigate(postLoginDest);
          else if (papel) {
            toast({ title: "Acesso liberado", description: "Seu acesso à equipe MAFUZ já estava cadastrado." });
            navigate("/painel", { replace: true });
          } else navigate("/acesso-corretor");
        }
      } else {
        const parsed = loginSchema.parse({ email, password });
        const { data: sessao, error } = await supabase.auth.signInWithPassword({
          email: parsed.email,
          password: parsed.password,
        });
        if (error) throw error;
        let aviso = "Acesso liberado. Redirecionando...";
        if (sessao.user) {
          // Sem escolher "Administração" ou "Corretor": o painel abre no perfil que a conta tem.
          await rpcSemTipo("mafuz_reivindicar_pre_cadastro");
          const { data: papeis } = await supabase.from("user_roles").select("role").eq("user_id", sessao.user.id);
          const lista = ((papeis || []) as { role: string }[]).map((r) => r.role);
          const ativo = lista.includes("agency") ? "agency" : lista.includes("super_admin") ? "super_admin" : lista.includes("broker") ? "broker" : null;
          try {
            if (ativo) localStorage.setItem("ws_active_role", ativo);
          } catch {
            /* navegação privada */
          }
          if (!ativo) aviso = "Sua conta ainda não tem acesso à equipe. Complete o pedido em seguida.";
        }
        toast({ title: "Bem-vindo de volta", description: aviso });
        navigate(postLoginDest, { replace: true });
      }
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        const fieldErrors: Record<string, string> = {};
        err.errors.forEach((e) => { fieldErrors[e.path[0] as string] = e.message; });
        setErrors(fieldErrors);
      } else {
        const msg = err?.message || "";
        const isDuplicate = msg.includes("User already registered") || msg.includes("already been registered");
        if (isDuplicate && mode === "signup") {
          setErrors({ email: "Este e-mail já está cadastrado." });
          toast({
            title: "E-mail já cadastrado",
            description: "Deseja recuperar sua senha?",
            action: (
              <Button variant="outline" size="sm" onClick={() => {
                setMode("login");
                setErrors({});
                supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
                  .then(() => toast({ title: "E-mail enviado", description: "Verifique sua caixa de entrada para redefinir a senha." }));
              }}>
                Recuperar senha
              </Button>
            ),
          });
        } else {
          toast({
            title: mode === "login" ? "Não foi possível entrar" : "Não foi possível criar a conta",
            description: mapAuthError(msg),
            variant: "destructive",
          });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const esqueciSenha = async () => {
    if (!email) {
      setErrors({ email: "Digite seu e-mail para receber o link de redefinição." });
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    setLoading(false);
    if (error) toast({ title: "Não foi possível enviar", description: mapAuthError(error.message), variant: "destructive" });
    else toast({ title: "E-mail enviado", description: "Abra o link que enviamos para criar uma nova senha." });
  };

  const trocarModo = (m: "login" | "signup") => {
    setMode(m);
    setErrors({});
  };

  const campo =
    "h-12 w-full border-0 border-b border-border bg-transparent px-0 pl-7 text-[15px] rounded-none focus-visible:ring-0 focus-visible:border-foreground transition-colors";

  return (
    <div className="grid min-h-[100svh] bg-background lg:grid-cols-[1.05fr_1fr]">
      {/* Lado do filme (computador) */}
      <aside className="relative hidden overflow-hidden bg-ink text-white lg:block">
        <video className="absolute inset-0 h-full w-full object-cover opacity-80" poster={heroPoster} autoPlay muted loop playsInline aria-hidden>
          {FONTES_VIDEO.map((src) => (
            <source key={src} src={src} type="video/mp4" />
          ))}
        </video>
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,9,0.55)_0%,rgba(10,10,9,0.15)_45%,rgba(10,10,9,0.8)_100%)]" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <a href="/" aria-label="Mafuz, página inicial" className="w-fit">
            <BrandLogo layout="stacked" variant="light" className="h-[64px] w-28" />
          </a>
          <div>
            <p className="font-display text-[11px] uppercase tracking-[0.32em] text-white/60">{perfil === "cliente" ? "Área do cliente" : "Área da equipe"}</p>
            <p className="mt-4 max-w-md font-display text-4xl font-extralight uppercase leading-[1.08] tracking-[0.06em]">
              Nós interpretamos desejos.
            </p>
          </div>
        </div>
      </aside>

      {/* Formulário */}
      <main className="relative flex min-h-[100svh] flex-col px-6 py-8 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate("/")}
            className="inline-flex items-center gap-2 font-display text-[11px] uppercase tracking-[0.22em] text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar ao site
          </button>
          <FocusModeToggle iconOnly className="text-muted-foreground hover:text-foreground" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mx-auto my-auto w-full max-w-[420px] py-10"
        >
          <a href="/" className="mb-10 flex justify-center lg:hidden" aria-label="Mafuz, página inicial">
            <BrandLogo layout="stacked" className="h-[64px] w-28" />
          </a>

          {/* Cliente | Equipe */}
          <div className="grid grid-cols-2 gap-px border border-border bg-border" role="radiogroup" aria-label="Como você quer entrar">
            {([["cliente", "Sou cliente"], ["equipe", "Equipe MAFUZ"]] as const).map(([k, r]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={perfil === k}
                onClick={() => setPerfil(k)}
                className={`h-12 font-display text-[11px] uppercase tracking-[0.24em] transition-colors ${
                  perfil === k ? "bg-foreground text-background" : "bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {perfil === "cliente" ? (
            <div className="mt-10">
              <h1 className="font-display text-3xl font-extralight uppercase tracking-[0.06em]">Sua MAFUZ.</h1>
              <div className="mt-4">
                {areaDisponivel() ? (
                  <EntrarWhatsApp
                    salvar={searchParams.get("salvar")}
                    onEntrou={() => navigate("/minha-area", { replace: true })}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">A área do cliente está indisponível no momento.</p>
                )}
              </div>
            </div>
          ) : (
            <>
          {/* O perfil (administração ou corretor) é detectado sozinho no login. */}
          {/* Entrar | Criar conta */}
          <div className="relative mt-8 grid grid-cols-2 border-b border-border" role="tablist">
            {(["login", "signup"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => trocarModo(m)}
                className={`h-12 font-display text-[11px] uppercase tracking-[0.26em] transition-colors ${
                  mode === m ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
            <motion.span
              className="absolute -bottom-px h-px w-1/2 bg-foreground"
              animate={{ x: mode === "login" ? "0%" : "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
            />
          </div>

          <h1 className="mt-10 font-display text-3xl font-extralight uppercase tracking-[0.06em]">
            {mode === "login" ? "Bem-vindo de volta." : searchParams.get("email") ? "Crie sua senha." : searchParams.get("redirect") ? "Crie sua conta." : "Solicite seu acesso."}
          </h1>
          {searchParams.get("motivo") === "anuncio" && (
            <p role="status" className="mt-4 border-l-2 border-foreground pl-4 text-sm leading-relaxed text-muted-foreground">
              Seu anúncio está pronto e guardado neste navegador. {mode === "login" ? "Entre" : "Crie sua conta (ou entre, se já tiver)"} e ele é enviado na hora, com as fotos.
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-8 space-y-6" noValidate>
            <AnimatePresence initial={false}>
              {mode === "signup" && (
                <motion.div
                  key="signup-fields"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-6 overflow-hidden"
                >
                  <div>
                    <Label htmlFor="full_name" className="font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Nome completo</Label>
                    <div className="relative">
                      <UserRound className="absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                      <Input id="full_name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={campo} placeholder="Seu nome" />
                    </div>
                    {errors.full_name && <p className="mt-1.5 text-xs text-destructive">{errors.full_name}</p>}
                  </div>
                  <div>
                    <Label htmlFor="phone" className="font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">WhatsApp</Label>
                    <div className="relative">
                      <Phone className="absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                      <Input
                        id="phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        maxLength={PHONE_MAX_LENGTH}
                        value={phone}
                        onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                        className={campo}
                        placeholder={PHONE_PLACEHOLDER}
                      />
                    </div>
                    {errors.phone && <p className="mt-1.5 text-xs text-destructive">{errors.phone}</p>}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <Label htmlFor="email" className="font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">E-mail</Label>
              <div className="relative">
                <Mail className="absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={campo} placeholder="voce@mafuz.com.br" />
              </div>
              {errors.email && <p className="mt-1.5 text-xs text-destructive">{errors.email}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Senha</Label>
                {mode === "login" && (
                  <button type="button" onClick={esqueciSenha} className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                    Esqueci minha senha
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={PASSWORD_MAX_LENGTH}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  className={`${campo} pr-9`}
                  placeholder={mode === "signup" ? `Mínimo ${PASSWORD_MIN_LENGTH} caracteres` : "Sua senha"}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Esconder senha" : "Mostrar senha"}
                  className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode === "signup" && <PasswordRequirements password={password} />}
              {errors.password && <p className="mt-1.5 text-xs text-destructive">{errors.password}</p>}
            </div>

            {mode === "signup" && (
              <div>
                <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
                  <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 h-4 w-4 accent-foreground" />
                  <span>
                    Li e aceito os <a href="/institucional/termos" target="_blank" rel="noopener" className="text-foreground underline underline-offset-4">Termos de Uso</a> e a{" "}
                    <a href="/institucional/privacidade" target="_blank" rel="noopener" className="text-foreground underline underline-offset-4">Política de Privacidade</a>.
                  </span>
                </label>
                {errors.aceite && <p className="mt-1.5 text-xs text-destructive">{errors.aceite}</p>}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="group flex h-14 w-full items-center justify-center gap-3 bg-foreground font-display text-[11px] uppercase tracking-[0.26em] text-background transition-colors hover:bg-graphite disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "login" ? "Entrar" : "Criar conta"}
              {!loading && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
            </button>
          </form>

          <div className="my-8 flex items-center gap-4">
            <div className="h-px flex-1 bg-border" />
            <span className="font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground">ou</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="flex h-12 w-full items-center justify-center gap-3 border border-border text-sm transition-colors hover:border-foreground/60"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden>
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            Continuar com Google
          </button>
          {APPLE_AUTH_ENABLED && (
            <button type="button" onClick={handleAppleSignIn} disabled={loading} className="mt-3 flex h-12 w-full items-center justify-center border border-border text-sm">
              Continuar com Apple
            </button>
          )}

          <p className="mt-10 text-center text-xs leading-relaxed text-muted-foreground">
            {mode === "login" ? (
              <>
                Ainda não tem acesso?{" "}
                <button type="button" onClick={() => trocarModo("signup")} className="text-foreground underline-offset-4 hover:underline">
                  Criar conta
                </button>
              </>
            ) : (
              searchParams.get("redirect") ? (
              <>Já tem conta?{" "}<button type="button" onClick={() => trocarModo("login")} className="text-foreground underline-offset-4 hover:underline">Entrar</button></>
            ) : (
              <>Se a administração já cadastrou o seu e-mail, o acesso entra na hora. Caso contrário, o pedido vai para a aprovação.</>
            )
            )}
          </p>
            </>
          )}
        </motion.div>
      </main>
    </div>
  );
};

export default AuthPage;
