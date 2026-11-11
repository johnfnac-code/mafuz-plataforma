/**
 * Contatos institucionais — derivados de `BRAND.contact` em `@/lib/brand`.
 *
 * Os valores reais (email, telefone, WhatsApp e redes sociais)
 * ficam em `src/lib/brand.ts` → `IDENTITIES.whitestone.contact`.
 *
 * Componentes devem importar via `CONTACT.<campo>` em vez de hardcodar
 * número/URL/email, mantendo a identidade consistente em todo o sistema.
 */

import { BRAND_CONTACT } from "@/lib/brand";

export const CONTACT = {
  domain: BRAND_CONTACT.domain,
  siteUrl: BRAND_CONTACT.siteUrl,
  email: BRAND_CONTACT.email,
  emailDomain: BRAND_CONTACT.emailDomain,

  whatsappDigits: BRAND_CONTACT.whatsappDigits,
  whatsappLink: BRAND_CONTACT.whatsappLink,
  whatsappDisplay: BRAND_CONTACT.whatsappDisplay,

  supportPhoneDigits: BRAND_CONTACT.supportPhoneDigits,
  supportPhoneDisplay: BRAND_CONTACT.supportPhoneDisplay,

  businessHours: BRAND_CONTACT.businessHours,
  businessHoursCompact: BRAND_CONTACT.businessHoursCompact,

  cities: BRAND_CONTACT.cities,

  social: BRAND_CONTACT.social,
} as const;

export type ContactConfig = typeof CONTACT;
