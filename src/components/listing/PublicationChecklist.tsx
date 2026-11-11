import { motion } from "framer-motion";
import { Check, Circle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChecklistData {
  hasPhotos: boolean;
  photoCount: number;
  hasDescription: boolean;
  hasAddress: boolean;
  hasCondoFee: boolean;
  hasPrice: boolean;
  hasArea: boolean;
  hasAmenities: boolean;
}

export const PublicationChecklist = ({ data }: { data: ChecklistData }) => {
  const items = [
    { id: "photos", label: `Fotos (${data.photoCount}/4 mín.)`, done: data.photoCount >= 4, weight: 25 },
    { id: "address", label: "Endereço completo", done: data.hasAddress, weight: 15 },
    { id: "price", label: "Preço definido", done: data.hasPrice, weight: 15 },
    { id: "area", label: "Área informada", done: data.hasArea, weight: 10 },
    { id: "desc", label: "Descrição (mín. 50 chars)", done: data.hasDescription, weight: 15 },
    { id: "condo", label: "Condomínio + IPTU", done: data.hasCondoFee, weight: 10 },
    { id: "amen", label: "Amenidades selecionadas", done: data.hasAmenities, weight: 10 },
  ];

  const score = items.reduce((acc, i) => acc + (i.done ? i.weight : 0), 0);
  const complete = score >= 100;

  return (
    <div className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.04] to-transparent p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <h3 className="font-display text-base text-foreground">Completude do anúncio</h3>
        </div>
        <div className="text-right">
          <p className={cn("text-2xl font-display", complete ? "text-primary" : "text-muted-foreground")}>
            {score}<span className="text-xs">%</span>
          </p>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Preenchido</p>
        </div>
      </div>

      <div className="relative h-1.5 rounded-full bg-muted/40 overflow-hidden mb-4">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${score}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          className={cn("absolute inset-y-0 left-0 rounded-full", complete ? "bg-primary" : "bg-muted-foreground/40")}
        />
      </div>

      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2.5 text-xs">
            {item.done ? (
              <div className="w-4 h-4 rounded-full bg-primary/20 flex items-center justify-center">
                <Check className="w-2.5 h-2.5 text-primary" />
              </div>
            ) : (
              <Circle className="w-4 h-4 text-muted-foreground/40" />
            )}
            <span className={cn(item.done ? "text-foreground" : "text-muted-foreground")}>{item.label}</span>
          </li>
        ))}
      </ul>

      <p className={cn("mt-4 text-[11px] leading-relaxed", complete ? "text-primary" : "text-muted-foreground")}>
        {complete
          ? "Anúncio completo. Ao enviar, ele segue para a aprovação da MAFUZ."
          : "Complete os itens acima: quanto mais dados, mais rápida a aprovação."}
      </p>
    </div>
  );
};