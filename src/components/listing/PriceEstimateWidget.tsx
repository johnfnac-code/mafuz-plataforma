import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Calculator, Sparkles, ChevronDown, ArrowRight } from "lucide-react";
import { valuateProperty, formatBRL, type ValuationInput } from "@/lib/propertyValuation";

interface Props {
  input: Partial<ValuationInput> & {
    propertyType?: string;
    neighborhood?: string;
    area?: number;
    bedrooms?: number;
    suites?: number;
    bathrooms?: number;
    parking?: number;
    amenitiesCount?: number;
  };
  onApply?: (price: number) => void;
}

// Mini-calculadora embutida na etapa Detalhes. Roda a mesma heurística da
// CalculatorPage e mostra um range — opcionalmente, preenche o campo Valor
// com o valor central via onApply.
const PriceEstimateWidget = ({ input, onApply }: Props) => {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof valuateProperty> | null>(null);

  const canCalc =
    (input.area ?? 0) > 0 && (input.neighborhood ?? "").trim().length > 1;

  const run = () => {
    const valuation = valuateProperty({
      propertyType: input.propertyType || "apartment",
      neighborhood: input.neighborhood || "",
      area: Number(input.area) || 0,
      bedrooms: Number(input.bedrooms) || 0,
      suites: Number(input.suites) || 0,
      bathrooms: Number(input.bathrooms) || 0,
      parking: Number(input.parking) || 0,
      amenitiesCount: input.amenitiesCount ?? 0,
      condition: "good",
    });
    setResult(valuation);
    setOpen(true);
  };

  return (
    <div className="rounded-2xl border border-[hsl(40,5%,55%)]/30 bg-gradient-to-br from-[hsl(40,5%,55%)]/5 to-transparent p-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[hsl(40,5%,55%)]/15 flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5 text-[hsl(40,5%,65%)]" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground">Quer uma sugestão de preço para o seu imóvel?</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Usamos comparáveis reais do bairro + base de R$/m² do mercado de alto padrão.
          </p>
          <button
            type="button"
            onClick={run}
            disabled={!canCalc}
            className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-none text-[11px] uppercase tracking-wider bg-foreground text-background disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
          >
            <Calculator className="w-3 h-3" />
            {result ? "Recalcular" : "Calcular agora"}
          </button>
          {!canCalc && (
            <p className="text-[10px] text-muted-foreground mt-2">
              Informe o bairro e a área para liberar o cálculo.
            </p>
          )}
        </div>
      </div>

      <AnimatePresence>
        {result && open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden mt-4"
          >
            <div className="rounded-xl border border-border/40 bg-card/60 p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Estimativa</span>
                <span className={`text-[10px] uppercase tracking-wider font-semibold ${
                  result.confidence === "high" ? "text-emerald-600" :
                  result.confidence === "medium" ? "text-amber-600" : "text-muted-foreground"
                }`}>
                  Confiança: {result.confidence === "high" ? "Alta" : result.confidence === "medium" ? "Média" : "Baixa"}
                </span>
              </div>
              <div className="text-center">
                <div className="font-display text-2xl text-foreground tabular-nums">
                  {formatBRL(result.mid)}
                </div>
                <div className="text-xs text-muted-foreground mt-1 tabular-nums">
                  {formatBRL(result.min)} — {formatBRL(result.max)}
                </div>
                <div className="text-[10px] text-muted-foreground mt-1">
                  R$ {result.pricePerM2.toLocaleString("pt-BR")}/m²
                </div>
              </div>

              {result.rationale.length > 0 && (
                <details className="mt-3 group">
                  <summary className="flex items-center justify-between cursor-pointer text-[11px] text-muted-foreground hover:text-foreground transition-colors">
                    Como chegamos a esse valor
                    <ChevronDown className="w-3 h-3 group-open:rotate-180 transition-transform" />
                  </summary>
                  <ul className="mt-2 space-y-1 text-[10px] text-muted-foreground">
                    {result.rationale.map((r, i) => (
                      <li key={i} className="flex gap-1.5"><span className="text-foreground/40">·</span>{r}</li>
                    ))}
                  </ul>
                </details>
              )}

              {onApply && (
                <button
                  type="button"
                  onClick={() => onApply(result.mid)}
                  className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-none text-[11px] uppercase tracking-wider bg-[hsl(40,5%,55%)] text-[hsl(20,14%,8%)] hover:opacity-90 transition-opacity"
                >
                  Usar este valor no anúncio <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PriceEstimateWidget;
