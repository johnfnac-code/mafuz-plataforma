import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Save, Loader2, ImagePlus, Trash2, ExternalLink, Palette, LayoutList } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { supabase } from "@/integrations/supabase/client";
import { UNDEFINED_COLUMN } from "@/lib/agency";
import { compressImage } from "@/lib/imageCompression";
import { cn } from "@/lib/utils";
import {
  ACCENTS,
  BANNER_ASPECT,
  BANNER_OUTPUT_WIDTH,
  parseAgencyProfile,
  serializeAgencyProfile,
  type AccentId,
  type AgencyProfileLayout,
} from "@/lib/agencyProfile";
import AgencySectionsEditor from "./AgencySectionsEditor";
import ImageCropper from "@/components/ImageCropper";
import { toast } from "sonner";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";

interface AgencyForm {
  company_name: string;
  about: string;
  city: string;
  phone: string;
  website: string;
  logo_url: string | null;
}

const initialForm: AgencyForm = {
  company_name: "",
  about: "",
  city: "",
  phone: "",
  website: "",
  logo_url: null,
};

const AgencyProfileEdit = () => {
  const { user } = useAuth();
  const { agencyId } = useAgencyId();
  const [form, setForm] = useState<AgencyForm>(initialForm);
  const [layout, setLayout] = useState<AgencyProfileLayout>(() => parseAgencyProfile({}));
  const [agencyPublicId, setAgencyPublicId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<"logo" | "banner" | null>(null);
  const [exists, setExists] = useState(false);
  // Arquivo escolhido para o banner, aguardando o enquadramento no cropper.
  const [bannerCropFile, setBannerCropFile] = useState<File | null>(null);

  useEffect(() => {
    if (!agencyId) return;
    const fetchData = async () => {
      const COLS = "id, company_name, about, city, phone, website, logo_url";
      let { data, error } = await supabase
        .from("agency_profiles")
        .select(`${COLS}, public_profile`)
        .eq("user_id", agencyId)
        .maybeSingle();

      // Migration do perfil personalizável ainda não aplicada: cai para os
      // campos antigos em vez de deixar a imobiliária sem tela de cadastro.
      if (error?.code === UNDEFINED_COLUMN) {
        ({ data, error } = await supabase
          .from("agency_profiles")
          .select(COLS)
          .eq("user_id", agencyId)
          .maybeSingle());
      }

      if (error) {
        toast.error("Erro ao carregar perfil da imobiliária: " + error.message);
        setLoading(false);
        return;
      }

      if (data) {
        const d = data as unknown as Partial<AgencyForm> & { id?: string; public_profile?: unknown };
        setExists(true);
        setAgencyPublicId(d.id ?? null);
        setForm({
          company_name: d.company_name || "",
          about: d.about || "",
          city: d.city || "",
          phone: d.phone || "",
          website: d.website || "",
          logo_url: d.logo_url || null,
        });
        setLayout(parseAgencyProfile(d.public_profile));
      }
      setLoading(false);
    };
    fetchData();
  }, [agencyId]);

  // Todo upload de mídia do perfil (logo, banner, galeria) passa por aqui: o
  // bucket 'profile-media' só aceita escrita na pasta do próprio usuário
  // (auth.uid()), então o caminho é sempre derivado de user.id — e não de
  // agencyId, que num co-admin aponta para o founder.
  const uploadImage = async (file: File): Promise<string | null> => {
    if (!user) return null;
    try {
      const compressed = await compressImage(file);
      const ext = compressed.name.split(".").pop()?.toLowerCase() || "webp";
      const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await supabase.storage.from("profile-media").upload(path, compressed, {
        contentType: compressed.type,
      });
      if (error) {
        toast.error("Erro no upload: " + error.message);
        return null;
      }
      const { data } = supabase.storage.from("profile-media").getPublicUrl(path);
      return data.publicUrl;
    } catch (err) {
      toast.error("Erro no upload: " + (err as Error).message);
      return null;
    }
  };

  const handleSingleUpload = async (kind: "logo" | "banner", file: File | undefined) => {
    if (!file) return;
    setUploadingKind(kind);
    const url = await uploadImage(file);
    if (url) {
      if (kind === "logo") setForm((f) => ({ ...f, logo_url: url }));
      else setLayout((l) => ({ ...l, bannerUrl: url }));
    }
    setUploadingKind(null);
  };

  // O banner sobe já recortado na proporção da faixa: a imobiliária enquadra o
  // que quer mostrar em vez de descobrir depois o que o object-cover comeu.
  const handleBannerCropped = async (blob: Blob) => {
    setBannerCropFile(null);
    const cropped = new File([blob], `banner-${Date.now()}.webp`, { type: "image/webp" });
    await handleSingleUpload("banner", cropped);
  };

  const handleSave = async () => {
    if (!agencyId) return;
    if (!form.company_name.trim()) {
      toast.error("Nome da imobiliária é obrigatório");
      return;
    }

    setSaving(true);
    const payload = {
      company_name: form.company_name.trim(),
      about: form.about.trim() || null,
      city: form.city.trim() || null,
      phone: form.phone.trim() || null,
      website: form.website.trim() || null,
      logo_url: form.logo_url,
      public_profile: serializeAgencyProfile(layout),
    };
    // `about` e `public_profile` ainda não estão no types.ts gerado (UTF-16) —
    // cast para contornar, como no resto do projeto.
    const { error } = await supabase
      .from("agency_profiles")
      .update(payload as never)
      .eq("user_id", agencyId);

    if (error) {
      toast.error("Erro ao salvar: " + error.message);
    } else {
      toast.success("Perfil da imobiliária atualizado");
    }
    setSaving(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!exists) {
    return (
      <div className="p-6 rounded-2xl border border-border/50 bg-card">
        <p className="text-sm text-muted-foreground">
          Perfil de imobiliária não encontrado para esta conta.
        </p>
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      {/* Identidade visual: banner + logo */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-foreground">Identidade da página</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Banner e logo abrem a sua página pública. O logo também aparece no bloco "Anunciado por" dos imóveis.
            </p>
          </div>
          {agencyPublicId && (
            <Link
              to={`/imobiliaria/${agencyPublicId}`}
              target="_blank"
              className="flex items-center gap-1.5 text-xs text-primary hover:underline shrink-0"
            >
              Ver página <ExternalLink className="w-3 h-3" />
            </Link>
          )}
        </div>

        {/* Banner */}
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Banner</Label>
          {/* Mesma proporção da faixa na página pública: o preview aqui é o
              enquadramento real, não uma aproximação. */}
          <div className="mt-2 relative rounded-2xl overflow-hidden border border-border/50 bg-secondary/30 aspect-[4/1]">
            {layout.bannerUrl ? (
              <>
                <img src={layout.bannerUrl} alt="" className="w-full h-full object-cover" />
                <button
                  onClick={() => setLayout((l) => ({ ...l, bannerUrl: null }))}
                  className="absolute top-2 right-2 p-2 rounded-none bg-background/90 text-foreground hover:text-destructive transition-colors"
                  aria-label="Remover banner"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            ) : (
              <div className="w-full h-full flex items-center justify-center px-4 text-center text-xs text-muted-foreground">
                Sem banner — a página abre com o cabeçalho compacto
              </div>
            )}
          </div>
          <div className="flex items-center gap-3 mt-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border/60 text-sm text-foreground cursor-pointer hover:border-primary/50 transition-colors">
              {uploadingKind === "banner" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
              {layout.bannerUrl ? "Trocar banner" : "Enviar banner"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingKind !== null}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setBannerCropFile(file);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="text-[10px] text-muted-foreground">
              Qualquer imagem serve — você reenquadra no próximo passo.
            </p>
          </div>
        </div>

        {/* Logo */}
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Logo</Label>
          <div className="flex items-center gap-4 mt-2">
            <div className="w-20 h-20 rounded-2xl overflow-hidden border border-border/50 bg-secondary/30 flex items-center justify-center shrink-0">
              {form.logo_url ? (
                <img src={form.logo_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[10px] text-muted-foreground text-center px-2">Sem logo</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border/60 text-sm text-foreground cursor-pointer hover:border-primary/50 transition-colors">
                {uploadingKind === "logo" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ImagePlus className="w-4 h-4" />
                )}
                {form.logo_url ? "Trocar logo" : "Enviar logo"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploadingKind !== null}
                  onChange={(e) => {
                    handleSingleUpload("logo", e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {form.logo_url && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-destructive gap-1.5"
                  onClick={() => setForm((f) => ({ ...f, logo_url: null }))}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remover
                </Button>
              )}
              <p className="text-[10px] text-muted-foreground w-full">
                Quadrado, fundo claro. Sem logo, mostramos as iniciais do nome.
              </p>
            </div>
          </div>
        </div>

        {/* Cor de destaque */}
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" /> Cor de destaque
          </Label>
          <div className="flex flex-wrap gap-2 mt-2">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                onClick={() => setLayout((l) => ({ ...l, accent: a.id as AccentId }))}
                className={cn(
                  "flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-none border text-xs transition-colors",
                  layout.accent === a.id
                    ? "border-foreground/40 bg-secondary/60 text-foreground"
                    : "border-border/50 text-muted-foreground hover:border-border",
                )}
                aria-pressed={layout.accent === a.id}
              >
                <span
                  className="w-4 h-4 rounded-none border border-border/40"
                  style={{ backgroundColor: `hsl(${a.hsl})` }}
                />
                {a.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground mt-2">
            Usada em ícones, números e destaques da sua página. Tipografia e layout seguem o padrão do site.
          </p>
        </div>
      </div>

      {/* Dados públicos */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold text-foreground">Perfil público da imobiliária</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Estes dados aparecem na página pública da imobiliária e no bloco "Anunciado por" dos imóveis.
          </p>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Nome da imobiliária</Label>
          <Input
            value={form.company_name}
            onChange={e => setForm({ ...form, company_name: e.target.value })}
            placeholder="Ex: Mafuz Imóveis de Luxo"
            className="mt-1 h-12 rounded-xl"
          />
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Sobre a corretora</Label>
          <Textarea
            value={form.about}
            onChange={e => setForm({ ...form, about: e.target.value })}
            placeholder="Conte a história da imobiliária, diferenciais, áreas de atuação e o que torna o atendimento único..."
            className="mt-1 rounded-xl min-h-[140px]"
          />
          <p className="text-[10px] text-muted-foreground mt-1">{form.about.length} caracteres</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Cidade</Label>
            <Input
              value={form.city}
              onChange={e => setForm({ ...form, city: e.target.value })}
              placeholder="Belo Horizonte"
              className="mt-1 h-12 rounded-xl"
            />
          </div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Telefone</Label>
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PHONE_MAX_LENGTH}
              value={form.phone}
              onChange={e => setForm({ ...form, phone: formatPhoneBR(e.target.value) })}
              placeholder={PHONE_PLACEHOLDER}
              className="mt-1 h-12 rounded-xl"
            />
            {form.phone && !isValidPhoneBR(form.phone) && (
              <p className="text-[10px] text-amber-700 mt-1 italic">{PHONE_ERROR_MESSAGE}</p>
            )}
          </div>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Website</Label>
          <Input
            value={form.website}
            onChange={e => setForm({ ...form, website: e.target.value })}
            placeholder="www.suaimobiliaria.com.br"
            className="mt-1 h-12 rounded-xl"
          />
        </div>
      </div>

      {/* Seções da página */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
            <LayoutList className="w-4 h-4 text-primary" /> Seções da página
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Arraste para reordenar, use o olho para ocultar sem perder o conteúdo e adicione os blocos que fizerem
            sentido para a sua imobiliária.
          </p>
        </div>
        <AgencySectionsEditor
          value={layout.sections}
          onChange={(sections) => setLayout((l) => ({ ...l, sections }))}
          uploadImage={uploadImage}
        />
      </div>

      <div className="flex justify-end sticky bottom-4 z-10">
        <Button onClick={handleSave} disabled={saving} className="rounded-xl h-12 px-6 gap-2 shadow-lg">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Salvar alterações
        </Button>
      </div>

      {/* Enquadramento do banner: arraste, zoom e giro antes de subir */}
      <ImageCropper
        file={bannerCropFile}
        open={bannerCropFile !== null}
        onCancel={() => setBannerCropFile(null)}
        onConfirm={handleBannerCropped}
        aspect={BANNER_ASPECT}
        shape="rect"
        outputWidth={BANNER_OUTPUT_WIDTH}
        title="Ajustar banner"
        description="Arraste para posicionar, use o zoom para enquadrar. O recorte é exatamente o que aparece na sua página."
      />
    </motion.div>
  );
};

export default AgencyProfileEdit;
