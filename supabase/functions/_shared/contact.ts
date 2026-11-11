/**
 * Contatos institucionais para edge functions (server-side).
 *
 * ⚠️ NÃO controlado por BRAND_KEY. Alterar aqui significa republicar
 * a marca com URL/telefone/email novos. Operação deliberada.
 */

/**
 * Número único de atendimento — espelha `src/lib/brand.ts`.
 *
 * O WhatsApp apontava para 5531953470718, número sem conta no aplicativo:
 * o link do wa.me abria em "não está no WhatsApp". Ficou só a linha real.
 */
const SUPPORT_PHONE_DIGITS = "5531975377934";
const WHATSAPP_DIGITS = SUPPORT_PHONE_DIGITS;

export const CONTACT = {
  domain: "mafuz.site",
  siteUrl: "https://mafuz.site",
  email: "contato@mafuz.com.br",
  emailDomain: "mafuz.com.br",

  whatsappDigits: WHATSAPP_DIGITS,
  whatsappLink: `https://wa.me/${WHATSAPP_DIGITS}`,
  whatsappDisplay: "+55 31 97537-7934",

  supportPhoneDigits: SUPPORT_PHONE_DIGITS,
  supportPhoneDisplay: "+55 31 97537-7934",

  /** E-mail transacional (domínio de envio precisa estar verificado no provedor) */
  senderDomain: "mafuz.site",
  rootDomain: "mafuz.site",
  fromDomain: "mafuz.site",
  siteName: "mafuz",
  sampleProjectUrl: "https://mafuz.site",
};
