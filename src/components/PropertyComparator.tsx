import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Plus, Scale, Check, ArrowRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { properties, Property } from "@/data/properties";
import { useNavigate } from "react-router-dom";

interface PropertyComparatorProps {
  onClose?: () => void;
}

const PropertyComparator = ({ onClose }: PropertyComparatorProps) => {
  const [selectedProperties, setSelectedProperties] = useState<Property[]>([]);
  const [isSelectOpen, setIsSelectOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const navigate = useNavigate();

  const addProperty = (property: Property) => {
    if (selectedProperties.length < 3 && !selectedProperties.find(p => p.id === property.id)) {
      setSelectedProperties([...selectedProperties, property]);
    }
    setIsSelectOpen(false);
  };

  const removeProperty = (propertyId: string) => {
    setSelectedProperties(selectedProperties.filter(p => p.id !== propertyId));
  };

  const formatPrice = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: 0,
    }).format(value);
  };

  const getPricePerSqm = (property: Property) => {
    return Math.round(property.priceValue / property.area);
  };

  const comparisonFields = [
    { label: "Preço", key: "price" },
    { label: "Preço/m²", key: "pricePerSqm" },
    { label: "Área", key: "area", suffix: "m²" },
    { label: "Quartos", key: "bedrooms" },
    { label: "Banheiros", key: "bathrooms" },
    { label: "Suítes", key: "suites" },
    { label: "Vagas", key: "garages" },
    { label: "Ano", key: "yearBuilt" },
  ];

  const availableProperties = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return properties.filter(p => {
      if (selectedProperties.find(sp => sp.id === p.id)) return false;
      if (!term) return true;
      return (
        p.title.toLowerCase().includes(term) ||
        p.location.toLowerCase().includes(term) ||
        p.city?.toLowerCase().includes(term)
      );
    });
  }, [searchTerm, selectedProperties]);

  return (
    <div className="w-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <Scale className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-foreground">Comparador</h2>
            <p className="text-sm text-muted-foreground">Compare até 3 imóveis</p>
          </div>
        </div>
        {onClose && (
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full">
            <X className="w-5 h-5" />
          </Button>
        )}
      </div>

      {/* Property Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        {[0, 1, 2].map((index) => {
          const property = selectedProperties[index];
          
          return (
            <motion.div
              key={index}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
              className={`relative rounded-2xl border-2 border-dashed overflow-hidden transition-all duration-300 ${
                property ? 'border-primary/30 bg-card' : 'border-border/50 bg-card/50'
              }`}
            >
              {property ? (
                <div className="relative">
                  <img
                    src={property.image}
                    alt={property.title}
                    className="w-full h-40 object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/20 to-transparent" />
                  
                  <button
                    onClick={() => removeProperty(property.id)}
                    className="absolute top-3 right-3 w-8 h-8 rounded-full bg-background/80 backdrop-blur-sm flex items-center justify-center hover:bg-destructive/80 transition-colors group"
                  >
                    <X className="w-4 h-4 text-muted-foreground group-hover:text-white" />
                  </button>
                  
                  <div className="absolute bottom-0 left-0 right-0 p-4">
                    <h3 className="font-medium text-foreground text-sm line-clamp-1">{property.title}</h3>
                    <p className="text-xs text-muted-foreground">{property.location}</p>
                    <p className="text-primary font-semibold mt-1">{property.price}</p>
                  </div>
                </div>
              ) : (
                <Dialog open={isSelectOpen && selectedProperties.length === index} onOpenChange={(open) => setIsSelectOpen(open)}>
                  <DialogTrigger asChild>
                    <button 
                      onClick={() => setIsSelectOpen(true)}
                      className="w-full h-40 flex flex-col items-center justify-center gap-3 hover:bg-card/80 transition-colors"
                    >
                      <div className="w-12 h-12 rounded-full border-2 border-dashed border-muted-foreground/30 flex items-center justify-center">
                        <Plus className="w-5 h-5 text-muted-foreground/50" />
                      </div>
                      <span className="text-sm text-muted-foreground">Adicionar imóvel</span>
                    </button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                    <DialogHeader>
                      <DialogTitle className="text-foreground">Selecionar Imóvel</DialogTitle>
                    </DialogHeader>
                    {/* Search bar */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Buscar por nome, bairro ou cidade..."
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-primary/30 focus:border-primary/40 outline-none"
                        autoFocus
                      />
                    </div>
                    <ScrollArea className="max-h-[60vh]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-1">
                        {availableProperties.length === 0 ? (
                          <div className="col-span-full text-center py-8 text-sm text-muted-foreground">Nenhum imóvel encontrado</div>
                        ) : availableProperties.map((prop) => (
                          <button
                            key={prop.id}
                            onClick={() => { addProperty(prop); setSearchTerm(""); }}
                            className="flex items-center gap-3 p-3 rounded-xl hover:bg-secondary/50 transition-colors text-left group"
                          >
                            <img
                              src={prop.image}
                              alt={prop.title}
                              className="w-20 h-20 rounded-lg object-cover flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <h4 className="font-medium text-sm text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                                {prop.title}
                              </h4>
                              <p className="text-xs text-muted-foreground">{prop.location}</p>
                              <p className="text-sm text-primary font-medium mt-1">{prop.price}</p>
                            </div>
                            <ArrowRight className="w-4 h-4 text-muted-foreground/50 group-hover:text-primary transition-colors flex-shrink-0" />
                          </button>
                        ))}
                      </div>
                    </ScrollArea>
                  </DialogContent>
                </Dialog>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Comparison Table */}
      <AnimatePresence>
        {selectedProperties.length >= 2 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="rounded-2xl border border-border/50 overflow-hidden bg-card"
          >
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border/50">
                    <th className="text-left p-4 text-sm font-medium text-muted-foreground w-32 sticky left-0 bg-card z-10">
                      Características
                    </th>
                    {selectedProperties.map((prop) => (
                      <th key={prop.id} className="text-center p-4 text-sm font-medium text-foreground">
                        {prop.title.split(' ').slice(0, 2).join(' ')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparisonFields.map((field, index) => {
                    const values = selectedProperties.map((prop) => {
                      if (field.key === 'pricePerSqm') {
                        return getPricePerSqm(prop);
                      }
                      return prop[field.key as keyof Property];
                    });
                    
                    const numericValues = values.filter(v => typeof v === 'number') as number[];
                    const bestValue = field.key === 'pricePerSqm' || field.key === 'price' 
                      ? Math.min(...numericValues)
                      : Math.max(...numericValues);
                    
                    return (
                      <tr 
                        key={field.key} 
                        className={`border-b border-border/30 ${index % 2 === 0 ? 'bg-secondary/20' : ''}`}
                      >
                        <td className="p-4 text-sm text-muted-foreground sticky left-0 bg-card z-10">
                          {field.label}
                        </td>
                        {selectedProperties.map((prop, propIndex) => {
                          let value: string | number;
                          let rawValue: number;
                          
                          if (field.key === 'pricePerSqm') {
                            rawValue = getPricePerSqm(prop);
                            value = formatPrice(rawValue);
                          } else if (field.key === 'price') {
                            rawValue = prop.priceValue;
                            value = prop.price;
                          } else {
                            rawValue = prop[field.key as keyof Property] as number;
                            value = `${rawValue}${field.suffix || ''}`;
                          }
                          
                          const isBest = rawValue === bestValue && selectedProperties.length > 1;
                          
                          return (
                            <td 
                              key={prop.id} 
                              className={`p-4 text-center text-sm ${
                                isBest ? 'text-primary font-medium' : 'text-foreground'
                              }`}
                            >
                              <span className="flex items-center justify-center gap-1">
                                {value}
                                {isBest && <Check className="w-4 h-4" />}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            
            {/* Actions */}
            <div className="p-4 border-t border-border/50 flex flex-wrap gap-3 justify-center">
              {selectedProperties.map((prop) => (
                <Button
                  key={prop.id}
                  variant="outline"
                  className="rounded-full text-sm"
                  onClick={() => navigate(`/imovel/${prop.id}`)}
                >
                  Ver {prop.title.split(' ').slice(0, 2).join(' ')}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {selectedProperties.length < 2 && (
        <div className="text-center py-8 text-muted-foreground">
          <p className="text-sm">Selecione pelo menos 2 imóveis para comparar</p>
        </div>
      )}
    </div>
  );
};

export default PropertyComparator;
