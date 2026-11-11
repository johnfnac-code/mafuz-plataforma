// Catálogo de diferenciais multi-selecionáveis para o anúncio.
// Cada diferencial selecionado vira +12,5 pts no amenities_score do MFI
// (cap em 100 com 8+ diferenciais; peso 10% no overall). Ver supabase/functions/calculate-wsi.

import {
  Waves, Dumbbell, Wind, Trees, Sun, Flame, ChefHat, Wifi, Tv, Lock, Camera,
  Car, Mountain, ParkingMeter, Sparkles, Home, Music, Wine, Heart, Bath,
  Briefcase, Baby, Dog, Award, Activity, Zap, Plug, Sofa, Building,
  type LucideIcon,
} from "lucide-react";

export interface AmenityOption {
  id: string;
  label: string;
  icon: LucideIcon;
  category: "lazer" | "conforto" | "seguranca" | "tecnologia" | "ambientes";
}

export const AMENITY_OPTIONS: AmenityOption[] = [
  // Lazer
  { id: "piscina",           label: "Piscina",                  icon: Waves,    category: "lazer" },
  { id: "piscina_aquecida",  label: "Piscina aquecida",         icon: Waves,    category: "lazer" },
  { id: "academia",          label: "Academia",                 icon: Dumbbell, category: "lazer" },
  { id: "sauna",             label: "Sauna",                    icon: Sun,      category: "lazer" },
  { id: "spa",               label: "Spa / Hidromassagem",      icon: Bath,     category: "lazer" },
  { id: "area_gourmet",      label: "Área gourmet",             icon: ChefHat,  category: "lazer" },
  { id: "churrasqueira",     label: "Churrasqueira",            icon: Flame,    category: "lazer" },
  { id: "adega",             label: "Adega climatizada",        icon: Wine,     category: "lazer" },
  { id: "salao_festas",      label: "Salão de festas",          icon: Music,    category: "lazer" },
  { id: "quadra",            label: "Quadra esportiva",         icon: Activity, category: "lazer" },
  { id: "playground",        label: "Playground",               icon: Baby,     category: "lazer" },
  { id: "brinquedoteca",     label: "Brinquedoteca",            icon: Heart,    category: "lazer" },
  { id: "espaco_pet",        label: "Espaço pet",               icon: Dog,      category: "lazer" },

  // Ambientes
  { id: "varanda_gourmet",   label: "Varanda gourmet",          icon: Sun,      category: "ambientes" },
  { id: "lavabo",            label: "Lavabo",                   icon: Bath,     category: "ambientes" },
  { id: "closet",            label: "Closet",                   icon: Sofa,     category: "ambientes" },
  { id: "home_office",       label: "Home office",              icon: Briefcase,category: "ambientes" },
  { id: "home_theater",      label: "Home theater",             icon: Tv,       category: "ambientes" },
  { id: "lareira",           label: "Lareira",                  icon: Flame,    category: "ambientes" },
  { id: "jardim",            label: "Jardim privativo",         icon: Trees,    category: "ambientes" },
  { id: "vista_panoramica",  label: "Vista panorâmica",         icon: Mountain, category: "ambientes" },
  { id: "elevador_privativo",label: "Elevador privativo",       icon: Building, category: "ambientes" },

  // Conforto
  { id: "ar_central",        label: "Ar-condicionado central",  icon: Wind,     category: "conforto" },
  { id: "aquecimento",       label: "Aquecimento central",      icon: Sun,      category: "conforto" },
  { id: "vagas_cobertas",    label: "Vagas cobertas",           icon: Car,      category: "conforto" },
  { id: "vagas_extras",      label: "Vagas extras",             icon: ParkingMeter, category: "conforto" },

  // Tecnologia
  { id: "automacao",         label: "Automação residencial",    icon: Sparkles, category: "tecnologia" },
  { id: "energia_solar",     label: "Energia solar",            icon: Zap,      category: "tecnologia" },
  { id: "gerador",           label: "Gerador",                  icon: Plug,     category: "tecnologia" },
  { id: "trifasico",         label: "Energia trifásica",        icon: Plug,     category: "tecnologia" },
  { id: "internet_fibra",    label: "Internet por fibra",       icon: Wifi,     category: "tecnologia" },

  // Segurança
  { id: "portaria_24h",      label: "Portaria 24h",             icon: Lock,     category: "seguranca" },
  { id: "cameras",           label: "Câmeras de segurança",     icon: Camera,   category: "seguranca" },
  { id: "blindex",           label: "Vidros blindados",         icon: Lock,     category: "seguranca" },
  { id: "alarme",            label: "Sistema de alarme",        icon: Award,    category: "seguranca" },
];

export const AMENITY_CATEGORY_LABEL: Record<AmenityOption["category"], string> = {
  lazer: "Lazer",
  ambientes: "Ambientes",
  conforto: "Conforto",
  tecnologia: "Tecnologia",
  seguranca: "Segurança",
};

// Helper para resolver id -> label (usado na revisão e em telas de detalhe).
export const getAmenityLabel = (id: string): string =>
  AMENITY_OPTIONS.find((a) => a.id === id)?.label || id;
