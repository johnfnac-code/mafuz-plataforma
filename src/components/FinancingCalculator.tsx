import { useState } from "react";
import { motion } from "framer-motion";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface FinancingCalculatorProps {
  defaultValue?: number;
}

const BANKS = [
  { name: "Itaú", rate: 9.49, maxLtv: 0.8, maxYears: 35 },
  { name: "Bradesco", rate: 10.49, maxLtv: 0.7, maxYears: 30 },
  { name: "Santander", rate: 9.99, maxLtv: 0.8, maxYears: 35 },
] as const;

const formatCurrency = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

const FinancingCalculator = ({ defaultValue = 6000000 }: FinancingCalculatorProps) => {
  const [propertyValue, setPropertyValue] = useState(defaultValue);
  const [downPaymentPct, setDownPaymentPct] = useState(30);
  const [years, setYears] = useState(25);

  const financedAmount = propertyValue * (1 - downPaymentPct / 100);

  const calcSAC = (rate: number) => {
    const monthlyRate = rate / 100 / 12;
    const months = years * 12;
    const amortization = financedAmount / months;
    const firstInstallment = amortization + financedAmount * monthlyRate;
    const lastInstallment = amortization + amortization * monthlyRate;
    const totalPaid = ((firstInstallment + lastInstallment) / 2) * months;
    return { firstInstallment, lastInstallment, totalPaid, months };
  };

  return (
    <div className="space-y-6">
      {/* Property Value */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs text-muted-foreground uppercase tracking-wider">Valor do imóvel</label>
          <span className="text-sm font-semibold text-foreground">{formatCurrency(propertyValue)}</span>
        </div>
        <Slider
          value={[propertyValue]}
          onValueChange={([v]) => setPropertyValue(v)}
          min={1000000}
          max={30000000}
          step={100000}
          className="py-2"
        />
        <div className="flex justify-between text-[10px] text-muted-foreground/50 mt-1">
          <span>R$ 1M</span><span>R$ 30M</span>
        </div>
      </div>

      {/* Down Payment */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs text-muted-foreground uppercase tracking-wider">Entrada</label>
          <span className="text-sm font-semibold text-foreground">{downPaymentPct}% — {formatCurrency(propertyValue * downPaymentPct / 100)}</span>
        </div>
        <Slider
          value={[downPaymentPct]}
          onValueChange={([v]) => setDownPaymentPct(v)}
          min={20}
          max={80}
          step={5}
          className="py-2"
        />
      </div>

      {/* Years */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs text-muted-foreground uppercase tracking-wider">Prazo</label>
          <span className="text-sm font-semibold text-foreground">{years} anos</span>
        </div>
        <Slider
          value={[years]}
          onValueChange={([v]) => setYears(v)}
          min={5}
          max={35}
          step={1}
          className="py-2"
        />
      </div>

      <div className="h-px bg-border/30" />

      {/* Financed amount summary */}
      <div className="text-center">
        <span className="text-xs text-muted-foreground uppercase tracking-wider">Valor financiado</span>
        <p className="text-xl font-display font-semibold text-primary mt-1">{formatCurrency(financedAmount)}</p>
      </div>

      <div className="h-px bg-border/30" />

      {/* Bank comparison */}
      <Tabs defaultValue={BANKS[0].name} className="w-full">
        <TabsList className="grid w-full grid-cols-3 bg-secondary/20">
          {BANKS.map(b => (
            <TabsTrigger key={b.name} value={b.name} className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              {b.name}
            </TabsTrigger>
          ))}
        </TabsList>

        {BANKS.map(bank => {
          const result = calcSAC(bank.rate);
          return (
            <TabsContent key={bank.name} value={bank.name}>
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4 pt-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Taxa (a.a.)</span>
                  <span className="text-sm font-semibold text-foreground">{bank.rate}%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">1ª parcela (SAC)</span>
                  <span className="text-sm font-semibold text-foreground">{formatCurrency(result.firstInstallment)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Última parcela</span>
                  <span className="text-sm font-semibold text-foreground">{formatCurrency(result.lastInstallment)}</span>
                </div>
                <div className="h-px bg-border/20" />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Custo total</span>
                  <span className="text-sm font-semibold text-primary">{formatCurrency(result.totalPaid + propertyValue * downPaymentPct / 100)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Juros pagos</span>
                  <span className="text-sm text-destructive">{formatCurrency(result.totalPaid - financedAmount)}</span>
                </div>
                <p className="text-[10px] text-muted-foreground/50 text-center pt-2">
                  Sistema SAC · {result.months} parcelas · Valores aproximados
                </p>
              </motion.div>
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
};

export default FinancingCalculator;
