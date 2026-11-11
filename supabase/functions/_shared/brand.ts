/**
 * Brand config for edge functions (Deno runtime).
 * Mirrors `src/lib/brand.ts` but lives server-side. Switch by setting
 * Identidade única: MAFUZ.
 *
 * URL canônica, telefone e email continuam em `_shared/contact.ts` —
 * são alteração deliberada de operação, não toggle de identidade visual.
 */

export type BrandKey = "mafuz";

// Backend exclusivo da MAFUZ (projeto Supabase próprio). Uma marca só.
export const BRAND_KEY: BrandKey = "mafuz";

interface BrandIdentity {
  key: BrandKey;
  name: string;
  nameUpper: string;
  legalName: string;
  aiName: string;
  aiPersonaName: string;
  aiAcronym: string;
  indexAcronym: string;
  indexLabel: string;
}

const IDENTITIES: Record<BrandKey, BrandIdentity> = {
  mafuz: {
    key: "mafuz",
    name: "Mafuz",
    nameUpper: "MAFUZ",
    legalName: "Mafuz Imóveis de Luxo",
    aiName: "Gabi IA",
    aiPersonaName: "Gabi",
    aiAcronym: "Gabi",
    indexAcronym: "MFI",
    indexLabel: "Mafuz Index",
  },
};

export const BRAND = IDENTITIES[BRAND_KEY];

export const BRAND_NAME = BRAND.name;
export const BRAND_LEGAL_NAME = BRAND.legalName;
export const BRAND_AI_NAME = BRAND.aiName;
export const BRAND_AI_PERSONA = BRAND.aiPersonaName;
export const BRAND_INDEX_LABEL = BRAND.indexLabel;
