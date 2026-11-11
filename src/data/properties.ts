import noPhotoPlaceholder from "@/assets/property-placeholder-no-photo.jpg";
import { mediaUrl } from "@/lib/media";
import { CONDOMINIUMS } from "@/data/condominios";

// Fotos dos imóveis-demo migradas para o Supabase Storage (bucket site-media).
// O placeholder "sem foto" continua no bundle por ser minúsculo e usado também
// no caminho de dados reais (dbProperty.ts). Ver src/lib/media.ts.
const alphaville1Fachada = mediaUrl("properties/alphaville-1-fachada.webp");
const alphaville1Deck = mediaUrl("properties/alphaville-1-deck.webp");
const alphaville1Gourmet = mediaUrl("properties/alphaville-1-gourmet.webp");
const alphaville2Piscina = mediaUrl("properties/alphaville-2-piscina.webp");
const alphaville2Escada = mediaUrl("properties/alphaville-2-escada.webp");
const alphaville2Vista = mediaUrl("properties/alphaville-2-vista.webp");
const coberturaMangabeiras1 = mediaUrl("properties/cobertura-mangabeiras-1.webp");
const coberturaMangabeiras2 = mediaUrl("properties/cobertura-mangabeiras-2.webp");
const coberturaMangabeiras3 = mediaUrl("properties/cobertura-mangabeiras-3.webp");
const valeCristaisAluguel = mediaUrl("properties/vale-cristais-aluguel.webp");
const alphavilleVi = mediaUrl("properties/alphaville-vi.webp");
const alphavilleVii = mediaUrl("properties/alphaville-vii.webp");
const tribeca1 = mediaUrl("properties/tribeca-1.webp");
const tribeca2 = mediaUrl("properties/tribeca-2.webp");
const santaLucia1 = mediaUrl("properties/santa-lucia-1.webp");
const santaLucia2 = mediaUrl("properties/santa-lucia-2.webp");
const alphavilleLagoa1 = mediaUrl("properties/alphaville-lagoa-1.webp");
const alphavilleLagoa2 = mediaUrl("properties/alphaville-lagoa-2.webp");
const condadosLagoa1 = mediaUrl("properties/condados-lagoa-1.webp");
const condadosLagoa2 = mediaUrl("properties/condados-lagoa-2.webp");

export interface PropertyProposal {
  date: string;
  value: string;
  status: "aceita" | "recusada" | "em análise";
  buyer: string;
}

export interface PropertyAmenity {
  icon: string;
  label: string;
}

export interface CondoInfrastructure {
  label: string;
  icon: string;
}

export interface Property {
  id: string;
  title: string;
  location: string;
  city: string;
  state: string;
  address: string;
  price: string;
  priceValue: number;
  originalPrice?: string;
  originalPriceValue?: number;
  image: string;
  images: string[];
  bedrooms: number;
  bathrooms: number;
  suites: number;
  area: number;
  landArea: number;
  garages: number;
  yearBuilt: number;
  tag?: string;
  type: string;
  description: string;
  features: string[];
  highlights: string[];
  coordinates: { lat: number; lng: number };
  /**
   * Precisão do geocoding que produziu `coordinates`. Valores possíveis vêm
   * da Google Geocoding API. APPROXIMATE = centroide de bairro/cidade
   * (endereço incompleto) — a UI aplica jitter visual e mostra badge de aviso.
   * `undefined` quando a coord é sintética (synthCoords) ou legada.
   */
  geocodingPrecision?: "ROOFTOP" | "RANGE_INTERPOLATED" | "GEOMETRIC_CENTER" | "APPROXIMATE";
  virtualTour?: string;
  views: number;
  shares: number;
  wsiScore?: number;
  condominiumFee?: number;
  iptu?: number;
  proposals: PropertyProposal[];
  amenities?: PropertyAmenity[];
  condoInfrastructure?: CondoInfrastructure[];
  code?: string;
  condoName?: string;
  listingType?: "sale" | "rent" | "season" | "launch";
  /* Estado de curadoria do anúncio. Só vem preenchido nos imóveis do banco: a
     página do imóvel usa para avisar o dono de que está vendo uma prévia, e não
     o anúncio no ar. Os imóveis estáticos deste arquivo não têm curadoria. */
  status?: string | null;
}

// ============================================================
// Knowledge-base off-market properties
// Generated from CONDOMINIUMS list. No photo, no specific page —
// shown on map as discoverable inventory ("sob consulta").
// ============================================================
const slugify = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

// Deterministic pseudo-random in [-1, 1] from string
const seededJitter = (seed: string, salt: number): number => {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  }
  // map to [-1, 1]
  return ((h >>> 0) % 10000) / 5000 - 1;
};

// Center: BH metro / Nova Lima axis where most condos sit
const KB_CENTER = { lat: -19.97, lng: -43.95 };
const KB_SPREAD = 0.08; // ~8km radius spread

const buildOffMarketProperty = (name: string): Property => {
  const id = `kb-${slugify(name)}`;
  const lat = KB_CENTER.lat + seededJitter(name, 1) * KB_SPREAD;
  const lng = KB_CENTER.lng + seededJitter(name, 7) * KB_SPREAD;
  const isCondoHouse = /condom|alphaville|vale|retiro|estancia|estância|quintas|villa|vila/i.test(name);
  return {
    id,
    code: id.slice(0, 12),
    title: name,
    location: `${name}, Belo Horizonte - MG`,
    city: "Belo Horizonte",
    state: "MG",
    address: name,
    price: "Sob consulta",
    priceValue: 0,
    image: noPhotoPlaceholder,
    images: [noPhotoPlaceholder],
    bedrooms: 0,
    bathrooms: 0,
    suites: 0,
    area: 0,
    landArea: 0,
    garages: 0,
    yearBuilt: 0,
    tag: "Sob consulta",
    type: isCondoHouse ? "house" : "apartamento",
    condoName: name,
    description:
      "Imóvel da nossa base de conhecimento privada. Sem ficha pública no momento — solicite informações pelo botão de contato e nosso time apresenta as oportunidades disponíveis neste endereço em até 24h.",
    features: ["Disponibilidade sob consulta", "Base privada"],
    highlights: ["Off-market", "Atendimento 24h"],
    coordinates: { lat, lng },
    views: 0,
    shares: 0,
    proposals: [],
    amenities: [],
    condoInfrastructure: [],
  };
};

export const OFF_MARKET_PROPERTIES: Property[] = CONDOMINIUMS.map(buildOffMarketProperty);

export const properties: Property[] = [
  {
    id: "alphaville-lagoa-ingleses-iii",
    code: "15778",
    title: "Casa de Alto Padrão à Venda em Alphaville Lagoa dos Ingleses — 4 Suítes, Vista para Montanhas",
    location: "Alphaville Lagoa dos Ingleses, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Alphaville Lagoa dos Ingleses III - Nova Lima",
    price: "R$ 5.980.000",
    priceValue: 5980000,
    image: alphaville1Fachada,
    images: [alphaville1Fachada, alphaville1Deck, alphaville1Gourmet],
    bedrooms: 4,
    bathrooms: 6,
    suites: 4,
    area: 464,
    landArea: 670,
    garages: 4,
    yearBuilt: 2023,
    tag: "Novo",
    type: "house",
    condoName: "Condomínio Alphaville - Lagoa dos Ingleses III",
    description: `Casa de Luxo à venda em Alphaville Lagoa dos Ingleses, Nova Lima. Área construída de 464,74 m² em terreno de 670,77 m², com 4 suítes, 6 banheiros e 4 vagas.

Implantada em terreno de esquina privilegiado, em localização estratégica próxima à portaria, esta residência de alto padrão se destaca pela arquitetura contemporânea e pelo projeto que valoriza amplitude, iluminação natural e integração dos ambientes.

O imóvel conta com 4 suítes amplas e bem distribuídas, sendo uma no pavimento térreo — ideal para hóspedes ou maior acessibilidade — e três no pavimento superior. A suíte master é um verdadeiro refúgio, com generoso closet e varanda privativa que proporciona vista deslumbrante para as montanhas.

A área social é um convite ao convívio e à sofisticação: sala espaçosa para até três ambientes, perfeitamente integrada ao espaço gourmet e à área da piscina. Lavabo complementa o ambiente com praticidade e requinte.

A garagem oferece 4 vagas, sendo 2 cobertas e 2 descobertas. No subsolo, espaço versátil de aproximadamente 80 m² em porcelanato, com amplas esquadrias em alumínio e acesso independente — ideal para salão de jogos, academia, home office ou estúdio privativo, com banheiro próprio e integração ao jardim.`,
    features: [
      "4 suítes amplas (1 no térreo)",
      "Varanda privativa na master",
      "Sala para até 3 ambientes",
      "Espaço gourmet integrado à piscina",
      "Subsolo versátil de 80 m²",
      "Vista para montanhas",
    ],
    highlights: ["MFI 88", "Walk Score 72", "Vista panorâmica"],
    coordinates: { lat: -19.9929, lng: -43.9447 },
    views: 215,
    shares: 32,
    wsiScore: 88,
    condominiumFee: 1200,
    iptu: 500,
    proposals: [],
    amenities: [
      { icon: "bed", label: "Armário banheiro" },
      { icon: "bath", label: "Box banheiro" },
      { icon: "home", label: "Área de serviço" },
      { icon: "wifi", label: "Conexão internet" },
      { icon: "mountain", label: "Vista para montanha" },
      { icon: "chef-hat", label: "Armário cozinha" },
      { icon: "door-open", label: "Closet" },
      { icon: "sun", label: "Sol da manhã" },
      { icon: "briefcase", label: "Escritório" },
      { icon: "utensils", label: "Varanda gourmet" },
      { icon: "tv", label: "TV a cabo" },
      { icon: "user", label: "DCE" },
    ],
    condoInfrastructure: [
      { label: "Churrasqueira", icon: "flame" },
      { label: "Piscina", icon: "waves" },
      { label: "Espaço Gourmet", icon: "utensils" },
      { label: "Playground", icon: "baby" },
      { label: "Portaria 24h", icon: "shield" },
      { label: "Segurança 24h", icon: "shield-check" },
      { label: "Aquec. solar", icon: "sun" },
      { label: "Gás canalizado", icon: "flame" },
    ],
  },
  {
    id: "alphaville-lagoa-ingleses-vii",
    code: "13730",
    title: "Casa Moderna com 4 Suítes, Piscina Infinita e Vista para a Lagoa — Alphaville Lagoa dos Ingleses",
    location: "Alphaville Lagoa dos Ingleses, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Alphaville Lagoa dos Ingleses VII - Nova Lima",
    price: "R$ 6.100.000",
    priceValue: 6100000,
    image: alphaville2Piscina,
    images: [alphaville2Piscina, alphaville2Escada, alphaville2Vista],
    bedrooms: 4,
    bathrooms: 6,
    suites: 4,
    area: 454,
    landArea: 526,
    garages: 3,
    yearBuilt: 2024,
    tag: "Exclusivo",
    type: "house",
    condoName: "Condomínio Alphaville - Lagoa dos Ingleses VII",
    description: `Casa de Luxo à venda em Alphaville Lagoa dos Ingleses, Nova Lima. 454 m² de área construída coberta e 526 m² de área total, incluindo deck e piscina. Projeto minimalista e atemporal assinado por Piacesi Arquitetos.

A residência conta com 4 suítes amplas, todas com ar-condicionado central, além de 3 ambientes extras — escritório, academia e DCE — totalizando 6 banheiros. Os espaços internos incluem ainda home theater e uma imponente escada escultural, um dos destaques do projeto.

A área de lazer é completa e exclusiva, com piscina de borda infinita, spa aquecido com hidromassagem e cenário único de contemplação da natureza. Paisagismo sustentável de Felipe Fontes, com espécies nativas (ipê, embaúba, jerivá) e pomar com frutas do cerrado.

Infraestrutura inteligente: aquecimento solar e pressurização de água smart, controle inteligente da piscina e spa, irrigação automatizada, reaproveitamento de água pluvial, previsão para recarga de carro elétrico e energia fotovoltaica. Garagem subterrânea com 3 vagas cobertas.`,
    features: [
      "Projeto Piacesi Arquitetos",
      "Piscina de borda infinita + spa aquecido",
      "Ar-condicionado central em todas as suítes",
      "Home theater e escada escultural",
      "Paisagismo Felipe Fontes",
      "Smart home + previsão fotovoltaica",
    ],
    highlights: ["MFI 92", "Sustentável", "Vista para a lagoa"],
    coordinates: { lat: -19.9982, lng: -43.9398 },
    views: 287,
    shares: 41,
    wsiScore: 92,
    condominiumFee: 869.58,
    iptu: 186.27,
    proposals: [],
    amenities: [
      { icon: "wind", label: "Ar condicionado" },
      { icon: "bath", label: "Box banheiro" },
      { icon: "home", label: "Área de serviço" },
      { icon: "wifi", label: "Conexão internet" },
      { icon: "mountain", label: "Vista para montanha" },
      { icon: "door-open", label: "Closet" },
      { icon: "sun", label: "Sol da manhã" },
      { icon: "utensils", label: "Varanda gourmet" },
      { icon: "waves", label: "Vista para lago" },
      { icon: "user", label: "DCE" },
    ],
    condoInfrastructure: [
      { label: "Quadra Poliesportiva", icon: "activity" },
      { label: "Salão de festas", icon: "party-popper" },
      { label: "Wifi", icon: "wifi" },
      { label: "Churrasqueira", icon: "flame" },
      { label: "Piscina", icon: "waves" },
      { label: "Quadra de Tênis", icon: "circle-dot" },
      { label: "Salão de jogos", icon: "gamepad-2" },
      { label: "Espaço Gourmet", icon: "utensils" },
      { label: "Hidromassagem", icon: "droplets" },
      { label: "Playground", icon: "baby" },
      { label: "Sauna", icon: "thermometer" },
      { label: "Academia", icon: "dumbbell" },
      { label: "Portaria 24h", icon: "shield" },
    ],
  },
  {
    id: "cobertura-jardim-mangabeiras",
    code: "1377",
    title: "Cobertura Duplex em Jardim das Mangabeiras — Vila da Serra",
    location: "Vila da Serra, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Jardim das Mangabeiras, Vila da Serra · Nova Lima/MG",
    price: "R$ 6.900.000",
    priceValue: 6900000,
    image: coberturaMangabeiras1,
    images: [coberturaMangabeiras1, coberturaMangabeiras2, coberturaMangabeiras3],
    bedrooms: 4,
    bathrooms: 6,
    suites: 3,
    area: 400,
    landArea: 0,
    garages: 4,
    yearBuilt: 2024,
    tag: "Cobertura",
    type: "penthouse",
    condoName: "Absoluto",
    description: `Cobertura duplex de alto padrão com 400 m² de área construída, 4 quartos (1 reversível), 6 banheiros e 4 vagas com ponto de recarga elétrica.

2º nível: Terraço com piscina e gourmet, suíte, lavabo, home office e elevador. 1º nível: Sala para 2 ambientes, varanda gourmet, 3 suítes — destaque para a master com hidro, closet e varanda com vista deslumbrante para as montanhas — 2 semi-suítes, cozinha, lavanderia e DCE.

Lazer premium do condomínio Absoluto: parrilla, academia moderna, salão de festas sofisticado, sauna, salão de jogos, brinquedoteca, espaço gourmet, quadra de tênis de saibro, quadra poliesportiva e piscina aquecida com raia de 25 m e borda infinita.`,
    features: [
      "Cobertura duplex 400 m²",
      "Suíte master com hidro e closet",
      "Terraço com piscina e gourmet",
      "Elevador privativo",
      "4 vagas cobertas com recarga elétrica",
      "Vista panorâmica para montanhas",
    ],
    highlights: ["MFI 95", "Vista deslumbrante", "Lazer premium"],
    coordinates: { lat: -19.9712, lng: -43.9625 },
    views: 412,
    shares: 58,
    wsiScore: 95,
    condominiumFee: 2500,
    iptu: 1,
    proposals: [],
    amenities: [
      { icon: "bath", label: "Hidromassagem master" },
      { icon: "door-open", label: "Closet" },
      { icon: "utensils", label: "Varanda gourmet" },
      { icon: "mountain", label: "Vista para montanha" },
      { icon: "briefcase", label: "Home office" },
      { icon: "user", label: "DCE" },
      { icon: "home", label: "Lavabo" },
      { icon: "zap", label: "Recarga elétrica" },
    ],
    condoInfrastructure: [
      { label: "Piscina aquecida 25m", icon: "waves" },
      { label: "Borda infinita", icon: "waves" },
      { label: "Academia", icon: "dumbbell" },
      { label: "Sauna", icon: "thermometer" },
      { label: "Salão de festas", icon: "party-popper" },
      { label: "Salão de jogos", icon: "gamepad-2" },
      { label: "Brinquedoteca", icon: "baby" },
      { label: "Espaço Gourmet", icon: "utensils" },
      { label: "Parrilla", icon: "flame" },
      { label: "Quadra de Tênis", icon: "circle-dot" },
      { label: "Quadra Poliesportiva", icon: "activity" },
      { label: "Portaria 24h", icon: "shield" },
    ],
  },
  {
    id: "vale-cristais-aluguel-12578",
    code: "12578",
    title: "Linda Casa no Condomínio Vale dos Cristais — 5 Suítes, 750m² · Aluguel",
    location: "Vale dos Cristais, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Vale dos Cristais, Nova Lima · MG",
    price: "R$ 30.000/mês",
    priceValue: 30000,
    image: valeCristaisAluguel,
    images: [valeCristaisAluguel],
    bedrooms: 5,
    bathrooms: 6,
    suites: 5,
    area: 750,
    landArea: 1250,
    garages: 6,
    yearBuilt: 2020,
    tag: "Aluguel",
    type: "house",
    condoName: "Vale dos Cristais — Nascentes",
    description: `Linda casa no Condomínio Vale dos Cristais, 750m² de área construída em terreno de 1.250m².

Primeiro pavimento: sala para 2 ambientes com pé direito duplo, lareira, sistema exclusivo de home theater, lavabo e cozinha americana.

Segundo pavimento: 4 suítes (1 máster com 2 closets individuais e hidromassagem + 3 suítes comuns).

Área de lazer: espaço gourmet integrado, piscina aquecida e academia. Aquecimento solar, sistema de irrigação automático com armazenamento de água e geração de energia fotovoltaica.`,
    features: [
      "5 quartos / 5 suítes",
      "Piscina aquecida e academia",
      "Espaço gourmet integrado",
      "Energia fotovoltaica + aquec. solar",
      "Pé-direito duplo com lareira",
      "Home theater exclusivo",
    ],
    highlights: ["Aluguel premium", "Vale dos Cristais", "750 m²"],
    coordinates: { lat: -19.9851, lng: -43.9538 },
    views: 168,
    shares: 22,
    wsiScore: 90,
    condominiumFee: 3366,
    iptu: 560,
    proposals: [],
    amenities: [
      { icon: "bed", label: "Armário banheiro" },
      { icon: "home", label: "Área de serviço" },
      { icon: "home", label: "Lavabo" },
      { icon: "chef-hat", label: "Armário cozinha" },
      { icon: "door-open", label: "Armário quarto" },
      { icon: "utensils", label: "Varanda gourmet" },
    ],
    condoInfrastructure: [
      { label: "Aquec. solar", icon: "sun" },
      { label: "Churrasqueira", icon: "flame" },
      { label: "Piscina", icon: "waves" },
      { label: "Portaria 24h", icon: "shield" },
    ],
  },
  {
    id: "alphaville-lagoa-ingleses-vi",
    code: "12268",
    title: "Casa de Alto Padrão com Vista Definitiva para a Lagoa e Mata — Alphaville Lagoa dos Ingleses VI",
    location: "Alphaville Lagoa dos Ingleses, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Alphaville Lagoa dos Ingleses VI · Nova Lima/MG",
    price: "R$ 4.250.000",
    priceValue: 4250000,
    image: alphavilleVi,
    images: [alphavilleVi],
    bedrooms: 4,
    bathrooms: 5,
    suites: 4,
    area: 480,
    landArea: 549.42,
    garages: 2,
    yearBuilt: 2024,
    tag: "Vista para Lagoa",
    type: "house",
    condoName: "Condomínio Alphaville — Lagoa dos Ingleses VI",
    description: `Projeto assinado pela renomada DHAR Arquitetura, esta residência contemporânea combina tecnologia, sofisticação e integração com a natureza. Localizada em rua sem saída, oferece vista definitiva para a mata e a Lagoa dos Ingleses, garantindo privacidade e exclusividade.

4 amplas suítes com closet, destaque para a master com varanda privativa e banheira de imersão em sandstone. Esquadrias Aludesing com persianas eletrônicas blackout e automação Sonoff R4 — controle por celular, tablet ou voz.

Internet de alta velocidade com Wi-Fi 6 embutido em todos os andares. Bancadas em travertino romano (Directa Pedras) nos banhos. Cozinha integrada à sala de jantar com louçaria e despensa, bancadas em granito marrom imperial escovado.

Área gourmet com churrasqueira híbrida (carvão e gás) integrada ao quintal gramado. Escritório, DCE completa, área de serviço e garagem coberta para 2 carros com infraestrutura para wallbox. Energia fotovoltaica implementada antes da mudança da lei — maior economia.`,
    features: [
      "Projeto DHAR Arquitetura",
      "Vista definitiva para a lagoa e mata",
      "Master com banheira de imersão em sandstone",
      "Automação Sonoff R4 + Wi-Fi 6",
      "Persianas blackout eletrônicas",
      "Energia fotovoltaica (geração antiga)",
    ],
    highlights: ["DHAR Arquitetura", "Vista para Lagoa", "Smart Home"],
    coordinates: { lat: -19.9954, lng: -43.9421 },
    views: 198,
    shares: 28,
    wsiScore: 91,
    condominiumFee: 1250,
    iptu: 166,
    proposals: [],
    amenities: [
      { icon: "bath", label: "Box banheiro" },
      { icon: "home", label: "Despensa" },
      { icon: "home", label: "Área de serviço" },
      { icon: "home", label: "Lavabo" },
      { icon: "wifi", label: "Conexão internet" },
      { icon: "mountain", label: "Vista para montanha" },
      { icon: "door-open", label: "Closet" },
      { icon: "briefcase", label: "Escritório" },
      { icon: "waves", label: "Vista para lago" },
      { icon: "user", label: "DCE" },
    ],
    condoInfrastructure: [
      { label: "Aquec. solar", icon: "sun" },
      { label: "Segurança 24h", icon: "shield-check" },
      { label: "Gramado", icon: "trees" },
      { label: "Quintal", icon: "trees" },
      { label: "Portaria 24h", icon: "shield" },
      { label: "Salão de festas", icon: "party-popper" },
      { label: "Churrasqueira", icon: "flame" },
      { label: "Espaço Gourmet", icon: "utensils" },
      { label: "Hidromassagem", icon: "droplets" },
      { label: "Playground", icon: "baby" },
    ],
  },
  {
    id: "alphaville-lagoa-ingleses-vii-13012",
    code: "13012",
    title: "5 Quartos, Piscina com Spa e Gourmet Integrado — Vista para Lagoa, Alphaville VII",
    location: "Alphaville Lagoa dos Ingleses, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Alphaville Lagoa dos Ingleses VII · Nova Lima/MG",
    price: "R$ 7.500.000",
    priceValue: 7500000,
    image: alphavilleVii,
    images: [alphavilleVii],
    bedrooms: 5,
    bathrooms: 6,
    suites: 3,
    area: 553.95,
    landArea: 638.16,
    garages: 4,
    yearBuilt: 2024,
    tag: "Premium",
    type: "house",
    condoName: "Condomínio Alphaville — Lagoa dos Ingleses VII",
    description: `Casa moderna com integração de ambientes e acabamento de alto padrão. 5 quartos (2 semi-suítes e 4 com varanda). Suíte master com closet duplo, varanda e banheiro com banheira, duas duchas e duas cubas.

Sala para 2 ambientes com lareira e pé-direito de 7 metros, lavabo e cozinha com ilha integrada ao gourmet externo. Área de lazer com piscina, spa e cascata, sauna, churrasqueira e banheiro de apoio. Automação completa, ar-condicionado em todos os quartos e marcenaria planejada.

Terreno de 680m² · 553m² construídos · 140m² de área de piscina. Porcelanato Portinari 1,20m, preparação para elevador, despensa e DCE completa.`,
    features: [
      "5 quartos · master com closet duplo",
      "Piscina com spa e cascata",
      "Pé-direito duplo de 7 metros",
      "Sauna com acesso à piscina",
      "Automação completa + venezianas automatizadas",
      "Ar-condicionado em todos os quartos",
    ],
    highlights: ["Vista para Lagoa", "Piscina com Spa", "Automação total"],
    coordinates: { lat: -19.9961, lng: -43.9405 },
    views: 312,
    shares: 47,
    wsiScore: 94,
    condominiumFee: 896,
    iptu: 0,
    proposals: [],
    amenities: [
      { icon: "wind", label: "Ar condicionado" },
      { icon: "bed", label: "Armário banheiro" },
      { icon: "bath", label: "Box banheiro" },
      { icon: "home", label: "Despensa" },
      { icon: "home", label: "Lavabo" },
      { icon: "chef-hat", label: "Armário cozinha" },
      { icon: "door-open", label: "Closet" },
      { icon: "waves", label: "Vista para lago" },
      { icon: "user", label: "DCE" },
      { icon: "flame", label: "Lareira" },
    ],
    condoInfrastructure: [
      { label: "Aquec. solar", icon: "sun" },
      { label: "Jardim", icon: "trees" },
      { label: "Segurança 24h", icon: "shield-check" },
      { label: "Circuito TV", icon: "video" },
      { label: "Portaria 24h", icon: "shield" },
      { label: "Churrasqueira", icon: "flame" },
      { label: "Piscina", icon: "waves" },
      { label: "Hidromassagem", icon: "droplets" },
      { label: "Sauna", icon: "thermometer" },
    ],
  },
  {
    id: "tribeca-vila-da-serra",
    code: "13862",
    title: "Apartamento de 84m², 2 Suítes, Lavabo e 2 Vagas — Vila da Serra, Nova Lima",
    location: "Vila da Serra, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Vila da Serra, Nova Lima",
    price: "R$ 1.590.000",
    priceValue: 1590000,
    image: tribeca1,
    images: [tribeca1, tribeca2],
    bedrooms: 2,
    bathrooms: 2,
    suites: 2,
    area: 84,
    landArea: 82,
    garages: 2,
    yearBuilt: 2022,
    tag: "Destaque",
    type: "apartment",
    condoName: "Tribeca",
    description: `Apartamento de 84m², 2 suítes, lavabo e 2 vagas de garagem à venda no Vila da Serra - Nova Lima/MG.

Cozinha planejada integrada com varanda gourmet, sala de jantar, área de serviço, torre com micro-ondas, forno e lava-louças Brastemp Gourmand inox, geladeira LG inox, armários embutidos com acabamento painel cinex, fogão por indução Brastemp Gourmand, bancada em granito, coifa redonda inox Tramontina e lava-e-seca Samsung inox.

Sala integrada com varanda gourmet, painel movie com TV embutida 2,4x1,0 (comando de voz), sofá com 12 almofadas, rack e aparador em laca brilhante, mesa em laca com vidro e 4 cadeiras, espelho 15mm bizotado, luminárias Templus e textura marmorato nas paredes da sala, varanda gourmet e cozinha. Lavabo com pia esculpida em porcelanato, espelho integrado, papel de parede e iluminação LED.

Área de lazer: espaço gourmet, grill gourmet, academia equipada, piscina coberta com raia, spa, sauna, piscina descoberta com prainha, gazebo e praça da fogueira.`,
    features: ["2 suítes", "Lavabo", "Varanda gourmet", "Cozinha planejada", "2 vagas", "Vista para montanha"],
    highlights: ["Vila da Serra", "Lazer completo", "Acabamento premium"],
    coordinates: { lat: -19.9716, lng: -43.9512 },
    views: 0,
    shares: 0,
    wsiScore: 86,
    condominiumFee: 420,
    iptu: 41,
    proposals: [],
    amenities: [
      { icon: "bed", label: "Armário banheiro" },
      { icon: "bath", label: "Box banheiro" },
      { icon: "home", label: "Área de serviço" },
      { icon: "home", label: "Lavabo" },
      { icon: "mountain", label: "Vista para montanha" },
      { icon: "chef-hat", label: "Armário cozinha" },
      { icon: "door-open", label: "Armário quarto" },
    ],
    condoInfrastructure: [
      { label: "Portaria 24h", icon: "shield" },
      { label: "Academia", icon: "dumbbell" },
      { label: "Piscina", icon: "waves" },
      { label: "Espaço Gourmet", icon: "utensils" },
      { label: "Sauna", icon: "thermometer" },
      { label: "Hidromassagem", icon: "droplets" },
      { label: "Salão de festas", icon: "party-popper" },
      { label: "Quadra Poliesportiva", icon: "trophy" },
      { label: "Playground", icon: "baby" },
      { label: "Churrasqueira", icon: "flame" },
      { label: "Gás canalizado", icon: "flame" },
    ],
  },
  {
    id: "santa-lucia-vert-fbr",
    code: "11614",
    title: "Apartamento 3 Quartos, 1 Suíte e 2 Vagas — Santa Lúcia, Belo Horizonte",
    location: "Santa Lúcia, Belo Horizonte - MG",
    city: "Belo Horizonte",
    state: "MG",
    address: "Santa Lúcia, Belo Horizonte",
    price: "R$ 1.924.614",
    priceValue: 1924614.66,
    image: santaLucia1,
    images: [santaLucia1, santaLucia2],
    bedrooms: 3,
    bathrooms: 3,
    suites: 1,
    area: 116.11,
    landArea: 2670,
    garages: 2,
    yearBuilt: 2027,
    tag: "Lançamento",
    type: "apartment",
    condoName: "Vert + FBR Santa Lúcia",
    description: `A Vert Construtora e a FBR Incorporadora se uniram em um projeto inovador, com localização privilegiada no Santa Lúcia. Apartamentos com varanda iluminada naturalmente e vista panorâmica.

Apartamentos de 3 e 4 quartos, todos com terraço externo. 2 e 3 vagas de garagem e lazer completo: piscina, sauna, sala de massagem, gourmet, academia, espaço kids, playground, mini quadra, bicicletário, espaço pet e espaço fogo. Apenas 22 unidades, 2 por andar.

Guarita com eclusa, áreas comuns decoradas e equipadas, prainha, espaço kids externo, esquadria de alumínio, pet place, entrada para entregadores, bicicletário, praça do fogo, gás canalizado, acesso por reconhecimento facial, espaço de massagem, coworking, sauna, paisagismo, hall de entrada, infraestrutura para automação residencial, CFTV, deck molhado e lockers para delivery.

14 andares · 2 unidades por andar · 115,94 a 158,95 m² · 3 a 4 quartos · 2 a 3 vagas · Entrega: 30/11/2027 · Medidor individualizado de água e gás · Taxa de enxoval R$ 60.000.`,
    features: ["3 quartos", "1 suíte", "Terraço externo", "Vista panorâmica", "Lazer completo", "Reconhecimento facial"],
    highlights: ["Lançamento Vert + FBR", "Apenas 22 unidades", "Entrega 2027"],
    coordinates: { lat: -19.9489, lng: -43.9412 },
    views: 0,
    shares: 0,
    wsiScore: 89,
    condominiumFee: 1200,
    iptu: 0,
    proposals: [],
    amenities: [
      { icon: "home", label: "Água individual" },
      { icon: "flame", label: "Gás canalizado" },
      { icon: "trees", label: "Jardim" },
      { icon: "flame", label: "Aquec. gás" },
      { icon: "video", label: "Circuito TV" },
    ],
    condoInfrastructure: [
      { label: "Academia", icon: "dumbbell" },
      { label: "Piscina", icon: "waves" },
      { label: "Sala Massagem", icon: "heart" },
      { label: "Sauna", icon: "thermometer" },
      { label: "Espaço Gourmet", icon: "utensils" },
      { label: "Playground", icon: "baby" },
      { label: "Pet Place", icon: "paw-print" },
      { label: "Coworking", icon: "briefcase" },
    ],
  },
  {
    id: "alphaville-lagoa-ingleses-vii-luxo",
    code: "12141",
    title: "Casa de Luxo com 4 Suítes e Vista Privilegiada para a Lagoa — Alphaville Lagoa dos Ingleses",
    location: "Alphaville Lagoa dos Ingleses, Nova Lima - MG",
    city: "Nova Lima",
    state: "MG",
    address: "Alphaville Lagoa dos Ingleses VII, Nova Lima",
    price: "R$ 4.690.000",
    priceValue: 4690000,
    image: alphavilleLagoa1,
    images: [alphavilleLagoa1, alphavilleLagoa2],
    bedrooms: 4,
    bathrooms: 6,
    suites: 4,
    area: 441,
    landArea: 537.71,
    garages: 4,
    yearBuilt: 2023,
    tag: "Exclusivo",
    type: "house",
    condoName: "Condomínio Alphaville - Lagoa dos Ingleses VII",
    description: `Casa de Luxo à Venda em Alphaville Lagoa dos Ingleses – Nova Lima | Vista para Lagoa | 4 Suítes | Piscina Infinita.
Área construída 441 m² · 4 suítes · 6 banheiros · 2 vagas cobertas.

Arquitetura contemporânea com ambientes amplos e integrados, vista privilegiada para a Lagoa dos Ingleses. Ampla sala para 3 ambientes com pé-direito duplo, proporcionando sofisticação e excelente iluminação natural. Cozinha americana integrada com ilha em granito, torre quente, eletrodomésticos embutidos, despensa, marcenaria planejada e passa-prato para o espaço gourmet.

Destaques: 4 suítes amplas com closet, 6 banheiros, vista para a Lagoa, acabamento de alto padrão, arquitetura contemporânea, piscina de borda infinita com vista para a Lagoa, espaço gourmet completo, churrasqueira, cooktop, bancada em granito, forro em madeira ripada, deck em madeira e varandas amplas.`,
    features: [
      "4 suítes com closet",
      "Piscina de borda infinita",
      "Vista para a Lagoa dos Ingleses",
      "Pé-direito duplo",
      "Espaço gourmet completo",
      "Forro em madeira ripada",
    ],
    highlights: ["Vista para Lagoa", "Piscina infinita", "Alto padrão"],
    coordinates: { lat: -19.9982, lng: -43.9398 },
    views: 0,
    shares: 0,
    wsiScore: 93,
    condominiumFee: 830,
    iptu: 0,
    proposals: [],
    amenities: [
      { icon: "wind", label: "Ar condicionado" },
      { icon: "bed", label: "Armário banheiro" },
      { icon: "bath", label: "Box banheiro" },
      { icon: "home", label: "Despensa" },
      { icon: "home", label: "Lavabo" },
      { icon: "wifi", label: "Conexão internet" },
      { icon: "mountain", label: "Vista para montanha" },
      { icon: "door-open", label: "Closet" },
      { icon: "utensils", label: "Varanda gourmet" },
      { icon: "waves", label: "Vista para lago" },
      { icon: "flame", label: "Lareira" },
    ],
    condoInfrastructure: [
      { label: "Aquec. solar", icon: "sun" },
      { label: "Gás canalizado", icon: "flame" },
      { label: "Jardim", icon: "trees" },
      { label: "Portaria 24h", icon: "shield" },
      { label: "Segurança 24h", icon: "shield-check" },
      { label: "Academia", icon: "dumbbell" },
      { label: "Quadra Poliesportiva", icon: "trophy" },
      { label: "Quadra Tênis", icon: "circle" },
      { label: "Salão de festas", icon: "party-popper" },
      { label: "Churrasqueira", icon: "flame" },
      { label: "Piscina", icon: "waves" },
      { label: "Espaço Gourmet", icon: "utensils" },
      { label: "Hidromassagem", icon: "droplets" },
      { label: "Playground", icon: "baby" },
      { label: "Sauna", icon: "thermometer" },
    ],
  },
  {
    id: "terreno-condados-da-lagoa",
    code: "1441",
    title: "Terreno de 3.000 m² com Vista para a Mata — Condados da Lagoa, Lagoa Santa",
    location: "Condomínio Condados da Lagoa, Lagoa Santa - MG",
    city: "Lagoa Santa",
    state: "MG",
    address: "Condomínio Condados da Lagoa, Lagoa Santa",
    price: "R$ 2.500.000",
    priceValue: 2500000,
    image: condadosLagoa1,
    images: [condadosLagoa1, condadosLagoa2],
    bedrooms: 0,
    bathrooms: 0,
    suites: 0,
    area: 3000,
    landArea: 3000,
    garages: 0,
    yearBuilt: 0,
    tag: "Investimento",
    type: "land",
    condoName: "Condomínio Condados da Lagoa",
    description: `Terreno localizado no Condomínio Condados da Lagoa. São 3.000 m² de terreno com vista para a mata e localização privilegiada no condomínio. Ótimo para investimento.`,
    features: ["3.000 m² de terreno", "Vista para a mata", "Localização privilegiada", "Condomínio fechado"],
    highlights: ["3.000 m²", "Vista para mata", "Investimento"],
    coordinates: { lat: -19.6275, lng: -43.8910 },
    views: 0,
    shares: 0,
    wsiScore: 80,
    condominiumFee: 1000,
    iptu: 200,
    proposals: [],
    amenities: [],
    condoInfrastructure: [
      { label: "Portaria 24h", icon: "shield" },
      { label: "Segurança 24h", icon: "shield-check" },
      { label: "Jardim", icon: "trees" },
    ],
  },
  ...OFF_MARKET_PROPERTIES,
];

export const getPropertyById = (id: string): Property | undefined => {
  return properties.find((p) => p.id === id);
};

export const getFeaturedProperties = (count: number = 3): Property[] => {
  return properties.slice(0, count);
};

export const filterProperties = (filters: {
  priceRange?: [number, number];
  propertyType?: string;
  bedrooms?: string;
  area?: string;
  location?: string;
}): Property[] => {
  return properties.filter((property) => {
    if (filters.priceRange) {
      const [min, max] = filters.priceRange;
      if (property.priceValue < min || property.priceValue > max) return false;
    }
    if (filters.propertyType && filters.propertyType !== "all") {
      if (property.type !== filters.propertyType) return false;
    }
    if (filters.bedrooms && filters.bedrooms !== "any") {
      const minBedrooms = parseInt(filters.bedrooms);
      if (property.bedrooms < minBedrooms) return false;
    }
    if (filters.area && filters.area !== "any") {
      const minArea = parseInt(filters.area);
      if (property.area < minArea) return false;
    }
    if (filters.location) {
      const loc = filters.location.toLowerCase();
      if (!property.location.toLowerCase().includes(loc) && !property.city.toLowerCase().includes(loc)) return false;
    }
    return true;
  });
};
