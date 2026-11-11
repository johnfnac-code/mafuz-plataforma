import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Save, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { BROKER_SPECIALTIES, readSpecialties } from "@/lib/brokerSpecialties";
import {
  formatCNPJ,
  isValidCNPJ,
  CNPJ_ERROR_MESSAGE,
  CNPJ_MAX_LENGTH,
  CNPJ_PLACEHOLDER,
} from "@/lib/cnpj";
import {
  formatCreci,
  isValidCreci,
  CRECI_ERROR_MESSAGE,
  CRECI_MAX_DIGITS,
  CRECI_PLACEHOLDER,
} from "@/lib/creci";

const AREAS = ["BH", "Nova Lima", "Contagem", "Betim", "Outros"];

/**
 * Teto da biografia. O campo era livre e um perfil de teste guardou 32.571
 * caracteres — o card da vitrine corta muito antes disso, então o excesso não
 * chega a ninguém e ainda infla cada leitura do perfil. 500 é o que cabe em
 * trajetória + especialidade + diferencial, que é para o que o campo existe.
 */
const BIO_MAX_LENGTH = 500;

const YEARS = [
  { v: "0-2", l: "0–2 anos" },
  { v: "2-5", l: "2–5 anos" },
  { v: "5+", l: "5+ anos" },
];

const TICKETS = [
  { v: "up_to_2m", l: "Até R$ 2 milhões" },
  { v: "2m_5m", l: "R$ 2 – 5 milhões" },
  { v: "5m_10m", l: "R$ 5 – 10 milhões" },
  { v: "10m+", l: "Acima de R$ 10 milhões" },
];

const AVAIL = [
  { v: "weekdays", l: "Semana" },
  { v: "weekends", l: "Fins de semana" },
  { v: "both", l: "Ambos" },
];

interface BrokerForm {
  creci: string;
  creci_uf: string;
  areas_of_operation: string[];
  specialties: string[];
  work_type: "autonomous" | "linked";
  linked_company_name: string;
  linked_company_cnpj: string;
  years_experience: string;
  typical_ticket: string;
  availability: string;
  bio: string;
}

const initialForm: BrokerForm = {
  creci: "",
  creci_uf: "MG",
  areas_of_operation: [],
  specialties: [],
  work_type: "autonomous",
  linked_company_name: "",
  linked_company_cnpj: "",
  years_experience: "5+",
  typical_ticket: "2m_5m",
  availability: "both",
  bio: "",
};

const BrokerProfileEdit = () => {
  const { user } = useAuth();
  const [form, setForm] = useState<BrokerForm>(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasPlaceholder, setHasPlaceholder] = useState(false);

  const bioRestante = BIO_MAX_LENGTH - form.bio.length;

  useEffect(() => {
    if (!user) return;
    const fetchData = async () => {
      const { data, error } = await supabase
        .from("broker_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        toast.error("Erro ao carregar perfil: " + error.message);
        setLoading(false);
        return;
      }

      if (data) {
        setHasPlaceholder(data.creci === "PENDENTE");
        // Bios gravadas antes do limite entram cortadas: sem isso o campo
        // reabriria com 32 mil caracteres e o primeiro salvar seria rejeitado
        // pelo maxLength sem o corretor entender o porquê.
        setForm({
          creci: data.creci === "PENDENTE" ? "" : formatCreci(data.creci || ""),
          creci_uf: data.creci_uf || "MG",
          areas_of_operation: data.areas_of_operation || [],
          // Duas colunas: cadastros antigos só têm a singular.
          specialties: readSpecialties((data as { specialties?: string[] }).specialties, data.specialty),
          work_type: (data.work_type as "autonomous" | "linked") || "autonomous",
          linked_company_name: data.linked_company_name || "",
          linked_company_cnpj: data.linked_company_cnpj || "",
          years_experience: data.years_experience || "5+",
          typical_ticket: data.typical_ticket || "2m_5m",
          availability: data.availability || "both",
          bio: (data.bio || "").slice(0, BIO_MAX_LENGTH),
        });
      }
      setLoading(false);
    };
    fetchData();
  }, [user]);

  const toggleArea = (a: string) => {
    setForm(f => ({
      ...f,
      areas_of_operation: f.areas_of_operation.includes(a)
        ? f.areas_of_operation.filter(x => x !== a)
        : [...f.areas_of_operation, a],
    }));
  };

  const toggleSpecialty = (s: string) => {
    setForm(f => ({
      ...f,
      specialties: f.specialties.includes(s)
        ? f.specialties.filter(x => x !== s)
        : [...f.specialties, s],
    }));
  };

  const handleSave = async () => {
    if (!user) return;
    if (!isValidCreci(form.creci)) {
      toast.error(form.creci.trim() ? CRECI_ERROR_MESSAGE : "CRECI é obrigatório");
      return;
    }
    if (form.areas_of_operation.length === 0) {
      toast.error("Selecione pelo menos uma área de atuação");
      return;
    }
    if (form.specialties.length === 0) {
      toast.error("Selecione pelo menos uma especialidade");
      return;
    }
    if (form.work_type === "linked" && !form.linked_company_name.trim()) {
      toast.error("Informe o nome da imobiliária");
      return;
    }
    if (form.linked_company_cnpj && !isValidCNPJ(form.linked_company_cnpj)) {
      toast.error(CNPJ_ERROR_MESSAGE);
      return;
    }

    setSaving(true);
    const { error } = await supabase
      .from("broker_profiles")
      .update({
        creci: form.creci.trim(),
        creci_uf: form.creci_uf,
        areas_of_operation: form.areas_of_operation,
        // specialty (singular) é preenchida pela trigger a partir de specialties[1].
        specialties: form.specialties,
        work_type: form.work_type,
        linked_company_name: form.work_type === "linked" ? form.linked_company_name.trim() || null : null,
        linked_company_cnpj: form.work_type === "linked" ? form.linked_company_cnpj.trim() || null : null,
        years_experience: form.years_experience,
        typical_ticket: form.typical_ticket,
        availability: form.availability,
        bio: form.bio.trim().slice(0, BIO_MAX_LENGTH) || null,
      })
      .eq("user_id", user.id);

    if (error) {
      toast.error("Erro ao salvar: " + error.message);
    } else {
      toast.success("Perfil atualizado com sucesso");
      setHasPlaceholder(false);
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

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      {hasPlaceholder && (
        <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 flex gap-3">
          <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-foreground">CRECI pendente</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Seu perfil foi pré-cadastrado pela Mafuz. Informe seu CRECI real abaixo para concluir a configuração.
            </p>
          </div>
        </div>
      )}

      {/* Credenciais */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold text-foreground">Credenciais profissionais</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Dados oficiais de registro e atuação</p>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">CRECI</Label>
            {/* Mesma máscara do onboarding: é este número que a edge function
                `verify-creci` confronta com o OCR da carteira, e aqui o campo
                seguia livre — dava para salvar 15 dígitos e reprovar depois. */}
            <Input
              value={form.creci}
              onChange={e => setForm({ ...form, creci: formatCreci(e.target.value) })}
              inputMode="numeric"
              maxLength={CRECI_MAX_DIGITS}
              placeholder={CRECI_PLACEHOLDER}
              className="mt-1 h-12 rounded-xl"
            />
            {form.creci && !isValidCreci(form.creci) && (
              <p className="text-[10px] text-amber-700 mt-1 italic">{CRECI_ERROR_MESSAGE}</p>
            )}
          </div>
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">UF</Label>
            <select
              value={form.creci_uf}
              onChange={e => setForm({ ...form, creci_uf: e.target.value })}
              className="mt-1 w-full h-12 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option>MG</option>
              <option>SP</option>
              <option>RJ</option>
              <option>Outro</option>
            </select>
          </div>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Área de atuação</Label>
          <div className="flex flex-wrap gap-2">
            {AREAS.map(a => (
              <button
                key={a}
                type="button"
                onClick={() => toggleArea(a)}
                className={`px-4 py-2 rounded-none text-xs border transition-all ${
                  form.areas_of_operation.includes(a)
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground hover:border-primary/30"
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between mb-3">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Especialidades</Label>
            <span className="text-[10px] text-muted-foreground">
              {form.specialties.length > 0
                ? `${form.specialties.length} selecionada${form.specialties.length > 1 ? "s" : ""}`
                : "Selecione uma ou mais"}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {BROKER_SPECIALTIES.map(o => {
              const selected = form.specialties.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleSpecialty(o.value)}
                  className={`p-3 rounded-xl border text-sm transition-all text-left ${
                    selected
                      ? "border-primary bg-primary/5 text-foreground"
                      : "border-border text-muted-foreground hover:border-primary/30"
                  }`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Vínculo</Label>
          <div className="grid grid-cols-2 gap-3">
            {[
              { v: "autonomous" as const, l: "Autônomo" },
              { v: "linked" as const, l: "Vinculado a imobiliária" },
            ].map(o => (
              <button
                key={o.v}
                type="button"
                onClick={() => setForm({ ...form, work_type: o.v })}
                className={`p-3 rounded-xl border text-sm transition-all ${
                  form.work_type === o.v
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:border-primary/30"
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>

        {form.work_type === "linked" && (
          <div className="space-y-4 pt-2">
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Nome da imobiliária</Label>
              <Input
                value={form.linked_company_name}
                onChange={e => setForm({ ...form, linked_company_name: e.target.value })}
                placeholder="Ex: Mafuz Imóveis"
                className="mt-1 h-12 rounded-xl"
              />
            </div>
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">CNPJ (opcional)</Label>
              <Input
                value={form.linked_company_cnpj}
                onChange={e => setForm({ ...form, linked_company_cnpj: formatCNPJ(e.target.value) })}
                inputMode="numeric"
                maxLength={CNPJ_MAX_LENGTH}
                placeholder={CNPJ_PLACEHOLDER}
                className="mt-1 h-12 rounded-xl"
              />
              {form.linked_company_cnpj && !isValidCNPJ(form.linked_company_cnpj) && (
                <p className="text-[10px] text-amber-700 mt-1 italic">{CNPJ_ERROR_MESSAGE}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Padrão profissional */}
      <div className="p-6 rounded-2xl border border-border/50 bg-card space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold text-foreground">Padrão profissional</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Experiência, ticket e disponibilidade</p>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Tempo de atuação</Label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {YEARS.map(o => (
              <button
                key={o.v}
                type="button"
                onClick={() => setForm({ ...form, years_experience: o.v })}
                className={`p-3 rounded-xl border text-sm transition-all ${
                  form.years_experience === o.v
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:border-primary/30"
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Ticket típico</Label>
          <div className="grid grid-cols-2 gap-3">
            {TICKETS.map(o => (
              <button
                key={o.v}
                type="button"
                onClick={() => setForm({ ...form, typical_ticket: o.v })}
                className={`p-3 rounded-xl border text-sm transition-all ${
                  form.typical_ticket === o.v
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:border-primary/30"
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-3 block">Disponibilidade para visitas</Label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {AVAIL.map(o => (
              <button
                key={o.v}
                type="button"
                onClick={() => setForm({ ...form, availability: o.v })}
                className={`p-3 rounded-xl border text-sm transition-all ${
                  form.availability === o.v
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:border-primary/30"
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Biografia</Label>
          <Textarea
            value={form.bio}
            // O corte é na digitação, não só no salvar: o campo não tinha
            // limite nenhum e um teste chegou a 32 mil caracteres, que nenhum
            // card da vitrine consegue exibir.
            onChange={e => setForm({ ...form, bio: e.target.value.slice(0, BIO_MAX_LENGTH) })}
            maxLength={BIO_MAX_LENGTH}
            placeholder="Conte um pouco sobre sua trajetória, especialidades e diferenciais..."
            className="mt-1 rounded-xl min-h-[120px]"
          />
          <div className="flex items-baseline justify-between mt-1">
            <p className="text-[10px] text-muted-foreground">
              Até {BIO_MAX_LENGTH} caracteres — o suficiente para experiência, especialidade e diferencial.
            </p>
            <p className={`text-[10px] tabular-nums ${bioRestante <= 50 ? "text-amber-700" : "text-muted-foreground"}`}>
              {form.bio.length}/{BIO_MAX_LENGTH}
            </p>
          </div>
        </div>
      </div>

      {/* Save */}
      <div className="flex justify-end sticky bottom-4 z-10">
        <Button onClick={handleSave} disabled={saving} className="rounded-xl h-12 px-6 gap-2 shadow-lg">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Salvar alterações
        </Button>
      </div>
    </motion.div>
  );
};

export default BrokerProfileEdit;
