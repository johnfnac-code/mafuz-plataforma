// Opções selecionáveis para cadastro de leads — alinhadas à base de conhecimento do projeto
export const PROPERTY_TYPE_OPTIONS = [
  { value: "apartment", label: "Apartamento" },
  { value: "house", label: "Casa" },
  { value: "penthouse", label: "Cobertura" },
  { value: "land", label: "Terreno / Lote" },
  { value: "commercial", label: "Comercial / Sala" },
  { value: "rural", label: "Rural / Fazenda" },
  { value: "launch", label: "Lançamento" },
] as const;

// Regiões e bairros com presença ativa da marca (BH + Nova Lima + Lagoa Santa)
export const REGION_OPTIONS = [
  { value: "Alphaville Lagoa dos Ingleses", label: "Alphaville — Nova Lima" },
  { value: "Vila da Serra", label: "Vila da Serra — Nova Lima" },
  { value: "Vale dos Cristais", label: "Vale dos Cristais — Nova Lima" },
  { value: "Condados da Lagoa", label: "Condados da Lagoa — Lagoa Santa" },
  { value: "Santa Lúcia", label: "Santa Lúcia — BH" },
  { value: "Lourdes", label: "Lourdes — BH" },
  { value: "Savassi", label: "Savassi — BH" },
  { value: "Funcionários", label: "Funcionários — BH" },
  { value: "Belvedere", label: "Belvedere — BH" },
  { value: "Sion", label: "Sion — BH" },
  { value: "Mangabeiras", label: "Mangabeiras — BH" },
  { value: "São Bento", label: "São Bento — BH" },
  { value: "Buritis", label: "Buritis — BH" },
  { value: "Anchieta", label: "Anchieta — BH" },
  { value: "Serra", label: "Serra — BH" },
  { value: "Cidade Nova", label: "Cidade Nova — BH" },
  { value: "Outra", label: "Outra região" },
] as const;

export const BUDGET_OPTIONS = [
  { value: "Até R$ 500K", label: "Até R$ 500.000" },
  { value: "R$ 500K - 1M", label: "R$ 500.000 — 1.000.000" },
  { value: "R$ 1M - 2M", label: "R$ 1.000.000 — 2.000.000" },
  { value: "R$ 2M - 5M", label: "R$ 2.000.000 — 5.000.000" },
  { value: "R$ 5M - 10M", label: "R$ 5.000.000 — 10.000.000" },
  { value: "Acima de R$ 10M", label: "Acima de R$ 10.000.000" },
] as const;
