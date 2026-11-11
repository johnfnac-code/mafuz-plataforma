// Especialidades do corretor — fonte única.
//
// Antes cada tela tinha a sua lista: o wizard de onboarding oferecia 9 opções
// ("residential", "luxury", "land"…), o editor de perfil oferecia 4 com outros
// valores ("luxury_residential"), e os rótulos de exibição conheciam só essas 4.
// Resultado: quem escolhia "Terrenos" no cadastro aparecia sem especialidade na
// vitrine, e "Alto padrão" era gravado com dois códigos diferentes conforme a
// tela. Uma lista só resolve os dois.

export interface BrokerSpecialty {
  value: string;
  label: string;
}

export const BROKER_SPECIALTIES: BrokerSpecialty[] = [
  { value: "residential", label: "Imóveis residenciais" },
  { value: "launches", label: "Lançamentos (na planta)" },
  { value: "luxury_residential", label: "Alto padrão / luxo" },
  { value: "commercial", label: "Imóveis comerciais" },
  { value: "land", label: "Terrenos e loteamentos" },
  { value: "investment", label: "Investimento / renda" },
  { value: "industrial", label: "Industriais e logísticos" },
  { value: "rural", label: "Imóveis rurais" },
];

export const SPECIALTY_LABELS: Record<string, string> = Object.fromEntries(
  BROKER_SPECIALTIES.map((s) => [s.value, s.label]),
);

/**
 * Códigos gravados por versões antigas do wizard. "luxury" e "luxury_residential"
 * sempre significaram a mesma coisa — o banco tem os dois. Normalizar na leitura
 * evita ter que migrar linha por linha e evita duplicar o chip na tela.
 */
const LEGACY_ALIASES: Record<string, string> = {
  luxury: "luxury_residential",
};

export const canonicalSpecialty = (value: string): string =>
  LEGACY_ALIASES[value] ?? value;

/** Rótulo de exibição. Cai no próprio código quando é "other:<texto livre>". */
export const specialtyLabel = (value: string): string => {
  const canonical = canonicalSpecialty(value);
  if (SPECIALTY_LABELS[canonical]) return SPECIALTY_LABELS[canonical];
  // "other:Imóveis de temporada" — o wizard antigo gravava assim.
  if (canonical.startsWith("other:")) return canonical.slice(6);
  return canonical;
};

/**
 * Lista de especialidades de um corretor, a partir das duas colunas.
 * `specialties` (array) é a fonte nova; `specialty` (texto) é o que as telas
 * antigas gravavam e o que a vitrine ainda lê. Ler as duas mantém o perfil
 * completo mesmo antes de o corretor reabrir o cadastro e salvar de novo.
 */
export const readSpecialties = (
  specialties: string[] | null | undefined,
  specialty: string | null | undefined,
): string[] => {
  const list = (specialties?.length ? specialties : specialty ? [specialty] : [])
    .map(canonicalSpecialty);
  return Array.from(new Set(list));
};
