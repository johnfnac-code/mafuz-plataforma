import { mediaUrl } from "@/lib/media";

const alphavilleImg = mediaUrl("neighborhoods/alphaville.webp");
const vilaDaSerraImg = mediaUrl("neighborhoods/vila-da-serra.webp");
const vista1 = mediaUrl("neighborhoods/vista-1.webp");
const vista2 = mediaUrl("neighborhoods/vista-2.webp");
const vista3 = mediaUrl("neighborhoods/vista-3.webp");

export interface Neighborhood {
  slug: string;
  name: string;
  city: string;
  tagline: string;
  description: string;
  image: string;
  gallery: string[];
  highlights: string[];
  avgPriceM2: number;
  appreciation5y: number; // %
  avgListings: number;
}

export const neighborhoods: Neighborhood[] = [
  {
    slug: "alphaville-lagoa-dos-ingleses",
    name: "Alphaville Lagoa dos Ingleses",
    city: "Nova Lima",
    tagline: "Vida resort à beira da lagoa",
    description:
      "Maior condomínio horizontal de luxo de Minas, com infraestrutura completa, escolas internacionais, marina e mais de 5 milhões de m² em meio à natureza preservada.",
    image: alphavilleImg,
    gallery: [alphavilleImg, vista1, vista3],
    highlights: ["Lagoa navegável", "Escolas internacionais", "Centro comercial Mall", "Segurança 24h"],
    avgPriceM2: 12800,
    appreciation5y: 38,
    avgListings: 124,
  },
  {
    slug: "vila-da-serra",
    name: "Vila da Serra",
    city: "Nova Lima",
    tagline: "O endereço corporativo de alto padrão",
    description:
      "Bairro premium que combina escritórios AAA, gastronomia autoral e residências verticais sofisticadas — referência absoluta de localização para quem vive entre BH e Nova Lima.",
    image: vilaDaSerraImg,
    gallery: [vilaDaSerraImg, vista2, vista1],
    highlights: ["Botânico Shopping", "Hub gastronômico", "Edifícios assinados", "Vista da serra"],
    avgPriceM2: 14200,
    appreciation5y: 42,
    avgListings: 187,
  },
];

export const getNeighborhood = (slug: string) => neighborhoods.find((n) => n.slug === slug);
