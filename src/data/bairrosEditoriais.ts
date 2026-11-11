/**
 * Páginas editoriais de bairro. Números com fonte e data; nada inventado.
 * Fontes consultadas em setembro de 2026:
 *  - Loft, "Onde morar" (preço do m² e faixas de preço/condomínio);
 *  - MySide, guias de bairro de Nova Lima;
 *  - Associação Geral Alphaville (dados do empreendimento).
 */
export type BairroEditorial = {
  slug: string;
  nome: string;
  cidade: string;
  busca: string;
  chamada: string;
  texto: string[];
  numeros: { valor: string; rotulo: string }[];
  vizinhanca: { tema: "saude" | "educacao" | "compras" | "natureza" | "lazer" | "seguranca" | "acesso"; titulo: string; texto: string }[];
  fontes: { nome: string; url: string }[];
};

export const BAIRROS_EDITORIAIS: BairroEditorial[] = [
  {
    slug: "vila-da-serra",
    nome: "Vila da Serra",
    cidade: "Nova Lima",
    busca: "Vila da Serra",
    chamada: "O bairro onde a Mafuz nasceu.",
    texto: [
      "Colado ao Belvedere e a cerca de 10 km do centro de Belo Horizonte, o Vila da Serra cresceu a partir dos anos 2000, quando as grandes construtoras chegaram a Nova Lima. O desenho urbano foi pensado para crescer sem perder o verde: a Mata do Jambreiro e a Serra do Curral continuam no horizonte.",
      "Hoje o bairro reúne torres residenciais de alto padrão, a Alameda Oscar Niemeyer revitalizada e o Concórdia Corporate. É também a casa da Mafuz: Fernando Mafuz mora no Vila da Serra desde 2006 e acompanhou cada fase dessa transformação.",
    ],
    numeros: [
      { valor: "R$ 13,6 mil", rotulo: "preço médio do m² · Loft, set/2026" },
      { valor: "10 km", rotulo: "do centro de Belo Horizonte" },
      { valor: "R$ 820 a 2,7 mil", rotulo: "condomínio mensal · Loft" },
      { valor: "30%", rotulo: "do IPTU de Nova Lima vem do eixo Vila da Serra, Vale do Sereno e Vale dos Cristais · MySide" },
    ],
    vizinhanca: [
      { tema: "saude", titulo: "Saúde", texto: "Hospital Vila da Serra, Biocor e Mater Dei a poucos minutos." },
      { tema: "educacao", titulo: "Educação", texto: "Fundação Torino e Faculdade Milton Campos no próprio bairro." },
      { tema: "compras", titulo: "Compras", texto: "BH Shopping e a Alameda Oscar Niemeyer, com restaurantes e serviços." },
      { tema: "natureza", titulo: "Natureza", texto: "Mata do Jambreiro ao lado e vista para a Serra do Curral; clima mais fresco que o de BH." },
      { tema: "acesso", titulo: "Acesso", texto: "MG-030 e BR-356 ligam o bairro à zona sul de BH e ao restante de Nova Lima." },
    ],
    fontes: [
      { nome: "Loft · Vila da Serra", url: "https://loft.com.br/onde-morar/mg/nova-lima/vila-da-serra/B6DB3F72" },
      { nome: "MySide · Guia do Vila da Serra", url: "https://myside.com.br/guia-belo-horizonte/vila-da-serra-nova-lima-mg" },
    ],
  },
  {
    slug: "vale-do-sereno",
    nome: "Vale do Sereno",
    cidade: "Nova Lima",
    busca: "Vale do Sereno",
    chamada: "Verde, silêncio e o m² mais alto da região.",
    texto: [
      "Antiga Fazenda Rabelo, o Vale do Sereno ganhou esse nome em 1979 e viveu seu grande ciclo de construção a partir dos anos 2000. A Alameda Oscar Niemeyer marca a divisa com o Vila da Serra; do outro lado, a Mata do Jambreiro protege o bairro.",
      "O desenho é o de um bairro de quinze minutos: comércio, saúde e parques ao alcance de uma caminhada, com o Parque Jardim das Águas, de mais de 500 mil m², e trilhas com mais de 2 km.",
    ],
    numeros: [
      { valor: "R$ 15,8 mil", rotulo: "preço médio do m² · Loft, set/2026" },
      { valor: "R$ 1,6 a 7 mi", rotulo: "faixa de preço dos imóveis · Loft" },
      { valor: "500 mil m²", rotulo: "Parque Jardim das Águas" },
      { valor: "10 km", rotulo: "do centro de Belo Horizonte" },
    ],
    vizinhanca: [
      { tema: "natureza", titulo: "Natureza", texto: "Parque Jardim das Águas e trilhas na borda da Mata do Jambreiro." },
      { tema: "compras", titulo: "Compras", texto: "Serena Mall e Portal Nova Lima Mall, com mercado, farmácias e restaurantes." },
      { tema: "saude", titulo: "Saúde", texto: "Acesso rápido ao Mater Dei e aos hospitais do Vila da Serra." },
      { tema: "seguranca", titulo: "Segurança", texto: "Patrulhamento 24 horas com câmeras de monitoramento." },
      { tema: "acesso", titulo: "Acesso", texto: "Pela MG-030, a poucos minutos do Belvedere e da zona sul de BH." },
    ],
    fontes: [
      { nome: "Loft · Vale do Sereno", url: "https://loft.com.br/onde-morar/mg/nova-lima/vale-do-sereno/F90655F0" },
      { nome: "MySide · Guia do Vale do Sereno", url: "https://myside.com.br/guia-belo-horizonte/vale-do-sereno-nova-lima-mg" },
    ],
  },
  {
    slug: "alphaville-lagoa-dos-ingleses",
    nome: "Alphaville Lagoa dos Ingleses",
    cidade: "Nova Lima",
    busca: "Alphaville",
    chamada: "Casa, lago e tempo livre.",
    texto: [
      "Lançado em 1999, o Alphaville Lagoa dos Ingleses ocupa cerca de 6,4 milhões de m² às margens da lagoa formada nos anos 1930. São sete residenciais com perto de 2.500 lotes e cerca de 9 mil moradores.",
      "É o endereço de quem quer casa com quintal sem abrir mão de estrutura: escola, clube náutico, hotel, centro comercial com mais de cem lojas e o padrão urbanístico Alphaville, com regras de construção e áreas verdes preservadas.",
    ],
    numeros: [
      { valor: "R$ 9,6 mil", rotulo: "preço médio do m² · Loft, set/2026" },
      { valor: "6,4 mi m²", rotulo: "de área total do empreendimento" },
      { valor: "2.500", rotulo: "lotes em sete residenciais" },
      { valor: "9 mil", rotulo: "moradores (estimativa 2023)" },
    ],
    vizinhanca: [
      { tema: "educacao", titulo: "Educação", texto: "Colégio Batista Mineiro dentro do complexo." },
      { tema: "lazer", titulo: "Lazer", texto: "Minas Tênis Náutico Clube e a Lagoa dos Ingleses para esportes a vela e remo." },
      { tema: "compras", titulo: "Compras", texto: "Centro comercial com 101 lojas e 129 salas, além das áreas comerciais dos residenciais." },
      { tema: "seguranca", titulo: "Padrão Alphaville", texto: "Portarias, controle de obras e regras de ocupação que preservam o verde." },
      { tema: "acesso", titulo: "Acesso", texto: "Pela BR-040, com hotel Transamérica e Fundação Dom Cabral na vizinhança." },
    ],
    fontes: [
      { nome: "Loft · Alphaville Lagoa dos Ingleses", url: "https://loft.com.br/onde-morar/mg/nova-lima/alphaville-lagoa-dos-ingleses/15DAC316" },
      { nome: "Associação Geral Alphaville · O empreendimento", url: "https://alphavillemg.com.br/empreendimento/" },
    ],
  },
];

export const bairroEditorial = (slug?: string) => BAIRROS_EDITORIAIS.find((b) => b.slug === slug) || null;
