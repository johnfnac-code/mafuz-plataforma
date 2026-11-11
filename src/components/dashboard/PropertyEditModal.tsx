import { useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Save, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import PropertyBrokerAssign from "./PropertyBrokerAssign";
import { addressChanged, geocodeAddress } from "@/lib/geocoding";

interface Property {
  id: string;
  title: string;
  neighborhood: string;
  city: string;
  state?: string | null;
  price: number;
  bedrooms: number;
  suites: number;
  bathrooms: number;
  parking_spots: number;
  area_total: number;
  area_built: number;
  status: string;
  property_type: string;
  listing_type: string;
  description: string;
  amenities: string[];
  condominium_fee: number;
  iptu: number;
  address: string;
  cep?: string | null;
  condo_name?: string | null;
  published_at?: string | null;
}

interface PropertyEditModalProps {
  property: Property;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (updated: Property) => void;
}

const propertyTypes = [
  { value: "apartment", label: "Apartamento" },
  { value: "house", label: "Casa" },
  { value: "penthouse", label: "Cobertura" },
  { value: "commercial", label: "Comercial" },
  { value: "land", label: "Terreno" },
  { value: "rural", label: "Rural" },
];

const statusOptions = [
  { value: "draft", label: "Rascunho" },
  { value: "published", label: "Ativo" },
  { value: "reserved", label: "Reservado" },
  { value: "sold", label: "Vendido" },
  { value: "rented", label: "Alugado" },
  { value: "paused", label: "Pausado" },
];

/* Estados que a curadoria escreve. Aparecem no select só para o campo não ficar
   em branco quando o imóvel está na fila — o dono não os escolhe. */
const statusCuradoria: Record<string, string> = {
  analyzing: "Em análise",
  pending_approval: "Em aprovação",
  rejected: "Rejeitado",
};

const listingTypeOptions = [
  { value: "sale", label: "Venda" },
  { value: "rent", label: "Aluguel" },
  { value: "launch", label: "Lançamento" },
  { value: "season", label: "Temporada" },
];

const PropertyEditModal = ({ property, isOpen, onClose, onSaved }: PropertyEditModalProps) => {
  const [form, setForm] = useState({ ...property });
  const [saving, setSaving] = useState(false);
  const emCuradoria = form.status === "analyzing" || form.status === "pending_approval" || form.status === "rejected";
  // Já esteve no ar uma vez ⇒ a curadoria já passou por este imóvel, e
  // reativá-lo (pausado/reservado/vendido → ativo) volta a ser do dono.
  const jaFoiPublicado = Boolean(property.published_at) || property.status === "published";
  // Snapshot dos campos de endereço no momento em que o modal abriu —
  // usado depois pra decidir se vale gastar uma chamada de geocoding.
  // Ref (não state) porque essa comparação não precisa disparar re-render.
  const initialAddressRef = useRef({
    address: property.address,
    neighborhood: property.neighborhood,
    city: property.city,
    state: property.state,
    cep: property.cep,
    condo_name: property.condo_name,
  });

  const handleChange = (field: string, value: string | number) => {
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const { data: updatedRow, error } = await supabase
        .from("properties")
        .update({
          title: form.title,
          description: form.description,
          price: form.price,
          bedrooms: form.bedrooms,
          suites: form.suites,
          bathrooms: form.bathrooms,
          parking_spots: form.parking_spots,
          area_total: form.area_total,
          area_built: form.area_built,
          property_type: form.property_type,
          listing_type: form.listing_type,
          neighborhood: form.neighborhood,
          city: form.city,
          address: form.address,
          cep: form.cep || null,
          condo_name: form.condo_name || null,
          condominium_fee: form.condominium_fee,
          iptu: form.iptu,
          status: form.status,
        })
        .eq("id", property.id)
        .select("listing_type")
        .maybeSingle();

      if (error) throw error;

      // A regra por preço (trigger) pode reclassificar a finalidade — lê o valor
      // canônico de volta para a UI não ficar inconsistente com o banco.
      const canonicalListingType =
        (updatedRow as { listing_type?: string } | null)?.listing_type ?? form.listing_type;
      const listingAdjusted = canonicalListingType !== form.listing_type;
      const listingMsg = listingAdjusted
        ? `Finalidade ajustada para "${listingTypeOptions.find(o => o.value === canonicalListingType)?.label ?? canonicalListingType}" conforme o preço`
        : null;

      // Geocoding on save: se algum campo de endereço mudou, refaz a
      // localização. Falha aqui NÃO desfaz o save — o imóvel fica salvo e
      // o pin será recalculado no próximo backfill se necessário.
      let geocodingMsg: string | null = null;
      if (addressChanged(initialAddressRef.current, form)) {
        const result = await geocodeAddress({
          address: form.address,
          neighborhood: form.neighborhood,
          city: form.city,
          state: form.state,
          cep: form.cep,
          condo_name: form.condo_name,
        });
        if (result) {
          const { error: coordErr } = await supabase
            .from("properties")
            .update({
              latitude: result.lat,
              longitude: result.lng,
              geocoding_precision: result.precision,
              geocoded_at: new Date().toISOString(),
            })
            .eq("id", property.id);
          if (coordErr) {
            geocodingMsg = "Salvo, mas falhou atualizar coordenadas";
          } else if (result.precision === "ROOFTOP") {
            geocodingMsg = "Localização exata encontrada (aparece no mapa)";
          } else {
            geocodingMsg = `Localização aproximada (${result.precision}) — refine o endereço pra aparecer no mapa`;
          }
        } else {
          geocodingMsg = "Não foi possível localizar o endereço no Google Maps";
        }
      }

      const extras = [geocodingMsg, listingMsg].filter(Boolean).join(" · ");
      toast.success(extras ? `Imóvel atualizado. ${extras}` : "Imóvel atualizado com sucesso");
      onSaved({ ...form, listing_type: canonicalListingType });
      onClose();
    } catch (err) {
      toast.error("Erro ao salvar alterações");
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 backdrop-blur-sm p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-card border border-border/50 rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto shadow-2xl"
          >
            {/* Header */}
            <div className="sticky top-0 z-10 bg-card border-b border-border/30 px-6 py-4 flex items-center justify-between rounded-t-2xl">
              <h2 className="font-display text-lg font-semibold text-foreground">Editar Imóvel</h2>
              <button onClick={onClose} className="p-2 rounded-xl hover:bg-secondary/50 transition-colors">
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Status + Type + Finalidade */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Status</label>
                  <select
                    value={form.status}
                    disabled={emCuradoria}
                    onChange={(e) => handleChange("status", e.target.value)}
                    className="w-full h-10 rounded-xl bg-background border border-border/50 text-foreground text-base px-3 focus:ring-1 focus:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {emCuradoria && (
                      <option value={form.status}>{statusCuradoria[form.status] ?? form.status}</option>
                    )}
                    {statusOptions
                      /* "Ativo" só para quem já esteve no ar. A primeira
                         publicação é decisão da curadoria — e o banco recusa
                         de qualquer forma (trg_enforce_listing_curation). */
                      .filter(s => s.value !== "published" || jaFoiPublicado)
                      .map(s => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                  </select>
                  {emCuradoria && (
                    <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                      Definido pela curadoria enquanto a análise não termina.
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Tipo</label>
                  <select
                    value={form.property_type}
                    onChange={(e) => handleChange("property_type", e.target.value)}
                    className="w-full h-10 rounded-xl bg-background border border-border/50 text-foreground text-base px-3 focus:ring-1 focus:ring-primary/20"
                  >
                    {propertyTypes.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Finalidade</label>
                  <select
                    value={form.listing_type || "sale"}
                    onChange={(e) => handleChange("listing_type", e.target.value)}
                    className="w-full h-10 rounded-xl bg-background border border-border/50 text-foreground text-base px-3 focus:ring-1 focus:ring-primary/20"
                  >
                    {listingTypeOptions.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Título</label>
                <Input
                  value={form.title}
                  onChange={(e) => handleChange("title", e.target.value)}
                  className="rounded-xl border-border/50"
                />
              </div>

              {/* Description */}
              <div>
                <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Descrição</label>
                <textarea
                  value={form.description || ""}
                  onChange={(e) => handleChange("description", e.target.value)}
                  rows={3}
                  className="w-full rounded-xl bg-background border border-border/50 text-foreground text-sm px-3 py-2.5 focus:ring-1 focus:ring-primary/20 focus:outline-none resize-none"
                />
              </div>

              {/* Price */}
              <div>
                <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Preço (R$)</label>
                <Input
                  type="number"
                  value={form.price}
                  onChange={(e) => handleChange("price", Number(e.target.value))}
                  className="rounded-xl border-border/50"
                />
              </div>

              {/* Location */}
              <div className="space-y-3">
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground/80 font-medium">
                    Endereço — quanto mais completo, mais preciso o pin no mapa
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Cidade</label>
                    <Input
                      value={form.city}
                      onChange={(e) => handleChange("city", e.target.value)}
                      className="rounded-xl border-border/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Bairro</label>
                    <Input
                      value={form.neighborhood}
                      onChange={(e) => handleChange("neighborhood", e.target.value)}
                      className="rounded-xl border-border/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">CEP</label>
                    <Input
                      value={form.cep || ""}
                      onChange={(e) => handleChange("cep", e.target.value)}
                      placeholder="00000-000"
                      className="rounded-xl border-border/50"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Endereço (rua + número)</label>
                    <Input
                      value={form.address || ""}
                      onChange={(e) => handleChange("address", e.target.value)}
                      placeholder="Av. Otacílio Negrão, 1500"
                      className="rounded-xl border-border/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">Condomínio (se houver)</label>
                    <Input
                      value={form.condo_name || ""}
                      onChange={(e) => handleChange("condo_name", e.target.value)}
                      placeholder="Edifício Solar"
                      className="rounded-xl border-border/50"
                    />
                  </div>
                </div>
              </div>

              {/* Specs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { field: "bedrooms", label: "Quartos" },
                  { field: "suites", label: "Suítes" },
                  { field: "bathrooms", label: "Banheiros" },
                  { field: "parking_spots", label: "Vagas" },
                ].map(({ field, label }) => (
                  <div key={field}>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">{label}</label>
                    <Input
                      type="number"
                      value={(form as any)[field] || 0}
                      onChange={(e) => handleChange(field, Number(e.target.value))}
                      className="rounded-xl border-border/50"
                    />
                  </div>
                ))}
              </div>

              {/* Areas + Fees */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { field: "area_total", label: "Área Total (m²)" },
                  { field: "area_built", label: "Área Construída (m²)" },
                  { field: "condominium_fee", label: "Condomínio (R$)" },
                  { field: "iptu", label: "IPTU Anual (R$)" },
                ].map(({ field, label }) => (
                  <div key={field}>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 block font-medium">{label}</label>
                    <Input
                      type="number"
                      value={(form as any)[field] || 0}
                      onChange={(e) => handleChange(field, Number(e.target.value))}
                      className="rounded-xl border-border/50"
                    />
                  </div>
                ))}
              </div>

              {/* Corretor responsável do imóvel: a equipe, quando o dono é uma
                  imobiliária; os corretores aprovados da plataforma, quando é
                  um proprietário particular. */}
              <PropertyBrokerAssign propertyId={property.id} propertyTitle={property.title} />
            </div>

            {/* Footer */}
            <div className="sticky bottom-0 bg-card border-t border-border/30 px-6 py-4 flex items-center justify-end gap-3 rounded-b-2xl">
              <Button variant="outline" onClick={onClose} className="rounded-xl">Cancelar</Button>
              <Button onClick={handleSave} disabled={saving} className="btn-premium rounded-xl gap-2">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Salvar
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PropertyEditModal;
