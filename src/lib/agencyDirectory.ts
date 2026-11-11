/**
 * Diretório de imobiliárias para o vínculo do corretor — busca e recomendação.
 *
 * ── O QUE ESTAVA ERRADO ────────────────────────────────────────────────────
 * O passo "Vinculado a imobiliária" era um `<select>` alimentado direto pelo
 * RPC `list_agencies()`, que devolvia TODA linha de `agency_profiles`. Duas
 * consequências no teste geral:
 *
 *   • apareciam opções "— Belo Horizonte", sem nome: solicitações abandonadas
 *     no meio do onboarding, com `company_name` vazio e `approval_status`
 *     pendente. Vincular-se a uma delas é pedir aprovação a uma imobiliária
 *     que não existe — o pedido fica pendente para sempre;
 *   • quem não achava a própria imobiliária não tinha saída nenhuma: nem
 *     digitar o nome, nem indicar que ela ainda não está na plataforma.
 *
 * O filtro por aprovação e nome vive na migration (`list_agencies`), que é
 * onde ele não pode ser contornado. Este módulo cuida do lado do cliente:
 * ordenar por proximidade, buscar por texto e separar o que recomendar.
 */

import { cityKey, locationAffinity } from "@/lib/cities";

/** O que `list_agencies()` devolve. */
export interface AgencyOption {
  user_id: string;
  company_name: string;
  city: string | null;
  city_uf?: string | null;
}

/** Localização do corretor, usada para ordenar as sugestões. */
export interface BrokerLocation {
  city?: string | null;
  uf?: string | null;
}

const affinityOf = (agency: AgencyOption, location: BrokerLocation): number =>
  locationAffinity(
    { city: location.city, uf: location.uf },
    { city: agency.city, uf: agency.city_uf },
  );

/**
 * Descarta o que nunca deveria virar opção. Redundante com o filtro do RPC, de
 * propósito: um banco que ainda não recebeu a migration não pode devolver
 * "— Belo Horizonte" para a tela.
 */
export const usableAgencies = (agencies: AgencyOption[]): AgencyOption[] =>
  agencies.filter(a => (a.company_name || "").trim().length > 0);

/**
 * Ordena por proximidade (mesma cidade → mesma UF → resto) e, dentro de cada
 * faixa, por nome. Sem localização conhecida, é ordem alfabética pura.
 */
export const rankAgencies = (
  agencies: AgencyOption[],
  location: BrokerLocation,
): AgencyOption[] =>
  usableAgencies(agencies)
    .map(a => ({ a, score: affinityOf(a, location) }))
    .sort((x, y) =>
      y.score - x.score || x.a.company_name.localeCompare(y.a.company_name, "pt-BR"),
    )
    .map(({ a }) => a);

/**
 * As que valem destacar como "perto de você": mesma cidade, ou mesma UF quando
 * a cidade não bate. Vazio quando nada tem relação com a praça do corretor —
 * um bloco "recomendadas" com imobiliárias de outro estado seria pior que
 * nenhum.
 */
export const recommendedAgencies = (
  agencies: AgencyOption[],
  location: BrokerLocation,
  limit = 3,
): AgencyOption[] => {
  if (!location.city && !location.uf) return [];
  return usableAgencies(agencies)
    .map(a => ({ a, score: affinityOf(a, location) }))
    .filter(({ score }) => score > 0)
    .sort((x, y) =>
      y.score - x.score || x.a.company_name.localeCompare(y.a.company_name, "pt-BR"),
    )
    .slice(0, limit)
    .map(({ a }) => a);
};

/**
 * Busca textual por nome ou cidade, sem acento e sem caixa — quem digita
 * "mafuz" tem de achar "Mafuz Imóveis de Luxo".
 */
export const filterAgencies = (
  agencies: AgencyOption[],
  query: string,
): AgencyOption[] => {
  const termo = cityKey(query);
  if (!termo) return usableAgencies(agencies);
  return usableAgencies(agencies).filter(a =>
    cityKey(a.company_name).includes(termo) || cityKey(a.city || "").includes(termo),
  );
};

/** Rótulo da opção — "Mafuz Imóveis de Luxo — Belo Horizonte/MG". */
export const agencyLabel = (agency: AgencyOption): string => {
  const local = [agency.city, agency.city_uf].filter(Boolean).join("/");
  return local ? `${agency.company_name} — ${local}` : agency.company_name;
};

/** Nome digitado à mão quando a imobiliária não está na plataforma. */
export const MANUAL_AGENCY_MIN_LENGTH = 2;
export const MANUAL_AGENCY_MAX_LENGTH = 80;

/**
 * Normaliza o nome digitado. Retorna null quando é curto demais para ser nome
 * de empresa — impede gravar "a" como imobiliária do corretor.
 */
export const normalizeManualAgency = (input: string): string | null => {
  const limpo = (input || "").trim().replace(/\s+/g, " ");
  if (limpo.length < MANUAL_AGENCY_MIN_LENGTH) return null;
  return limpo.slice(0, MANUAL_AGENCY_MAX_LENGTH);
};
