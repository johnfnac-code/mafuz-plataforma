import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { Home, Calculator, TrendingUp, Calendar, DollarSign, Info } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Property } from "@/data/properties";

interface RentalSimulatorProps {
  property: Property;
}

const RentalSimulator = ({ property }: RentalSimulatorProps) => {
  const [rentalPeriod, setRentalPeriod] = useState<number>(12);
  const [negotiationDiscount, setNegotiationDiscount] = useState<number>(0);

  // Rental calculation based on property value
  const baseMonthlyRent = useMemo(() => {
    // Average rental yield for luxury properties in Brazil: 0.3% to 0.5% of property value per month
    const yieldRate = 0.004; // 0.4% monthly
    return Math.round(property.priceValue * yieldRate);
  }, [property.priceValue]);

  // Apply discounts for longer periods
  const periodDiscount = useMemo(() => {
    if (rentalPeriod >= 36) return 0.15;
    if (rentalPeriod >= 24) return 0.10;
    if (rentalPeriod >= 12) return 0.05;
    return 0;
  }, [rentalPeriod]);

  const monthlyRent = useMemo(() => {
    const afterPeriodDiscount = baseMonthlyRent * (1 - periodDiscount);
    const afterNegotiation = afterPeriodDiscount * (1 - negotiationDiscount / 100);
    return Math.round(afterNegotiation);
  }, [baseMonthlyRent, periodDiscount, negotiationDiscount]);

  const totalRent = monthlyRent * rentalPeriod;
  
  // Condominium and IPTU estimates
  const condominiumFee = Math.round(property.area * 15); // ~R$15/m² average for luxury
  const iptu = Math.round(property.priceValue * 0.001 / 12); // ~1% annual

  const totalMonthly = monthlyRent + condominiumFee + iptu;

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: 0,
    }).format(value);
  };

  return (
    <div className="rounded-2xl border border-border/50 bg-card p-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
          <Calculator className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">Simulador de Aluguel</h3>
          <p className="text-sm text-muted-foreground">Estime os custos mensais</p>
        </div>
      </div>

      <Tabs defaultValue="simulation" className="w-full">
        <TabsList className="grid w-full grid-cols-2 mb-6 bg-secondary/30">
          <TabsTrigger value="simulation" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            Simulação
          </TabsTrigger>
          <TabsTrigger value="details" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            Detalhes
          </TabsTrigger>
        </TabsList>

        <TabsContent value="simulation" className="space-y-6">
          {/* Period Selector */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-foreground flex items-center gap-2">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                Período do Contrato
              </label>
              <span className="text-sm text-primary font-medium">
                {rentalPeriod} meses
                {periodDiscount > 0 && (
                  <span className="ml-2 text-xs text-emerald-500">-{(periodDiscount * 100).toFixed(0)}%</span>
                )}
              </span>
            </div>
            <Slider
              value={[rentalPeriod]}
              onValueChange={([value]) => setRentalPeriod(value)}
              min={6}
              max={48}
              step={6}
              className="py-2"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>6 meses</span>
              <span>24 meses</span>
              <span>48 meses</span>
            </div>
          </div>

          {/* Negotiation Discount */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-foreground flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-muted-foreground" />
                Desconto Negociado
                {/* Popover em vez de Tooltip: funciona por toque no mobile (hover-only não) */}
                <Popover>
                  <PopoverTrigger className="p-2 -m-1.5 rounded-full">
                    <Info className="w-3 h-3 text-muted-foreground" />
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-3">
                    <p className="text-xs max-w-[200px]">
                      Desconto que você planeja negociar com o proprietário
                    </p>
                  </PopoverContent>
                </Popover>
              </label>
              <span className="text-sm text-primary font-medium">{negotiationDiscount}%</span>
            </div>
            <Slider
              value={[negotiationDiscount]}
              onValueChange={([value]) => setNegotiationDiscount(value)}
              min={0}
              max={15}
              step={1}
              className="py-2"
            />
          </div>

          {/* Results */}
          <div className="space-y-3 pt-4 border-t border-border/50">
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Aluguel Base</span>
              <span className="text-sm text-foreground">{formatCurrency(baseMonthlyRent)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Aluguel Final</span>
              <span className="text-lg font-semibold text-primary">{formatCurrency(monthlyRent)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Condomínio (est.)</span>
              <span className="text-sm text-foreground">{formatCurrency(condominiumFee)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">IPTU (est.)</span>
              <span className="text-sm text-foreground">{formatCurrency(iptu)}</span>
            </div>
            
            <div className="pt-3 border-t border-border/50">
              <div className="flex justify-between items-center">
                <span className="font-medium text-foreground">Total Mensal</span>
                <span className="text-xl font-bold text-foreground">{formatCurrency(totalMonthly)}</span>
              </div>
            </div>
          </div>

          {/* Total Contract Value */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl bg-primary/5 border border-primary/20 p-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Valor Total do Contrato</p>
                <p className="text-2xl font-bold text-foreground mt-1">{formatCurrency(totalMonthly * rentalPeriod)}</p>
              </div>
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                <DollarSign className="w-6 h-6 text-primary" />
              </div>
            </div>
          </motion.div>
        </TabsContent>

        <TabsContent value="details" className="space-y-4">
          <div className="space-y-4">
            <div className="rounded-xl bg-secondary/30 p-4">
              <h4 className="font-medium text-foreground mb-3 flex items-center gap-2">
                <Home className="w-4 h-4 text-primary" />
                Informações do Imóvel
              </h4>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Área</span>
                  <p className="font-medium text-foreground">{property.area}m²</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Quartos</span>
                  <p className="font-medium text-foreground">{property.bedrooms}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Valor/m²</span>
                  <p className="font-medium text-foreground">{formatCurrency(monthlyRent / property.area)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Yield Mensal</span>
                  <p className="font-medium text-foreground">{((monthlyRent / property.priceValue) * 100).toFixed(2)}%</p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-secondary/30 p-4">
              <h4 className="font-medium text-foreground mb-3">Documentação Necessária</h4>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                  Comprovante de renda (3x o valor do aluguel)
                </li>
                <li className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                  Fiador ou seguro-fiança
                </li>
                <li className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                  RG e CPF
                </li>
                <li className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                  Comprovante de residência
                </li>
              </ul>
            </div>

            <p className="text-xs text-muted-foreground text-center">
              * Valores estimados. Entre em contato para informações precisas.
            </p>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default RentalSimulator;
