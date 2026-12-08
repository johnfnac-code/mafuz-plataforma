import { useState, useEffect, useRef, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "@/contexts/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import {
  User, Camera, Save, Shield, Bell, Plus, ChevronRight, CreditCard,
  Loader2, ExternalLink, Upload, Sparkles, Check, Copy, Trash2, ImageIcon,
  Heart, Building2, Briefcase, ShieldCheck, Globe, X, Palette
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { useNavigate } from "react-router-dom";
import { compressImage } from "@/lib/imageCompression";
import AvatarCropper from "@/components/AvatarCropper";
import TeamAccessManager from "./TeamAccessManager";
import BrokerProfileEdit from "./BrokerProfileEdit";
import LinkedAccounts from "./LinkedAccounts";
import CriarSenhaPropria from "@/components/auth/CriarSenhaPropria";
import BrokerProfilePublish from "./BrokerProfilePublish";
import AgencyProfileEdit from "./AgencyProfileEdit";
import AgencyAdminsManager from "./AgencyAdminsManager";
import { BRAND_NAME, BRAND } from "@/lib/brand";
import CitySelect from "@/components/CitySelect";
import FocusModeToggle from "@/components/FocusModeToggle";
import { isPlaceholderCity } from "@/lib/cities";
import { writeWithOptionalColumns, dbErrorMessage } from "@/lib/dbError";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";

// city_uf ainda não existe no types.ts gerado (UTF-16, não se edita à mão).
const db = supabase as unknown as SupabaseClient;

// Curated gradient palette for generated initial-avatars (light luxury)
const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, hsl(220 12% 18%), hsl(220 15% 38%))",
  "linear-gradient(135deg, hsl(40 5% 92%), hsl(40 5% 72%))",
  "linear-gradient(135deg, hsl(15 25% 88%), hsl(15 30% 60%))",
  "linear-gradient(135deg, hsl(200 18% 90%), hsl(210 22% 55%))",
  "linear-gradient(135deg, hsl(150 12% 88%), hsl(160 18% 50%))",
  "linear-gradient(135deg, hsl(280 15% 90%), hsl(280 20% 60%))",
];

const getInitials = (name: string) => {
  if (!name?.trim()) return BRAND.initialsFallback;
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[parts.length - 1]?.[0] || "")).toUpperCase().slice(0, 2);
};

/** Uma seção da conta: rótulo à esquerda, conteúdo à direita. Fora do componente
    para não remontar os campos a cada tecla. */
const Linha = ({ titulo, children, nota }: { titulo: string; nota?: string; children: React.ReactNode }) => (
  <section className="grid gap-5 border-b border-border px-5 py-8 md:grid-cols-[180px_minmax(0,1fr)] md:gap-10 md:px-10">
    <div>
      <h3 className="font-display text-[11px] uppercase tracking-[0.28em]">{titulo}</h3>
      {nota && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{nota}</p>}
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);


const DashboardSettings = () => {
  const { user, profile, roles, refreshProfile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);
  const [gradientIdx, setGradientIdx] = useState(0);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);



  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    // Sem default: a cidade agora vem do catálogo do IBGE e não se presume BH
    // para quem nunca informou — presumir é como "Outra" virou dado.
    city: "",
    city_uf: "",
    avatar_url: "",
  });
  const [notifications, setNotifications] = useState({
    email_visits: true,
    email_proposals: true,
    email_updates: false,
  });

  useEffect(() => {
    if (profile) {
      // "Outra" era o que o select de 3 opções gravava; reabrir mostrando isso
      // como cidade só perpetua o dado inútil — melhor pedir a cidade real.
      const cidadeGravada = profile.city || "";
      setForm({
        full_name: profile.full_name || "",
        phone: profile.phone || "",
        email: profile.email || "",
        city: isPlaceholderCity(cidadeGravada) ? "" : cidadeGravada,
        city_uf: (profile as { city_uf?: string | null }).city_uf || "",
        avatar_url: (profile as any).avatar_url || "",
      });
    }
  }, [profile]);

  const completion = useMemo(() => {
    const fields = [form.full_name, form.phone, form.email, form.city, form.avatar_url];
    const filled = fields.filter(Boolean).length;
    return Math.round((filled / fields.length) * 100);
  }, [form]);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      // `db` (destipado): city_uf é coluna nova e o types.ts gerado, que é
      // UTF-16 e não se edita à mão, ainda não a conhece. E se a migration
      // também não rodou no banco, salva sem a UF em vez de recusar o perfil
      // inteiro — nome e telefone não podem depender dela.
      const { error } = await writeWithOptionalColumns(
        payload => db.from("profiles").update(payload).eq("user_id", user.id),
        {
          full_name: form.full_name,
          phone: form.phone,
          email: form.email,
          city: form.city,
          city_uf: form.city_uf || null,
        },
        ["city_uf"],
      );

      if (error) throw error;
      await refreshProfile();
      toast({ title: "Perfil atualizado", description: "Suas informações foram salvas com sucesso." });
    } catch (err: unknown) {
      // O erro do supabase-js é objeto simples: `err.message` vinha undefined.
      toast({ title: "Erro", description: dbErrorMessage(err, "Não foi possível salvar o perfil."), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  // Valida o arquivo e abre o editor de recorte (estilo WhatsApp)
  const openCropper = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast({ title: "Arquivo inválido", description: "Selecione uma imagem (JPG, PNG ou WebP).", variant: "destructive" });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "Imagem muito grande", description: "Máximo 10MB.", variant: "destructive" });
      return;
    }
    setCropFile(file);
    setCropOpen(true);
  };

  // Recebe o recorte circular pronto, comprime e envia ao storage
  const uploadAvatarBlob = async (blob: Blob) => {
    if (!user) return;
    setCropOpen(false);
    setAvatarUploading(true);
    try {
      const croppedFile = new File([blob], "avatar.webp", { type: "image/webp" });
      const compressed = await compressImage(croppedFile);
      const filePath = `${user.id}/avatar-${Date.now()}.webp`;
      const { error } = await supabase.storage.from("avatars").upload(filePath, compressed, { upsert: true, contentType: "image/webp" });
      if (error) throw error;
      const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(filePath);
      await supabase.from("profiles").update({ avatar_url: urlData.publicUrl }).eq("user_id", user.id);
      setForm((prev) => ({ ...prev, avatar_url: urlData.publicUrl }));
      await refreshProfile();
      toast({ title: "Foto atualizada", description: "Sua nova foto de perfil foi carregada." });
    } catch (err: any) {
      toast({ title: "Erro no upload", description: err.message, variant: "destructive" });
    } finally {
      setAvatarUploading(false);
      setCropFile(null);
    }
  };

  const handleAvatarRemove = async () => {
    if (!user) return;
    try {
      await supabase.from("profiles").update({ avatar_url: null }).eq("user_id", user.id);
      setForm((prev) => ({ ...prev, avatar_url: "" }));
      await refreshProfile();
      toast({ title: "Foto removida" });
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) openCropper(file);
  };

  const copyEmail = async () => {
    if (!form.email) return;
    try {
      await navigator.clipboard.writeText(form.email);
      setEmailCopied(true);
      setTimeout(() => setEmailCopied(false), 1500);
    } catch { /* noop */ }
  };

  const initials = getInitials(form.full_name || profile?.email || "");
  const activeGradient = AVATAR_GRADIENTS[gradientIdx % AVATAR_GRADIENTS.length];

  const roleLabels: Record<string, string> = {
    buyer_private: "Comprador",
    seller_private: "Vendedor",
    broker: "Corretor",
    agency: "Imobiliária",
  };

  const allRoles = [
    { key: "broker", label: "Corretor", desc: `Entre no ecossistema ${BRAND_NAME}`, path: "/acesso-corretor" },
  ];

  const availableRoles = allRoles.filter(r => !roles.includes(r.key as any));

  const papelPrincipal = roles.includes("super_admin" as any) || roles.includes("agency" as any)
    ? "Administração"
    : roles.includes("broker" as any)
    ? "Corretor"
    : "Cliente";

  const campo = "mt-2 h-12 rounded-none border-border bg-background";

  return (
    <div className="grid gap-px border border-border bg-border lg:grid-cols-[340px_minmax(0,1fr)]">
      {/* Cartão de identidade */}
      <aside className="relative flex flex-col bg-[hsl(var(--ink))] p-8 text-[hsl(var(--paper))] md:p-10">
        <div className="flex items-center justify-between">
          <span className="font-display text-[9px] uppercase tracking-[0.34em] text-white/45">{BRAND_NAME} · {papelPrincipal}</span>
          <span className="font-display text-[9px] uppercase tracking-[0.3em] text-white/45 tabular-nums">{completion}%</span>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileRef.current?.click(); }}
          aria-label="Trocar foto"
          className={`group relative mt-10 h-36 w-36 cursor-pointer overflow-hidden border transition-colors ${dragActive ? "border-white" : "border-white/20 hover:border-white/60"}`}
        >
          {form.avatar_url ? (
            <img src={form.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center font-display text-4xl font-extralight tracking-[0.08em]">{initials}</span>
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/55 font-display text-[9px] uppercase tracking-[0.26em] opacity-0 transition-opacity group-hover:opacity-100">
            {avatarUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Trocar foto"}
          </span>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) openCropper(f);
              e.target.value = "";
            }}
          />
        </div>
        {form.avatar_url && (
          <button onClick={handleAvatarRemove} className="mt-3 self-start font-display text-[9px] uppercase tracking-[0.24em] text-white/45 hover:text-white">
            Remover foto
          </button>
        )}

        <h2 className="mt-8 font-display text-2xl font-extralight uppercase leading-tight tracking-[0.08em]">{form.full_name || "Seu nome"}</h2>
        <div className="mt-6 space-y-2 border-t border-white/15 pt-6 text-sm text-white/70">
          <p className="truncate">{form.email || user?.email}</p>
          {form.phone && <p>{form.phone}</p>}
          {form.city && <p>{form.city}{form.city_uf ? `/${form.city_uf}` : ""}</p>}
        </div>

        <div className="mt-auto pt-10">
          <div className="h-px bg-white/15">
            <div className="h-px bg-white transition-[width] duration-700" style={{ width: `${completion}%` }} />
          </div>
          <p className="mt-3 text-[11px] text-white/45">
            {completion === 100 ? "Cadastro completo." : "Complete nome, telefone, cidade e foto para os clientes reconhecerem você."}
          </p>
        </div>
      </aside>

      {/* Conteúdo */}
      <div className="bg-background">
        <Linha titulo="Dados pessoais" nota="Aparecem para a equipe e nas mensagens enviadas aos clientes.">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <Label htmlFor="conta-nome" className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Nome completo</Label>
              <Input id="conta-nome" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Como gostaria de ser chamado" className={campo} />
            </div>
            <div>
              <Label htmlFor="conta-fone" className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Telefone</Label>
              <Input
                id="conta-fone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={PHONE_MAX_LENGTH}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: formatPhoneBR(e.target.value) })}
                placeholder={PHONE_PLACEHOLDER}
                className={campo}
              />
              {form.phone && !isValidPhoneBR(form.phone) && <p className="mt-1 text-[11px] text-atencao">{PHONE_ERROR_MESSAGE}</p>}
            </div>
            <div>
              <Label htmlFor="conta-email" className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">E-mail</Label>
              <div className="relative">
                <Input id="conta-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={`${campo} pr-11`} />
                <button type="button" onClick={copyEmail} className="absolute right-3 top-1/2 mt-1 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Copiar e-mail">
                  {emailCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Cidade</Label>
              <CitySelect value={form.city} uf={form.city_uf} onChange={(c) => setForm({ ...form, city: c?.name ?? "", city_uf: c?.uf ?? "" })} className="mt-2" />
            </div>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="mt-8 inline-flex h-12 items-center gap-2 bg-foreground px-7 font-display text-[10px] uppercase tracking-[0.26em] text-background disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {saving ? "Salvando" : "Salvar alterações"}
          </button>
        </Linha>

        {roles.includes("broker" as any) && (
          <Linha titulo="Dados de corretor" nota="CRECI, regiões e especialidades.">
            <BrokerProfileEdit />
          </Linha>
        )}

        {roles.includes("agency" as any) && (
          <Linha titulo="A imobiliária" nota="Dados da MAFUZ e administradores do painel.">
            <div className="space-y-8">
              <AgencyProfileEdit />
              <AgencyAdminsManager />
            </div>
          </Linha>
        )}

        {(roles.includes("agency" as any) || roles.includes("super_admin" as any)) && (
          <Linha titulo="Equipe e acessos" nota="Convide corretores e defina o que cada um vê.">
            <TeamAccessManager />
          </Linha>
        )}

        <Linha titulo="Avisos">
          <ul className="divide-y divide-border border-y border-border">
            {[
              { key: "email_visits", label: "Visitas agendadas", desc: "E-mail quando um cliente marcar visita." },
              { key: "email_proposals", label: "Propostas", desc: "E-mail quando chegar uma proposta." },
              { key: "email_updates", label: "Novidades do painel", desc: `Melhorias no painel ${BRAND_NAME}.` },
            ].map((item) => (
              <li key={item.key} className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0">
                  <p className="text-sm">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
                <Switch
                  className="shrink-0"
                  checked={(notifications as any)[item.key]}
                  onCheckedChange={(v) => setNotifications((prev) => ({ ...prev, [item.key]: v }))}
                  aria-label={item.label}
                />
              </li>
            ))}
          </ul>
        </Linha>

        <Linha titulo="Aparência">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">Tema claro ou escuro no site e no painel.</p>
            <FocusModeToggle />
          </div>
        </Linha>

        <Linha titulo="Segurança">
          <p className="text-sm text-muted-foreground">Acesso com e-mail e senha.</p>
          <p className="mt-1 break-all text-sm">{user?.email}</p>
          {user?.user_metadata?.senha_padrao === true && (
            <p className="mt-3 border-l-2 border-atencao pl-3 text-sm text-atencao">
              Você ainda usa a senha padrão da equipe. Crie uma senha só sua abaixo.
            </p>
          )}
          <details className="mt-4 max-w-sm" open={user?.user_metadata?.senha_padrao === true}>
            <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Trocar senha</summary>
            <CriarSenhaPropria className="mt-4" />
          </details>
          <div className="mt-4"><LinkedAccounts /></div>
        </Linha>
      </div>

      <AvatarCropper
        file={cropFile}
        open={cropOpen}
        onCancel={() => { setCropOpen(false); setCropFile(null); }}
        onConfirm={uploadAvatarBlob}
      />
    </div>
  );
};

export default DashboardSettings;
