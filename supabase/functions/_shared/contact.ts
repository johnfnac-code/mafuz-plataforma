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
// WhatsApp oficial da MAFUZ e da Gabi desde 22/10/2026 (os anteriores foram banidos).
const WHATSAPP_DIGITS = "553131578732";
const SUPPORT_PHONE_DIGITS = "5531987277000";

export const CONTACT = {
  domain: "mafuzimoveisdeluxo.com",
  siteUrl: "https://mafuzimoveisdeluxo.com",
  email: "contato@mafuz.com.br",
  emailDomain: "mafuz.com.br",

  whatsappDigits: WHATSAPP_DIGITS,
  whatsappLink: `https://wa.me/${WHATSAPP_DIGITS}`,
  whatsappDisplay: "+55 31 3157-8732",

  supportPhoneDigits: SUPPORT_PHONE_DIGITS,
  supportPhoneDisplay: "(31) 98727-7000",

  /** E-mail transacional (domínio de envio precisa estar verificado no provedor) */
  senderDomain: "mafuzimoveisdeluxo.com",
  rootDomain: "mafuzimoveisdeluxo.com",
  fromDomain: "mafuzimoveisdeluxo.com",
  siteName: "mafuz",
  sampleProjectUrl: "https://mafuzimoveisdeluxo.com",
};
