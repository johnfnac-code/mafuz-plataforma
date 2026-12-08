/**
 * Imagens das vitrines do Studio. Começam com a imagem da marca e são trocadas
 * pelas capas reais do estoque da MAFUZ assim que o catálogo carrega
 * (preencherCapasDoStudio).
 */
const PADRAO = "/og-mafuz.jpg";
export const DEMO_IMG: Record<"aptInterior" | "heroTwilight" | "heroApartment" | "villa" | "garden" | "sion" | "savassi" | "heroVilaSerra", string> = {
  aptInterior: PADRAO, heroTwilight: PADRAO, heroApartment: PADRAO, villa: PADRAO, garden: PADRAO, sion: PADRAO, savassi: PADRAO, heroVilaSerra: PADRAO,
};
export function preencherCapasDoStudio(capas: string[]) {
  const chaves = Object.keys(DEMO_IMG) as (keyof typeof DEMO_IMG)[];
  chaves.forEach((k, i) => { if (capas[i]) DEMO_IMG[k] = capas[i]; });
}
