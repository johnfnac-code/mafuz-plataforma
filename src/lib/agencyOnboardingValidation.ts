/**
 * Validação do cadastro de imobiliária — regra única, usada em dois lugares.
 *
 * ── POR QUE ISTO É UMA FUNÇÃO PURA ─────────────────────────────────────────
 * A regra vivia dentro do componente e alimentava só o `disabled` do botão.
 * Botão desabilitado é aparência: some com um clique no inspetor, com um render
 * fora de ordem, ou com qualquer caminho que alcance o envio sem passar pelos
 * passos anteriores. O teste de mesa registrou uma solicitação que chegou à
 * aprovação com CNPJ "sadasddas", CRECI-J "dsadsad" e nenhum aceite marcado.
 *
 * Aqui a regra fica em um lugar só e é consumida por dois:
 *   1. a UI, para dizer o que falta no passo atual (e travar o botão);
 *   2. o `handleSubmit`, que revalida TUDO antes de gravar.
 *
 * E, por ser pura, dá para testar cada regra sem montar o wizard — inclusive as
 * combinações que a interface não deixa alcançar, que são justamente as que
 * ninguém verificava.
 *
 * A terceira camada é o banco: a migration 20260909120000 põe CHECK em cnpj,
 * creci_j e company_name. Cliente valida para orientar; banco valida para
 * garantir.
 */

import { isValidPhoneBR, PHONE_ERROR_MESSAGE } from "@/lib/phone";
import { isValidCNPJ, CNPJ_ERROR_MESSAGE } from "@/lib/cnpj";
import { isValidCreciJ, CRECI_ERROR_MESSAGE } from "@/lib/creci";

/** Endereço curto demais é preenchimento de escape ("a", "-"), não endereço. */
export const ADDRESS_MIN_LENGTH = 5;

/** Só o que a validação olha — o formulário tem mais campos. */
export interface AgencyOnboardingForm {
  full_name: string;
  phone: string;
  city: string;
  company_name: string;
  cnpj: string;
  creci_j: string;
  address: string;
  lgpd: boolean;
  terms: boolean;
}

/** Índices dos passos do wizard. */
export const AGENCY_STEPS = { IDENTIFICACAO: 0, EMPRESA: 1, DOCUMENTOS: 2, TERMOS: 3 } as const;
export const AGENCY_LAST_STEP = AGENCY_STEPS.TERMOS;

/**
 * O que falta no passo indicado — null quando ele está completo.
 * Devolve a MENSAGEM, não um booleano: o botão apenas ficando cinza deixa a
 * pessoa procurando o que faltou, e o passo da empresa tem cinco campos.
 */
export const blockerForStep = (
  step: number,
  form: AgencyOnboardingForm,
): string | null => {
  if (step === AGENCY_STEPS.IDENTIFICACAO) {
    if (!form.full_name.trim()) return "Informe o nome do responsável.";
    if (!isValidPhoneBR(form.phone)) return PHONE_ERROR_MESSAGE;
    if (!form.city) return "Selecione a cidade da imobiliária.";
    return null;
  }

  if (step === AGENCY_STEPS.EMPRESA) {
    // CNPJ e CRECI-J são obrigatórios: identificam a empresa e a habilitação
    // para intermediar. Uma imobiliária aprovada sem eles chega ao super admin
    // sem nada para conferir — e é com esses dígitos que a verificação
    // documental depois confronta o OCR do cartão.
    if (!form.company_name.trim()) return "Informe o nome da imobiliária.";
    if (!form.cnpj.trim()) return "Informe o CNPJ da imobiliária.";
    if (!isValidCNPJ(form.cnpj)) return CNPJ_ERROR_MESSAGE;
    if (!form.creci_j.trim()) return "Informe o CRECI-J da imobiliária.";
    if (!isValidCreciJ(form.creci_j)) return CRECI_ERROR_MESSAGE;
    if (form.address.trim().length < ADDRESS_MIN_LENGTH) {
      return "Informe o endereço da imobiliária.";
    }
    return null;
  }

  if (step === AGENCY_STEPS.TERMOS) {
    // Os aceites eram decorativos: dava para finalizar sem marcar nenhum, e o
    // consentimento LGPD ia para o banco como `false` num cadastro concluído.
    if (!form.lgpd) return "É preciso autorizar o tratamento dos dados (LGPD).";
    if (!form.terms) return "É preciso aceitar os termos de uso.";
    return null;
  }

  return null;
};

/**
 * O primeiro passo com pendência, olhando TODOS — é o que o envio consulta.
 * Devolve o passo junto da mensagem para o wizard levar a pessoa até lá, em vez
 * de só recusar sem dizer onde está o problema.
 */
export const firstBlocker = (
  form: AgencyOnboardingForm,
): { step: number; message: string } | null => {
  for (let step = 0; step <= AGENCY_LAST_STEP; step++) {
    const message = blockerForStep(step, form);
    if (message) return { step, message };
  }
  return null;
};
